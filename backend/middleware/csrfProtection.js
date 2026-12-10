const crypto = require('crypto');
const AppError = require('../utils/appError');
const { assertValidBrowserOrigin } = require('../utils/originPolicy');

const CSRF_COOKIE_NAME = 'tt_csrf';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const WEBHOOK_PATHS = ['/webhook-checkout', '/api/v1/webhook-checkout'];

function isHttpsRequest(req) {
  const forwardedProto = req?.headers?.['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim().toLowerCase() : '';
  return Boolean(req?.secure || proto === 'https' || process.env.NODE_ENV === 'production');
}

function getCsrfSecret() {
  return (
    process.env.CSRF_SECRET ||
    process.env.OTP_SECRET ||
    process.env.JWT_SECRET ||
    'tourtravel-dev-csrf-secret-key'
  );
}

function buildCsrfCookieOptions(req, overrides = {}) {
  const isHttps = isHttpsRequest(req);
  return {
    httpOnly: true,
    path: '/',
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...overrides,
  };
}

function computeCsrfToken(nonce) {
  return crypto.createHmac('sha256', getCsrfSecret()).update(String(nonce)).digest('hex');
}

function isValidNonce(nonce) {
  return typeof nonce === 'string' && /^[a-f0-9]{32,64}$/i.test(nonce);
}

/**
 * Ensures an HttpOnly CSRF nonce cookie (`tt_csrf`) is present and emits the corresponding
 * signed `X-CSRF-Token` response header so cross-origin SPAs (Vercel -> Render) can obtain
 * and transmit the token without needing to read cross-site cookies via document.cookie.
 */
function issueCsrfToken(req, res) {
  const existingNonce = req?.cookies?.[CSRF_COOKIE_NAME];
  const nonce = isValidNonce(existingNonce)
    ? existingNonce
    : crypto.randomBytes(24).toString('hex');

  if (!isValidNonce(existingNonce)) {
    const maxAgeDays = parseInt(process.env.JWT_COOKIE_EXPIRES_IN, 10) || 90;
    res.cookie(
      CSRF_COOKIE_NAME,
      nonce,
      buildCsrfCookieOptions(req, {
        maxAge: maxAgeDays * 24 * 60 * 60 * 1000,
      })
    );
  }

  const token = computeCsrfToken(nonce);
  res.setHeader('X-CSRF-Token', token);
  return token;
}

function clearCsrfCookie(req, res) {
  res.clearCookie(CSRF_COOKIE_NAME, buildCsrfCookieOptions(req));
}

function verifyCsrfToken(candidateToken, nonce) {
  if (!candidateToken || typeof candidateToken !== 'string' || !isValidNonce(nonce)) {
    return false;
  }
  const expected = computeCsrfToken(nonce);
  const candidateBuf = Buffer.from(candidateToken.trim(), 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (candidateBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

function hasExplicitBearerHeader(req) {
  const authHeader = req?.headers?.authorization;
  return typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader);
}

/**
 * Global Origin validation and CSRF protection for state-changing requests.
 * - Exempts raw-body Stripe webhooks.
 * - Validates Origin/Referer whenever provided by browsers.
 * - Strictly requires valid `X-CSRF-Token` bound to the `tt_csrf` HttpOnly cookie whenever
 *   a state-changing request relies on cookie authentication (`jwt` cookie without Bearer).
 */
function enforceOriginAndCsrf(req, res, next) {
  const reqPath = (req.originalUrl || req.path || '').split('?')[0];
  if (WEBHOOK_PATHS.includes(reqPath)) {
    return next();
  }

  if (!STATE_CHANGING_METHODS.has(req.method)) {
    return next();
  }

  let hasBrowserOriginHeader = false;
  try {
    hasBrowserOriginHeader = assertValidBrowserOrigin(req);
  } catch (err) {
    return next(err);
  }

  const hasJwtCookie = Boolean(req.cookies?.jwt && req.cookies.jwt !== 'loggedout');
  const usesBearer = hasExplicitBearerHeader(req);

  // Requests authenticating via cookies (never bypassable via missing Origin) require valid CSRF token
  if (hasJwtCookie && !usesBearer) {
    if (!hasBrowserOriginHeader && process.env.NODE_ENV === 'production') {
      // Production browser state-changing requests always carry Origin or Referer
      if (req.headers['sec-fetch-site'] === 'cross-site') {
        return next(
          new AppError('Cross-site cookie request without valid origin is forbidden.', 403)
        );
      }
    }

    const nonce = req.cookies?.[CSRF_COOKIE_NAME];
    const candidateToken = req.headers['x-csrf-token'];
    if (!verifyCsrfToken(candidateToken, nonce)) {
      return next(new AppError('Invalid or missing CSRF token.', 403));
    }
  }

  return next();
}

module.exports = {
  CSRF_COOKIE_NAME,
  isHttpsRequest,
  buildCsrfCookieOptions,
  issueCsrfToken,
  clearCsrfCookie,
  verifyCsrfToken,
  hasExplicitBearerHeader,
  enforceOriginAndCsrf,
};
