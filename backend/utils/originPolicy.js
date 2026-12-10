const AppError = require('../utils/appError');

const DEV_LOCALHOST_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function normalizeOrigin(url) {
  if (!url || typeof url !== 'string') return '';
  return url.trim().replace(/\/+$/, '');
}

function getAllowedOrigins() {
  return [process.env.FRONTEND_URL, process.env.CORS_ORIGINS]
    .filter(Boolean)
    .flatMap(entry => entry.split(','))
    .map(normalizeOrigin)
    .filter(Boolean);
}

function isOriginAllowed(origin) {
  if (!origin || typeof origin !== 'string') return false;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const allowed = getAllowedOrigins();
  if (allowed.includes(normalized)) {
    return true;
  }

  if (process.env.NODE_ENV !== 'production') {
    if (allowed.length === 0 || DEV_LOCALHOST_ORIGIN_REGEX.test(normalized)) {
      return true;
    }
  }

  return false;
}

function extractOriginFromReferer(referer) {
  if (!referer || typeof referer !== 'string') return '';
  try {
    return normalizeOrigin(new URL(referer).origin);
  } catch {
    return '';
  }
}

function assertValidBrowserOrigin(req) {
  const rawOrigin = req.headers?.origin;
  if (rawOrigin !== undefined) {
    if (!isOriginAllowed(rawOrigin)) {
      throw new AppError('Request origin is not permitted.', 403);
    }
    return true;
  }

  const rawReferer = req.headers?.referer;
  if (rawReferer !== undefined) {
    const refOrigin = extractOriginFromReferer(rawReferer);
    if (!refOrigin || !isOriginAllowed(refOrigin)) {
      throw new AppError('Request referer origin is not permitted.', 403);
    }
    return true;
  }

  return false;
}

module.exports = {
  normalizeOrigin,
  getAllowedOrigins,
  isOriginAllowed,
  extractOriginFromReferer,
  assertValidBrowserOrigin,
};
