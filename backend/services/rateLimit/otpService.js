const Email = require('../../utils/email');
const User = require('../../models/userModel');
const PendingEmailVerification = require('../../models/pendingVerificationModel');
const {
  normalizeEmail,
  hashEmailIdentifier,
  hashIpIdentifier,
} = require('../../utils/rateLimitKey');
const rollingWindow = require('./rollingWindowService');

const ONE_HOUR_MS = 60 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;

const OTP_POLICIES = Object.freeze({
  EMAIL_SEND_LIMIT: 5,
  EMAIL_SEND_WINDOW_MS: ONE_HOUR_MS,
  EMAIL_COOLDOWN_MS: 60 * 1000,
  IP_DELIVERY_LIMIT: 30,
  IP_DELIVERY_WINDOW_MS: ONE_HOUR_MS,
  OTP_LIFETIME_MS: TEN_MINUTES_MS,
  OTP_MAX_ATTEMPTS: 5,
  EMAIL_VERIFY_FAIL_LIMIT: 10,
  EMAIL_VERIFY_FAIL_WINDOW_MS: ONE_HOUR_MS,
  IP_VERIFY_FAIL_LIMIT: 30,
  IP_VERIFY_FAIL_WINDOW_MS: ONE_HOUR_MS,
});

class OtpServiceError extends Error {
  constructor(message, statusCode, extra = {}) {
    super(message);
    this.statusCode = statusCode;
    this.status = statusCode === 429 ? 'error' : `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true;
    Object.assign(this, extra);
  }
}

/**
 * Shared atomic OTP issuance service powering BOTH:
 * - POST /api/v1/users/signup/request-otp (`requireExistingPending: false`)
 * - POST /api/v1/users/signup/resend-otp (`requireExistingPending: true`)
 *
 * Guarantees:
 * - Combined rolling 5-per-hour quota & 60-second cooldown across both endpoints per email
 * - Rolling 30-per-hour OTP email delivery quota per trusted IP
 * - Atomic reservation BEFORE email dispatch (immune to concurrent multi-email races)
 * - Verification state persisted BEFORE sending via SendGrid
 * - Aggregate 1-hour failed-attempt bucket is NEVER reset on resend
 */
async function issueSignupOtp({
  email,
  name,
  clientIp,
  requireExistingPending = false,
  nowMs = Date.now(),
  sendEmailFn = null,
}) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    throw new OtpServiceError('Please provide an email address.', 400);
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    throw new OtpServiceError('Please provide a valid email address.', 400);
  }

  // Verified accounts cannot re-register via public OTP signup
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser && existingUser.isVerified === true) {
    throw new OtpServiceError('User already exists.', 400);
  }

  const existingPending = await PendingEmailVerification.findOne({
    email: normalizedEmail,
    isUsed: false,
  });

  // Resend endpoint must NOT silently initiate a brand-new registration flow
  if (requireExistingPending && !existingPending) {
    throw new OtpServiceError(
      'No active verification session found. Please request an initial verification code first via /api/v1/users/signup/request-otp.',
      400
    );
  }

  const travelerName =
    (typeof name === 'string' && name.trim()) ||
    (existingPending && existingPending.name) ||
    (existingUser && existingUser.name) ||
    'Traveler';

  const emailKeyHash = hashEmailIdentifier('otp:send:email', normalizedEmail);
  const ipKeyHash = hashIpIdentifier('otp:send:ip', clientIp);

  // 1) Atomically reserve per-email slot (60s cooldown + 5/1h rolling quota) BEFORE dispatch
  const emailQuota = await rollingWindow.consume({
    keyHash: emailKeyHash,
    scope: 'otp:send:email',
    limit: OTP_POLICIES.EMAIL_SEND_LIMIT,
    windowMs: OTP_POLICIES.EMAIL_SEND_WINDOW_MS,
    cooldownMs: OTP_POLICIES.EMAIL_COOLDOWN_MS,
    nowMs,
  });

  if (!emailQuota.allowed) {
    const message =
      emailQuota.reason === 'cooldown'
        ? `Please wait ${emailQuota.retryAfter} seconds before requesting a new verification code.`
        : `Maximum verification code requests reached (${OTP_POLICIES.EMAIL_SEND_LIMIT} per hour). Please try again later.`;

    throw new OtpServiceError(message, 429, {
      retryAfter: emailQuota.retryAfter,
      rateLimitHeaders: {
        limit: OTP_POLICIES.EMAIL_SEND_LIMIT,
        remaining: emailQuota.remaining,
        resetSeconds: emailQuota.resetSeconds,
        retryAfter: emailQuota.retryAfter,
      },
    });
  }

  // 2) Atomically reserve per-IP OTP email delivery slot (30/1h rolling quota)
  let ipQuota;
  try {
    ipQuota = await rollingWindow.consume({
      keyHash: ipKeyHash,
      scope: 'otp:send:ip',
      limit: OTP_POLICIES.IP_DELIVERY_LIMIT,
      windowMs: OTP_POLICIES.IP_DELIVERY_WINDOW_MS,
      cooldownMs: 0,
      nowMs,
    });
  } catch (err) {
    await rollingWindow.release(emailKeyHash, emailQuota.eventId).catch(() => {});
    throw err;
  }

  if (!ipQuota.allowed) {
    await rollingWindow.release(emailKeyHash, emailQuota.eventId);
    throw new OtpServiceError(
      'Too many verification code requests from your network. Please try again later.',
      429,
      {
        retryAfter: ipQuota.retryAfter,
        rateLimitHeaders: {
          limit: OTP_POLICIES.IP_DELIVERY_LIMIT,
          remaining: 0,
          resetSeconds: ipQuota.resetSeconds,
          retryAfter: ipQuota.retryAfter,
        },
      }
    );
  }

  // 3) Generate CSPRNG 6-digit OTP and persist verification state BEFORE calling SendGrid
  const otp = PendingEmailVerification.generateOtp();
  const otpHash = PendingEmailVerification.hashOtp(otp);
  const expiresAt = new Date(nowMs + OTP_POLICIES.OTP_LIFETIME_MS);
  const nowDate = new Date(nowMs);

  let persistedPending;
  const wasCreatedNew = !existingPending;

  if (existingPending) {
    persistedPending = await PendingEmailVerification.findOneAndUpdate(
      { _id: existingPending._id },
      {
        $set: {
          name: travelerName,
          otpHash,
          expiresAt,
          attempts: 0, // Resets per-OTP guess limit ONLY; aggregate 1h failure bucket stays untouched
          isLocked: false,
          lastSentAt: nowDate,
          isUsed: false,
        },
        $inc: { resendCount: 1 },
      },
      { returnDocument: 'after' }
    );
  } else {
    persistedPending = await PendingEmailVerification.create({
      email: normalizedEmail,
      name: travelerName,
      otpHash,
      expiresAt,
      attempts: 0,
      isLocked: false,
      maxAttempts: OTP_POLICIES.OTP_MAX_ATTEMPTS,
      resendCount: 1,
      lastSentAt: nowDate,
      firstSentAt: nowDate,
      isUsed: false,
    });
  }

  // 4) Dispatch OTP email after state reservation & persistence
  try {
    if (typeof sendEmailFn === 'function') {
      await sendEmailFn({ email: normalizedEmail, name: travelerName, otp });
    } else {
      const emailSender = new Email({ email: normalizedEmail, name: travelerName });
      await emailSender.sendEmailVerification(otp);
    }
  } catch (emailErr) {
    console.error('[OTP Delivery Error]', emailErr.message);

    // Release quota reservations & invalidate unsent OTP so failed delivery does not leave phantom OTP
    await Promise.all([
      rollingWindow.release(emailKeyHash, emailQuota.eventId),
      rollingWindow.release(ipKeyHash, ipQuota.eventId),
      wasCreatedNew
        ? PendingEmailVerification.deleteOne({ _id: persistedPending._id })
        : PendingEmailVerification.updateOne(
            { _id: persistedPending._id },
            { $set: { isUsed: true } }
          ),
    ]);

    throw new OtpServiceError(
      'Failed to deliver verification code email. Please verify your email address and try again.',
      500
    );
  }

  return {
    email: normalizedEmail,
    travelerName,
    expiresInMinutes: 10,
    cooldownSeconds: 60,
    rateLimitHeaders: {
      limit: OTP_POLICIES.EMAIL_SEND_LIMIT,
      remaining: emailQuota.remaining,
      resetSeconds: emailQuota.resetSeconds,
    },
  };
}

/**
 * Atomically validates OTP verification input against:
 * - IP failed-verification limit (30/1h rolling)
 * - Email aggregate failed-verification limit across OTPs (10/1h rolling)
 * - Individual OTP max attempts (5 attempts, locked atomically before hash verification)
 * - Individual OTP 10-minute expiration & single-use atomic lock
 *
 * Only WRONG guesses count toward failed quotas; valid OTPs release pre-reserved failure tokens.
 */
async function verifyAndConsumeSignupOtp({ email, otp, clientIp, nowMs = Date.now() }) {
  const normalizedEmail = normalizeEmail(email);
  const trimmedOtp = String(otp || '').trim();
  const nowDate = new Date(nowMs);

  const emailFailKeyHash = hashEmailIdentifier('otp:fail:email', normalizedEmail);
  const ipVerifyKeyHash = hashIpIdentifier('otp:verify:ip', clientIp);

  // 1) Pre-check IP & aggregate email failure limits before attempting verification
  const [ipCheck, emailAggregateCheck] = await Promise.all([
    rollingWindow.peek({
      keyHash: ipVerifyKeyHash,
      limit: OTP_POLICIES.IP_VERIFY_FAIL_LIMIT,
      windowMs: OTP_POLICIES.IP_VERIFY_FAIL_WINDOW_MS,
      nowMs,
    }),
    rollingWindow.peek({
      keyHash: emailFailKeyHash,
      limit: OTP_POLICIES.EMAIL_VERIFY_FAIL_LIMIT,
      windowMs: OTP_POLICIES.EMAIL_VERIFY_FAIL_WINDOW_MS,
      nowMs,
    }),
  ]);

  if (!ipCheck.allowed) {
    throw new OtpServiceError(
      'Too many failed verification attempts from your network. Please try again later.',
      429,
      {
        retryAfter: ipCheck.retryAfter,
        rateLimitHeaders: {
          limit: OTP_POLICIES.IP_VERIFY_FAIL_LIMIT,
          remaining: 0,
          resetSeconds: ipCheck.resetSeconds,
          retryAfter: ipCheck.retryAfter,
        },
      }
    );
  }

  if (!emailAggregateCheck.allowed) {
    throw new OtpServiceError(
      'Too many incorrect verification attempts for this email. Please wait before trying again.',
      429,
      {
        retryAfter: emailAggregateCheck.retryAfter,
        rateLimitHeaders: {
          limit: OTP_POLICIES.EMAIL_VERIFY_FAIL_LIMIT,
          remaining: 0,
          resetSeconds: emailAggregateCheck.resetSeconds,
          retryAfter: emailAggregateCheck.retryAfter,
        },
      }
    );
  }

  // 2) Pre-reserve failure slots atomically BEFORE constant-time OTP comparison so parallel bursts cannot overrun limits
  const emailFailRes = await rollingWindow.consume({
    keyHash: emailFailKeyHash,
    scope: 'otp:fail:email',
    limit: OTP_POLICIES.EMAIL_VERIFY_FAIL_LIMIT,
    windowMs: OTP_POLICIES.EMAIL_VERIFY_FAIL_WINDOW_MS,
    nowMs,
  });

  if (!emailFailRes.allowed) {
    throw new OtpServiceError(
      'Too many incorrect verification attempts for this email. Please wait before trying again.',
      429,
      {
        retryAfter: emailFailRes.retryAfter,
        rateLimitHeaders: {
          limit: OTP_POLICIES.EMAIL_VERIFY_FAIL_LIMIT,
          remaining: 0,
          resetSeconds: emailFailRes.resetSeconds,
          retryAfter: emailFailRes.retryAfter,
        },
      }
    );
  }

  const ipVerifyRes = await rollingWindow.consume({
    keyHash: ipVerifyKeyHash,
    scope: 'otp:verify:ip',
    limit: OTP_POLICIES.IP_VERIFY_FAIL_LIMIT,
    windowMs: OTP_POLICIES.IP_VERIFY_FAIL_WINDOW_MS,
    nowMs,
  });

  if (!ipVerifyRes.allowed) {
    await rollingWindow.release(emailFailKeyHash, emailFailRes.eventId);
    throw new OtpServiceError(
      'Too many failed verification attempts from your network. Please try again later.',
      429,
      {
        retryAfter: ipVerifyRes.retryAfter,
        rateLimitHeaders: {
          limit: OTP_POLICIES.IP_VERIFY_FAIL_LIMIT,
          remaining: 0,
          resetSeconds: ipVerifyRes.resetSeconds,
          retryAfter: ipVerifyRes.retryAfter,
        },
      }
    );
  }

  const releaseAllFailureReservations = () =>
    Promise.all([
      rollingWindow.release(emailFailKeyHash, emailFailRes.eventId),
      rollingWindow.release(ipVerifyKeyHash, ipVerifyRes.eventId),
    ]);

  // 3) Atomically claim one attempt slot on the active unlocked pending OTP
  const candidate = await PendingEmailVerification.findOneAndUpdate(
    {
      email: normalizedEmail,
      isUsed: false,
      isLocked: { $ne: true },
      expiresAt: { $gt: nowDate },
      attempts: { $lt: OTP_POLICIES.OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' }
  );

  // Determine exact reason if atomic attempt claim rejected (no pending / expired / OTP attempts exhausted)
  if (!candidate) {
    await releaseAllFailureReservations();

    const currentPending = await PendingEmailVerification.findOne({
      email: normalizedEmail,
      isUsed: false,
    });

    if (!currentPending) {
      throw new OtpServiceError(
        'No pending verification found. Please request a verification code first.',
        400
      );
    }

    if (nowDate > new Date(currentPending.expiresAt)) {
      throw new OtpServiceError(
        'Verification code has expired. Please request a new verification code.',
        400
      );
    }

    // Individual OTP 5-attempt cap reached -> locked until new OTP issued -> return HTTP 429
    const emailSendKeyHash = hashEmailIdentifier('otp:send:email', normalizedEmail);
    const resendState = await rollingWindow.peek({
      keyHash: emailSendKeyHash,
      limit: OTP_POLICIES.EMAIL_SEND_LIMIT,
      windowMs: OTP_POLICIES.EMAIL_SEND_WINDOW_MS,
      cooldownMs: OTP_POLICIES.EMAIL_COOLDOWN_MS,
      nowMs,
    });
    const retryAfter = resendState.allowed ? 1 : resendState.retryAfter;

    throw new OtpServiceError(
      'Maximum verification attempts exceeded for this code. Please request a new verification code.',
      429,
      {
        retryAfter,
        rateLimitHeaders: {
          limit: OTP_POLICIES.OTP_MAX_ATTEMPTS,
          remaining: 0,
          resetSeconds: retryAfter,
          retryAfter,
        },
      }
    );
  }

  // 4) Verify OTP hash with constant-time equality
  const isValid = PendingEmailVerification.verifyOtp(trimmedOtp, candidate.otpHash);

  if (!isValid) {
    const remaining = Math.max(0, OTP_POLICIES.OTP_MAX_ATTEMPTS - candidate.attempts);
    if (remaining === 0) {
      // Explicitly lock this OTP until a fresh code is issued via request/resend
      await PendingEmailVerification.updateOne(
        { _id: candidate._id },
        { $set: { isLocked: true } }
      );
      throw new OtpServiceError(
        'Invalid verification code. Maximum attempts reached for this code. Please request a new verification code.',
        400
      );
    }

    throw new OtpServiceError(
      `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      400
    );
  }

  // 5) OTP is valid: atomically claim single-use and release failed-attempt reservations
  const claimed = await PendingEmailVerification.findOneAndUpdate(
    { _id: candidate._id, isUsed: false },
    { $set: { isUsed: true } },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    await releaseAllFailureReservations();
    throw new OtpServiceError(
      'This verification code has already been used. Please request a new code.',
      400
    );
  }

  // Successful verification must NOT consume failed-attempt quotas
  await releaseAllFailureReservations();

  return claimed;
}

module.exports = {
  OTP_POLICIES,
  OtpServiceError,
  issueSignupOtp,
  verifyAndConsumeSignupOtp,
};
