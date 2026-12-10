const rateLimit = require('express-rate-limit');

/**
 * Resolves Express's 'trust proxy' setting safely per deployment environment.
 *
 * Security notes:
 * - Never returns boolean `true` because trusting arbitrary client-supplied
 *   X-Forwarded-For headers allows rate-limit IP spoofing bypasses.
 * - Behind a single trusted reverse proxy in production (Render, Heroku, Nginx,
 *   Cloudflare), defaults to `1` hop. Override via `TRUST_PROXY` if your network
 *   topology has multiple proxy hops or requires explicit proxy subnets/presets.
 * - In local development/test without `TRUST_PROXY` explicitly set, defaults to
 *   `false` so direct TCP socket IPs are used and forged headers are ignored.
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
    // Disallow permissive blanket `true`; fall back to trusting 1 front-facing proxy hop
    if (normalized === 'true') return 1;
    return raw.trim();
  }

  return process.env.NODE_ENV === 'production' ? 1 : false;
};

const getValidationConfig = () => ({
  trustProxy: true,
  xForwardedForHeader: Boolean(resolveTrustProxy()),
});

/**
 * Builds consistent JSON 429 error handler with accurate `retryAfter` and `Retry-After` header.
 */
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

/**
 * SCALING NOTE (IN-MEMORY vs PERSISTENT ROLLING STORES):
 * - General traffic & IP-only middleware limiters default to express-rate-limit's
 *   per-process `MemoryStore`. For multi-instance horizontal scaling, plug in a
 *   shared store (e.g. `rate-limit-redis`).
 * - Security-sensitive OTP, login failure, and password-reset limits use atomic
 *   MongoDB `RateLimitBucket` rolling-window persistence (`rollingWindowService.js`)
 *   so counters and cooldowns survive restarts and stay shared across instances.
 */

const createGlobalApiLimiter = (overrides = {}) =>
  rateLimit({
    limit: 600,
    windowMs: 15 * 60 * 1000, // 15 minutes
    standardHeaders: true,
    legacyHeaders: false,
    skip: req => {
      const url = req.originalUrl || '';
      return url.startsWith('/api/v1/webhook-checkout') || url.startsWith('/webhook-checkout');
    },
    handler: buildRateLimitHandler('Too many requests from this IP. Please try again later.'),
    validate: getValidationConfig(),
    ...overrides,
  });

/**
 * Protects Stripe webhook endpoints against unsigned/forged payload floods
 * without blocking legitimate Stripe webhook deliveries (2xx) or retries (5xx).
 */
const createWebhookAbuseLimiter = (overrides = {}) =>
  rateLimit({
    limit: 60,
    windowMs: 60 * 1000, // 1 minute
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode < 400 || res.statusCode >= 500,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildRateLimitHandler(
      'Too many invalid webhook requests from this IP. Please try again later.'
    ),
    validate: getValidationConfig(),
    ...overrides,
  });

/**
 * Legacy disabled direct-signup stub limiter (direct signup points callers to OTP flow).
 */
const createSignupLimiter = (overrides = {}) =>
  rateLimit({
    limit: 5,
    windowMs: 60 * 60 * 1000, // 1 hour
    skipSuccessfulRequests: false,
    skipFailedRequests: false,
    standardHeaders: true,
    legacyHeaders: false,
    handler: buildRateLimitHandler(
      'Too many signup requests from this IP. Please try again after 1 hour.'
    ),
    validate: getValidationConfig(),
    ...overrides,
  });

module.exports = {
  resolveTrustProxy,
  createGlobalApiLimiter,
  createWebhookAbuseLimiter,
  createSignupLimiter,
};
