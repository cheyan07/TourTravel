const crypto = require('crypto');
const net = require('net');

/**
 * Normalizes email addresses consistently before hashing or lookups.
 *
 * @param {string} email
 * @returns {string}
 */
function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

/**
 * Expands and canonically formats an IPv6 address so equivalent representations
 * (e.g. '2001:0db8::1' vs '2001:db8:0:0:0:0:0:1') produce identical rate-limit keys.
 *
 * @param {string} rawIp
 * @returns {string}
 */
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

/**
 * Canonicalizes IPv4 and IPv6 addresses consistently (including IPv4-mapped IPv6).
 *
 * @param {string} ip
 * @returns {string}
 */
function canonicalizeIp(ip) {
  if (!ip || typeof ip !== 'string') return 'unknown';
  let clean = ip.trim().split('%')[0];
  if (!clean) return 'unknown';

  // Handle bracketed IPv6 or ip:port forms defensively
  if (clean.startsWith('[') && clean.includes(']')) {
    clean = clean.slice(1, clean.indexOf(']'));
  }

  // Convert IPv4-mapped IPv6 ('::ffff:127.0.0.1') into canonical IPv4
  if (/^::ffff:\d{1,3}(\.\d{1,3}){3}$/i.test(clean)) {
    clean = clean.slice(7);
  } else if (clean === '::1') {
    // Normalize IPv6 loopback consistently with localhost tests where needed while preserving distinct valid IPv6s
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
 *
 * @param {import('express').Request} req
 * @returns {string}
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
 * Derives an irreversible, domain-separated HMAC-SHA256 key so sensitive PII
 * (emails, IPs) is never exposed in storage keys, databases, or logs.
 *
 * @param {string} scope
 * @param {string} identifier
 * @returns {string}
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
  hashLoginComboIdentifier,
};
