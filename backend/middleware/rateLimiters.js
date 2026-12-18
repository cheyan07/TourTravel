const rateLimit = require('express-rate-limit');
const Booking = require('../models/bookingModel');
const rollingWindow = require('../services/rateLimit/rollingWindowService');
const {
  applyRateLimitHeaders,
  sendRateLimitResponse,
} = require('../services/rateLimit/authRateLimitService');
const { getClientIp, hashUserIdentifier } = require('../utils/rateLimitKey');

/**
 * Resolves Express's 'trust proxy' setting safely per deployment environment.
 * Never returns boolean `true` so client-spoofed X-Forwarded-For headers cannot bypass IP limits.
 */
const resolveTrustProxy = () => {
  const raw = process.env.TRUST_PROXY;
  if (raw !== undefined && raw !== '') {
    const normalized = String(raw).trim().toLowerCase();
    if (normalized === 'false' || normalized === '0') return false;
    if (/^\d+$/.test(normalized)) {
      const hops = parseInt(normalized, 10);
      return hops > 0 ? hops : false;
    }
    if (normalized === 'true') return 1;
    return raw.trim();
  }

  return process.env.NODE_ENV === 'production' ? 1 : false;
};

const getValidationConfig = () => ({
  trustProxy: true,
  xForwardedForHeader: Boolean(resolveTrustProxy()),
});

const buildRateLimitHandler = defaultMessage => (req, res, next, options) => {
  const headerRetry = parseInt(res.getHeader('Retry-After'), 10);
  const resetRetry =
    req.rateLimit && req.rateLimit.resetTime
      ? Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000))
      : null;
  const fallbackRetry = Math.max(1, Math.ceil((options.windowMs || 60000) / 1000));
  const retryAfter =
    !Number.isNaN(headerRetry) && headerRetry > 0 ? headerRetry : resetRetry || fallbackRetry;

  res.setHeader('Retry-After', String(retryAfter));
  return res.status(options.statusCode || 429).json({
    status: 'error',
    message: defaultMessage,
    retryAfter,
  });
};

const createGlobalApiLimiter = (overrides = {}) =>
  rateLimit({
    limit: 600,
    windowMs: 15 * 60 * 1000,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => getClientIp(req),
    skip: req => {
      const url = req.originalUrl || '';
      return url.startsWith('/api/v1/webhook-checkout') || url.startsWith('/webhook-checkout');
    },
    handler: buildRateLimitHandler('Too many requests from this IP. Please try again later.'),
    validate: getValidationConfig(),
    ...overrides,
  });

const createWebhookAbuseLimiter = (overrides = {}) =>
  rateLimit({
    limit: 60,
    windowMs: 60 * 1000,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode < 400 || res.statusCode >= 500,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => getClientIp(req),
    handler: buildRateLimitHandler(
      'Too many invalid webhook requests from this IP. Please try again later.'
    ),
    validate: getValidationConfig(),
    ...overrides,
  });

const createSignupLimiter = (overrides = {}) =>
  rateLimit({
    limit: 5,
    windowMs: 60 * 60 * 1000,
    skipSuccessfulRequests: false,
    skipFailedRequests: false,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => getClientIp(req),
    handler: buildRateLimitHandler(
      'Too many signup requests from this IP. Please try again after 1 hour.'
    ),
    validate: getValidationConfig(),
    ...overrides,
  });

/**
 * Public tour search & filtering limiter (60 requests / 1 minute / trusted Client IP).
 * Uses express-rate-limit to avoid extra MongoDB write overhead on public catalog reads.
 */
const createTourSearchLimiter = (overrides = {}) =>
  rateLimit({
    limit: 60,
    windowMs: 60 * 1000,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: req => getClientIp(req),
    handler: buildRateLimitHandler(
      'Too many tour search requests. Please wait a moment and try again.'
    ),
    validate: getValidationConfig(),
    ...overrides,
  });

/**
 * Factory for authenticated User ID persistent rolling-window rate limiters.
 * Must be mounted AFTER `authController.protect` so `req.user.id` is verified.
 */
function createUserRollingLimiter({ scope, limit, windowMs, message, shouldApply = null }) {
  return async (req, res, next) => {
    try {
      if (typeof shouldApply === 'function') {
        const apply = await shouldApply(req);
        if (!apply) return next();
      }

      const userId = req.user?.id || req.user?._id;
      if (!userId) return next();

      const keyHash = hashUserIdentifier(scope, userId);
      const result = await rollingWindow.consume({
        keyHash,
        scope,
        limit,
        windowMs,
      });

      const headers = {
        limit,
        remaining: result.remaining,
        resetSeconds: result.resetSeconds,
        retryAfter: result.retryAfter,
      };

      if (!result.allowed) {
        return sendRateLimitResponse(res, {
          message,
          retryAfter: result.retryAfter,
          rateLimitHeaders: headers,
        });
      }

      applyRateLimitHeaders(res, headers);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

const ENDPOINT_RATE_LIMITS = Object.freeze({
  CHECKOUT_CREATE: { limit: 5, windowMs: 10 * 60 * 1000, scope: 'endpoint:checkout:create' },
  PAYMENT_RECONCILE: { limit: 10, windowMs: 60 * 1000, scope: 'endpoint:booking:reconcile' },
  PAYMENT_VERIFY: { limit: 15, windowMs: 60 * 1000, scope: 'endpoint:booking:verify' },
  SESSION_STATUS: { limit: 30, windowMs: 60 * 1000, scope: 'endpoint:booking:session-status' },
  REFUND_REQUEST: { limit: 10, windowMs: 10 * 60 * 1000, scope: 'endpoint:booking:refund' },
  REVIEW_CREATE: { limit: 5, windowMs: 60 * 60 * 1000, scope: 'endpoint:review:create' },
  REVIEW_UPDATE: { limit: 10, windowMs: 60 * 60 * 1000, scope: 'endpoint:review:update' },
  PROFILE_IMAGE_UPLOAD: { limit: 5, windowMs: 60 * 60 * 1000, scope: 'endpoint:user:avatar' },
  TOUR_SEARCH: { limit: 60, windowMs: 60 * 1000, scope: 'endpoint:tour:search' },
});

// Idempotent checkout retries matching an existing (user, idempotencyKey) booking skip quota consumption
const checkoutCreateLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.CHECKOUT_CREATE,
  message: 'Too many checkout attempts. Please wait before starting another reservation.',
  shouldApply: async req => {
    const rawKey = req.headers['idempotency-key'] ?? req.body?.idempotencyKey;
    const key = rawKey !== undefined ? String(rawKey).trim() : '';
    if (!key || !req.user?.id) return true;
    const existing = await Booking.findOne({ user: req.user.id, idempotencyKey: key })
      .setOptions({ skipPopulate: true })
      .select('_id');
    return !existing;
  },
});

const paymentReconcileLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.PAYMENT_RECONCILE,
  message: 'Too many payment reconciliation requests. Please wait a moment before retrying.',
});

const paymentVerifyLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.PAYMENT_VERIFY,
  message: 'Too many payment verification requests. Please wait a moment before retrying.',
});

const sessionStatusLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.SESSION_STATUS,
  message: 'Too many session status requests. Please wait a moment.',
});

const refundRequestLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.REFUND_REQUEST,
  message: 'Too many cancellation or refund requests. Please wait a few minutes and try again.',
});

const reviewCreateLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.REVIEW_CREATE,
  message: 'Review creation limit reached. Please try again later.',
});

const reviewUpdateLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.REVIEW_UPDATE,
  message: 'Too many review update requests. Please try again later.',
});

// Only counts requests that actually carry an uploaded profile photo buffer
const profileImageUploadLimiter = createUserRollingLimiter({
  ...ENDPOINT_RATE_LIMITS.PROFILE_IMAGE_UPLOAD,
  message: 'Profile image upload limit reached (5 per hour). Please try again later.',
  shouldApply: req => Boolean(req.file),
});

module.exports = {
  ENDPOINT_RATE_LIMITS,
  resolveTrustProxy,
  createGlobalApiLimiter,
  createWebhookAbuseLimiter,
  createSignupLimiter,
  createTourSearchLimiter,
  createUserRollingLimiter,
  checkoutCreateLimiter,
  paymentReconcileLimiter,
  paymentVerifyLimiter,
  sessionStatusLimiter,
  refundRequestLimiter,
  reviewCreateLimiter,
  reviewUpdateLimiter,
  profileImageUploadLimiter,
};
