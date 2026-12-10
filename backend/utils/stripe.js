const Stripe = require('stripe');

/**
 * =========================================================================
 * STRIPE CONFIGURATION & UTILITY SERVICE (TEST MODE)
 * =========================================================================
 * Centralized Stripe SDK initialization, test-mode safety enforcement,
 * environment variable validation, and INR currency conversion helpers.
 */

// Helper to determine the configured Stripe operational mode (defaults to 'test')
const getStripeMode = () => {
  return (process.env.STRIPE_MODE || 'test').toLowerCase().trim();
};

// Helper to get default currency
const getStripeCurrency = () => {
  return (process.env.STRIPE_CURRENCY || 'inr').toLowerCase().trim();
};

/**
 * Validates and retrieves the configured Stripe Secret Key.
 *
 * SAFETY RULES:
 * 1. Live secret keys (`sk_live_...`) are STRICTLY FORBIDDEN in test mode.
 * 2. In test mode, secret keys must start with `sk_test_`.
 * 3. Never logs or leaks the secret key.
 */
const getStripeSecretKey = () => {
  const rawKey = process.env.STRIPE_SECRET_KEY;
  const mode = getStripeMode();

  if (!rawKey || rawKey.trim() === '') {
    // Return null to allow server to boot; operations needing Stripe will fail gracefully with a descriptive error.
    return null;
  }

  const key = rawKey.trim();

  // Rule 1: Fail safely if a live key is supplied while in test mode
  if (key.startsWith('sk_live_')) {
    throw new Error(
      'CRITICAL SECURITY ERROR: Stripe live secret key (sk_live_...) detected while STRIPE_MODE is "test". ' +
        'Live transactions are forbidden in test mode. Please use a valid test key (sk_test_...).'
    );
  }

  // Rule 2: Ensure test keys match test format
  if (mode === 'test' && !key.startsWith('sk_test_')) {
    throw new Error(
      `Invalid Stripe test secret key format. In test mode, secret keys must begin with "sk_test_". Received prefix: "${key.slice(0, 7)}..."`
    );
  }

  return key;
};

/**
 * Returns a safely masked version of the configured key for diagnostics and logging.
 * Example: "sk_test_...4a2b"
 */
const getMaskedKey = () => {
  const key = process.env.STRIPE_SECRET_KEY ? process.env.STRIPE_SECRET_KEY.trim() : '';
  if (!key) return '(not configured)';
  if (key.length <= 12) return 'sk_test_***';
  return `${key.slice(0, 8)}...${key.slice(-4)}`;
};

/**
 * Retrieves the webhook signing secret from environment.
 * Validates that it begins with 'whsec_' if provided.
 */
const getWebhookSecret = () => {
  const rawSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!rawSecret || rawSecret.trim() === '') {
    return null;
  }
  const secret = rawSecret.trim();
  if (!secret.startsWith('whsec_')) {
    console.warn(
      `[Stripe Warning] STRIPE_WEBHOOK_SECRET does not begin with 'whsec_'. Actual prefix: "${secret.slice(0, 6)}..."`
    );
  }
  return secret;
};

/**
 * Retrieves and sanitizes the frontend base URL.
 * Defaults to 'http://localhost:5173'.
 */
const getFrontendUrl = () => {
  const firstOrigin = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim();
  return (firstOrigin || 'http://localhost:5173').replace(/\/+$/, '');
};

// Singleton Stripe client instance
let stripeInstance = null;

/**
 * Retrieves or lazily instantiates the Stripe SDK client.
 */
const getStripeInstance = () => {
  if (stripeInstance) return stripeInstance;

  const secretKey = getStripeSecretKey();
  if (!secretKey) {
    throw new Error(
      'Stripe Secret Key is not configured. Please set STRIPE_SECRET_KEY (sk_test_...) in your config.env file.'
    );
  }

  stripeInstance = new Stripe(secretKey, {
    appInfo: {
      name: 'TourTravel',
      version: '2.0.0',
    },
  });

  return stripeInstance;
};

/**
 * =========================================================================
 * INR CURRENCY CONVERSION HELPERS
 * =========================================================================
 * Stripe expects monetary values in the smallest currency unit.
 * For INR: 1 Rupee = 100 Paise.
 *
 * Requirements:
 * - Accept valid positive numbers.
 * - Enforce safe integer conversion (Math.round) to avoid IEEE 754 precision issues.
 * - Reject non-finite, NaN, and negative amounts.
 * - Enforce minimum charge (at least 50 paise = ₹0.50).
 */
const rupeesToPaise = amountInRupees => {
  const num = Number(amountInRupees);

  if (typeof num !== 'number' || !Number.isFinite(num) || isNaN(num)) {
    throw new Error(`Invalid price value: ${amountInRupees}. Price must be a finite number.`);
  }

  if (num <= 0) {
    throw new Error(`Invalid price: ${num}. Price must be greater than zero.`);
  }

  // Convert to paise and round to nearest integer to eliminate floating point decimals
  const paise = Math.round(num * 100);

  // Stripe INR minimum transaction requirement (at least 50 paise)
  if (paise < 50) {
    throw new Error(
      `Calculated amount ${paise} paise is below Stripe minimum charge limit (50 paise).`
    );
  }

  return paise;
};

/**
 * Converts integer paise back to rupees (two decimal precision).
 */
const paiseToRupees = amountInPaise => {
  const num = Number(amountInPaise);
  if (typeof num !== 'number' || !Number.isFinite(num) || isNaN(num)) {
    return 0;
  }
  return Math.round(num) / 100;
};

module.exports = {
  getStripeInstance,
  getStripeSecretKey,
  getWebhookSecret,
  getFrontendUrl,
  getStripeMode,
  getStripeCurrency,
  getMaskedKey,
  rupeesToPaise,
  paiseToRupees,
};
