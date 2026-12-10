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
  LOGIN_EMAIL_SOFT_WINDOW_MS: FIFTEEN_MIN_MS,
  RESET_EMAIL_LIMIT: 3,
  RESET_EMAIL_WINDOW_MS: ONE_HOUR_MS,
  RESET_IP_LIMIT: 10,
  RESET_IP_WINDOW_MS: ONE_HOUR_MS,
});

/**
 * Sets standard RateLimit headers (plus Retry-After when blocked) consistently across controllers & middlewares.
 */
function applyRateLimitHeaders(res, info) {
  if (!res || !info || typeof res.setHeader !== 'function') return;
  if (info.limit !== undefined) res.setHeader('RateLimit-Limit', String(info.limit));
  if (info.remaining !== undefined) res.setHeader('RateLimit-Remaining', String(info.remaining));
  if (info.resetSeconds !== undefined) res.setHeader('RateLimit-Reset', String(info.resetSeconds));
  if (info.retryAfter !== undefined && info.retryAfter > 0) {
    res.setHeader('Retry-After', String(info.retryAfter));
  }
}

/**
 * Emits consistent JSON 429 response without leaking internal keys or implementation details.
 */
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
 * Pre-check for login failures BEFORE hitting bcrypt/database password verification:
 * - 5 failed attempts / 15m per Email + IP
 * - 30 failed attempts / 15m per IP
 */
async function checkLoginRateLimit({ email, clientIp, nowMs = Date.now() }) {
  const comboKey = hashLoginComboIdentifier(email, clientIp);
  const ipKey = hashIpIdentifier('login:fail:ip', clientIp);

  const [comboState, ipState] = await Promise.all([
    rollingWindow.peek({
      keyHash: comboKey,
      limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
      windowMs: AUTH_POLICIES.LOGIN_COMBO_WINDOW_MS,
      nowMs,
    }),
    rollingWindow.peek({
      keyHash: ipKey,
      limit: AUTH_POLICIES.LOGIN_IP_LIMIT,
      windowMs: AUTH_POLICIES.LOGIN_IP_WINDOW_MS,
      nowMs,
    }),
  ]);

  if (!comboState.allowed) {
    return {
      allowed: false,
      retryAfter: comboState.retryAfter,
      message:
        'Too many failed login attempts for this account from your location. Please try again later.',
      rateLimitHeaders: {
        limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
        remaining: 0,
        resetSeconds: comboState.resetSeconds,
        retryAfter: comboState.retryAfter,
      },
    };
  }

  if (!ipState.allowed) {
    return {
      allowed: false,
      retryAfter: ipState.retryAfter,
      message: 'Too many failed login attempts from your IP address. Please try again later.',
      rateLimitHeaders: {
        limit: AUTH_POLICIES.LOGIN_IP_LIMIT,
        remaining: 0,
        resetSeconds: ipState.resetSeconds,
        retryAfter: ipState.retryAfter,
      },
    };
  }

  return {
    allowed: true,
    rateLimitHeaders: {
      limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
      remaining: Math.min(comboState.remaining, ipState.remaining),
      resetSeconds: Math.min(comboState.resetSeconds, ipState.resetSeconds),
    },
  };
}

/**
 * Records a genuine invalid-credential login failure (401) across combo, IP, and soft account-target counters.
 * Returns recommended progressive delay (ms) and updated headers.
 */
async function recordLoginFailure({ email, clientIp, nowMs = Date.now() }) {
  const normalizedEmail = normalizeEmail(email);
  const comboKey = hashLoginComboIdentifier(normalizedEmail, clientIp);
  const ipKey = hashIpIdentifier('login:fail:ip', clientIp);
  const emailSoftKey = hashEmailIdentifier('login:fail:email', normalizedEmail);

  const [comboRes, ipRes, emailRes] = await Promise.all([
    rollingWindow.consume({
      keyHash: comboKey,
      scope: 'login:fail:combo',
      limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
      windowMs: AUTH_POLICIES.LOGIN_COMBO_WINDOW_MS,
      nowMs,
    }),
    rollingWindow.consume({
      keyHash: ipKey,
      scope: 'login:fail:ip',
      limit: AUTH_POLICIES.LOGIN_IP_LIMIT,
      windowMs: AUTH_POLICIES.LOGIN_IP_WINDOW_MS,
      nowMs,
    }),
    rollingWindow.consume({
      keyHash: emailSoftKey,
      scope: 'login:fail:email',
      limit: 100, // Never permanently locks an account; tracks targeted attacks for soft progressive delay
      windowMs: AUTH_POLICIES.LOGIN_EMAIL_SOFT_WINDOW_MS,
      nowMs,
    }),
  ]);

  const comboDelay = rollingWindow.computeProgressiveDelayMs(comboRes.count, {
    threshold: 3,
    baseMs: 150,
    maxMs: 800,
  });
  const targetedDelay = rollingWindow.computeProgressiveDelayMs(emailRes.count, {
    threshold: 8,
    baseMs: 250,
    maxMs: 1200,
  });
  const delayMs = Math.max(comboDelay, targetedDelay);

  return {
    delayMs,
    rateLimitHeaders: {
      limit: AUTH_POLICIES.LOGIN_COMBO_LIMIT,
      remaining: comboRes.allowed ? comboRes.remaining : 0,
      resetSeconds: Math.min(comboRes.resetSeconds, ipRes.resetSeconds),
    },
  };
}

/**
 * Enforces independent rolling limits on password reset requests BEFORE DB user lookup
 * to prevent account enumeration via differing rate-limit behavior:
 * - 3 reset requests / 1h per normalized hashed email
 * - 10 reset requests / 1h per trusted IP
 */
async function consumePasswordResetQuota({ email, clientIp, nowMs = Date.now() }) {
  const emailKey = hashEmailIdentifier('reset:email', email);
  const ipKey = hashIpIdentifier('reset:ip', clientIp);

  // Atomically check/consume IP quota first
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

  // Atomically check/consume email quota second (refund IP if email is throttled so one doesn't drain the other)
  const emailRes = await rollingWindow.consume({
    keyHash: emailKey,
    scope: 'reset:email',
    limit: AUTH_POLICIES.RESET_EMAIL_LIMIT,
    windowMs: AUTH_POLICIES.RESET_EMAIL_WINDOW_MS,
    nowMs,
  });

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
  checkLoginRateLimit,
  recordLoginFailure,
  consumePasswordResetQuota,
  getClientIp,
};
