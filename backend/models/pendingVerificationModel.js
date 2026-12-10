const crypto = require('crypto');
const mongoose = require('mongoose');

const pendingEmailVerificationSchema = new mongoose.Schema({
  email: {
    type: String,
    required: [true, 'Email is required for verification.'],
    lowercase: true,
    trim: true,
    index: true,
  },
  name: {
    type: String,
    trim: true,
    default: 'Traveler',
  },
  otpHash: {
    type: String,
    required: [true, 'OTP hash is required.'],
  },
  expiresAt: {
    type: Date,
    required: [true, 'Expiration time is required.'],
    index: true,
  },
  attempts: {
    type: Number,
    default: 0,
  },
  maxAttempts: {
    type: Number,
    default: 5,
  },
  resendCount: {
    type: Number,
    default: 1,
  },
  lastSentAt: {
    type: Date,
    default: Date.now,
  },
  firstSentAt: {
    type: Date,
    default: Date.now,
  },
  isUsed: {
    type: Boolean,
    default: false,
    index: true,
  },
  isLocked: {
    type: Boolean,
    default: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 3600, // MongoDB TTL index: automatically deletes document 1 hour after creation as fallback
  },
});

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 * Uses Node.js crypto.randomInt (CSPRNG) which avoids bias and predictability.
 * Range: 100000 - 999999.
 *
 * @returns {string} 6-digit OTP string
 */
function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Computes a secure HMAC SHA-256 hash of the plain OTP using OTP_SECRET.
 * Never stores raw OTP in database.
 *
 * @param {string} otp - Plain 6-digit OTP
 * @returns {string} Hex-encoded HMAC hash
 */
function hashOtp(otp) {
  const secret = process.env.OTP_SECRET || 'traveltour-ultra-secure-email-otp-secret-key-32chars';
  return crypto.createHmac('sha256', secret).update(String(otp).trim()).digest('hex');
}

/**
 * Verifies candidate OTP against stored HMAC hash using constant-time comparison.
 * Prevents timing attacks.
 *
 * @param {string} enteredOtp - Candidate OTP entered by user
 * @param {string} storedHash - Stored HMAC hash from database
 * @returns {boolean} True if candidate OTP matches
 */
function verifyOtp(enteredOtp, storedHash) {
  if (!enteredOtp || !storedHash) return false;
  const computedHash = hashOtp(enteredOtp);
  const computedBuf = Buffer.from(computedHash, 'utf8');
  const storedBuf = Buffer.from(storedHash, 'utf8');

  if (computedBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(computedBuf, storedBuf);
}

const PendingEmailVerification = mongoose.model(
  'PendingEmailVerification',
  pendingEmailVerificationSchema
);

PendingEmailVerification.generateOtp = generateOtp;
PendingEmailVerification.hashOtp = hashOtp;
PendingEmailVerification.verifyOtp = verifyOtp;

module.exports = PendingEmailVerification;
