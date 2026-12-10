const {
  normalizeEmail,
  getClientIp,
  hashEmailIdentifier,
  hashIpIdentifier,
  hashLoginComboIdentifier,
} = require('../../utils/rateLimitKey');
const rollingWindow = require('./rollingWindowService');

const FIFTEEN_MIN_MS = 15 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

const AUTH_POLICIES = Object.freeze({
  LOGIN_COMBO_LIMIT: 5,
  LOGIN_COMBO_WINDOW_MS: FIFTEEN_MIN_MS,
  LOGIN_IP_LIMIT: 30,
  LOGIN_IP_WINDOW_MS: FIFTEEN_MIN_MS,
  // Distributed brute-force cap across IPs per email (rolling window, never a permanent lockout)
  LOGIN_EMAIL_DISTRIBUTED_LIMIT: 15,
  LOGIN_EMAIL_SOFT_WINDOW_MS: FIFTEEN_MIN_MS,
  RESET_EMAIL_LIMIT: 3,
  RESET_EMAIL_WINDOW_MS: ONE_HOUR_MS,
  RESET_IP_LIMIT: 10,
  RESET_IP_WINDOW_MS: ONE_HOUR_MS,
});

function applyRateLimitHeaders(res, info) {
  if (!res || !info || typeof res.setHeader !== 'function') return;
  if (info.limit !== undefined) res.setHeader('RateLimit-Limit', String(info.limit));
  if (info.remaining !== undefined) res.setHeader('RateLimit-Remaining', String(info.remaining));
  if (info.resetSeconds !== undefined) res.setHeader('RateLimit-Reset', String(info.resetSeconds));
  if (info.retryAfter !== undefined && info.retryAfter > 0) {
    res.setHeader('Retry-After', String(info.retryAfter));
  }
}

function sendRateLimitResponse(res, { message, retryAfter, rateLimitHeaders }) {
  applyRateLimitHeaders(res, {
    ...(rateLimitHeaders || {}),
    retryAfter,
  });

  return res.status(429).json({
    status: 'error',
    message: message || 'Too many requests. Please try again later.',
    retryAfter: typeof retryAfter === 'number' && retryAfter > 0 ? retryAfter : 60,
  });
}

/**
 * Atomically reserves login attempt capacity BEFORE expensive DB lookup and bcrypt verification
 * so concurrent requests cannot race past limits.
 * Reservations are released on successful authentication (or internal errors) and retained on invalid credentials.
 */
async function reserveLoginAttempt({ email, clientIp, nowMs = Date.now() }) {
  const normalizedEmail = normalizeEmail(email);
  const ipKey = hashIpIdentifier('login:fail:ip', clientIp);
  const comboKey = hashLoginComboIdentifier(normalizedEmail, clientIp);
  const emailKey = hashEmailIdentifier('login:fail:email', normalizedEmail);

  const reserved = [];
  const rollback = async () => {
    await Promise.all(
      reserved.map(r => rollingWindow.release(r.keyHash, r.eventId).catch(() => {}))
    );
  };

  try {
    const ipRes = await rollingWindow.consume({
      keyHash: ipKey,
      scope: 'login:fail:ip',
      limit: AUTH_POLICIES.LOGIN_IP_LIMIT,
      windowMs: AUTH_POLICIES.LOGIN_IP_WINDOW_MS,
      nowMs,
    });

    if (!ipRes.allowed) {
      return {
        allowed: false,
        retryAfter: ipRes.retryAfter,
        message: 'Too many failed login attempts from your IP address. Please try again later.',
        rateLimitHeaders: {
          limit: AUTH_POLICIES.LOGIN_IP_LIMIT,
          remaining: 0,
          resetSeconds: ipRes.resetSeconds,
          retryAfter: ipRes.retryAfter,
        },
      };
    }
    reserved.push({ keyHash: ipKey, eventId: ipRes.eventId });

    const comboRes = await rollingWindow.consume({
      keyHash: comboKey,
      scope: 'login:fail:combo',
      limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
      windowMs: AUTH_POLICIES.LOGIN_COMBO_WINDOW_MS,
      nowMs,
    });

    if (!comboRes.allowed) {
      await rollback();
      return {
        allowed: false,
        retryAfter: comboRes.retryAfter,
        message:
          'Too many failed login attempts for this account from your location. Please try again later.',
        rateLimitHeaders: {
          limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
          remaining: 0,
          resetSeconds: comboRes.resetSeconds,
          retryAfter: comboRes.retryAfter,
        },
      };
    }
    reserved.push({ keyHash: comboKey, eventId: comboRes.eventId });

    const emailRes = await rollingWindow.consume({
      keyHash: emailKey,
      scope: 'login:fail:email',
      limit: AUTH_POLICIES.LOGIN_EMAIL_DISTRIBUTED_LIMIT,
      windowMs: AUTH_POLICIES.LOGIN_EMAIL_SOFT_WINDOW_MS,
      nowMs,
    });

    if (!emailRes.allowed) {
      await rollback();
      return {
        allowed: false,
        retryAfter: emailRes.retryAfter,
        message: 'Too many failed login attempts for this account. Please try again later.',
        rateLimitHeaders: {
          limit: AUTH_POLICIES.LOGIN_EMAIL_DISTRIBUTED_LIMIT,
          remaining: 0,
          resetSeconds: emailRes.resetSeconds,
          retryAfter: emailRes.retryAfter,
        },
      };
    }
    reserved.push({ keyHash: emailKey, eventId: emailRes.eventId });

    const comboDelay = rollingWindow.computeProgressiveDelayMs(comboRes.count, {
      threshold: 3,
      baseMs: 150,
      maxMs: 800,
    });
    const targetedDelay = rollingWindow.computeProgressiveDelayMs(emailRes.count, {
      threshold: 6,
      baseMs: 250,
      maxMs: 1200,
    });

    return {
      allowed: true,
      reservations: reserved,
      delayMs: Math.max(comboDelay, targetedDelay),
      failureHeaders: {
        limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
        remaining: comboRes.remaining,
        resetSeconds: Math.min(comboRes.resetSeconds, ipRes.resetSeconds, emailRes.resetSeconds),
      },
      successHeaders: {
        limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
        remaining: Math.min(
          AUTH_POLICIES.LOGIN_COMBO_LIMIT,
          Math.min(comboRes.remaining + 1, ipRes.remaining + 1)
        ),
        resetSeconds: Math.min(comboRes.resetSeconds, ipRes.resetSeconds),
      },
    };
  } catch (err) {
    await rollback();
    throw err;
  }
}

async function releaseLoginAttempt(reservations = []) {
  if (!Array.isArray(reservations) || reservations.length === 0) return;
  await Promise.all(
    reservations.map(r => rollingWindow.release(r.keyHash, r.eventId).catch(() => {}))
  );
}

/**
 * Enforces independent rolling limits on password reset requests BEFORE DB user lookup
 * to prevent account enumeration via differing rate-limit behavior.
 */
async function consumePasswordResetQuota({ email, clientIp, nowMs = Date.now() }) {
  const emailKey = hashEmailIdentifier('reset:email', email);
  const ipKey = hashIpIdentifier('reset:ip', clientIp);

  const ipRes = await rollingWindow.consume({
    keyHash: ipKey,
    scope: 'reset:ip',
    limit: AUTH_POLICIES.RESET_IP_LIMIT,
    windowMs: AUTH_POLICIES.RESET_IP_WINDOW_MS,
    nowMs,
  });

  if (!ipRes.allowed) {
    return {
      allowed: false,
      retryAfter: ipRes.retryAfter,
      message: 'Too many password reset requests from your network. Please try again later.',
      rateLimitHeaders: {
        limit: AUTH_POLICIES.RESET_IP_LIMIT,
        remaining: 0,
        resetSeconds: ipRes.resetSeconds,
        retryAfter: ipRes.retryAfter,
      },
    };
  }

  let emailRes;
  try {
    emailRes = await rollingWindow.consume({
      keyHash: emailKey,
      scope: 'reset:email',
      limit: AUTH_POLICIES.RESET_EMAIL_LIMIT,
      windowMs: AUTH_POLICIES.RESET_EMAIL_WINDOW_MS,
      nowMs,
    });
  } catch (err) {
    await rollingWindow.release(ipKey, ipRes.eventId).catch(() => {});
    throw err;
  }

  if (!emailRes.allowed) {
    await rollingWindow.release(ipKey, ipRes.eventId);
    return {
      allowed: false,
      retryAfter: emailRes.retryAfter,
      message: 'Too many password reset requests for this email address. Please try again later.',
      rateLimitHeaders: {
        limit: AUTH_POLICIES.RESET_EMAIL_LIMIT,
        remaining: 0,
        resetSeconds: emailRes.resetSeconds,
        retryAfter: emailRes.retryAfter,
      },
    };
  }

  return {
    allowed: true,
    ipEventId: ipRes.eventId,
    emailEventId: emailRes.eventId,
    ipKey,
    emailKey,
    rateLimitHeaders: {
      limit: AUTH_POLICIES.RESET_EMAIL_LIMIT,
      remaining: Math.min(emailRes.remaining, ipRes.remaining),
      resetSeconds: Math.min(emailRes.resetSeconds, ipRes.resetSeconds),
    },
  };
}

module.exports = {
  AUTH_POLICIES,
  applyRateLimitHeaders,
  sendRateLimitResponse,
  reserveLoginAttempt,
  releaseLoginAttempt,
  consumePasswordResetQuota,
  getClientIp,
};
