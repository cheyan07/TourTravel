const crypto = require('crypto');
const net = require('net');

function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

function canonicalizeIpv6(rawIp) {
  const withoutZone = rawIp.split('%')[0].toLowerCase();
  const parts = withoutZone.split('::');
  if (parts.length > 2) return withoutZone;

  const head = parts[0] ? parts[0].split(':').filter(Boolean) : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':').filter(Boolean) : [];
  const missing = 8 - (head.length + tail.length);
  if (parts.length === 1 && head.length !== 8) return withoutZone;
  if (missing < 0) return withoutZone;

  const full = [...head, ...new Array(parts.length === 2 ? missing : 0).fill('0'), ...tail].map(
    group => group.padStart(4, '0')
  );

  return full.join(':');
}

function canonicalizeIp(ip) {
  if (!ip || typeof ip !== 'string') return 'unknown';
  let clean = ip.trim().split('%')[0];
  if (!clean) return 'unknown';

  if (clean.startsWith('[') && clean.includes(']')) {
    clean = clean.slice(1, clean.indexOf(']'));
  }

  if (/^::ffff:\d{1,3}(\.\d{1,3}){3}$/i.test(clean)) {
    clean = clean.slice(7);
  } else if (clean === '::1') {
    return '::1';
  }

  const version = net.isIP(clean);
  if (version === 4) return clean;
  if (version === 6) return canonicalizeIpv6(clean);
  return clean.toLowerCase();
}

/**
 * Extracts trusted client IP from Express request (honoring Express trust proxy config).
 * Never manually parses spoofable X-Forwarded-For headers when trust proxy is disabled.
 */
function getClientIp(req) {
  const candidate = req?.ip || req?.socket?.remoteAddress || 'unknown';
  return canonicalizeIp(candidate);
}

function getRateLimitSecret() {
  return (
    process.env.RATE_LIMIT_SECRET ||
    process.env.OTP_SECRET ||
    process.env.JWT_SECRET ||
    'tourtravel-internal-rate-limit-hmac-key'
  );
}

/**
 * Derives an irreversible, domain-separated HMAC-SHA256 key so PII/IDs are never exposed in DB or logs.
 */
function hashIdentifier(scope, identifier) {
  return crypto
    .createHmac('sha256', getRateLimitSecret())
    .update(`${scope}:${String(identifier || '')}`)
    .digest('hex');
}

function hashEmailIdentifier(scope, email) {
  return hashIdentifier(scope, normalizeEmail(email));
}

function hashIpIdentifier(scope, ip) {
  return hashIdentifier(scope, canonicalizeIp(ip));
}

function hashUserIdentifier(scope, userId) {
  return hashIdentifier(scope, String(userId || '').trim());
}

function hashLoginComboIdentifier(email, ip) {
  return hashIdentifier('login:fail:combo', `${normalizeEmail(email)}|${canonicalizeIp(ip)}`);
}

module.exports = {
  normalizeEmail,
  canonicalizeIp,
  getClientIp,
  hashIdentifier,
  hashEmailIdentifier,
  hashIpIdentifier,
  hashUserIdentifier,
  hashLoginComboIdentifier,
};
