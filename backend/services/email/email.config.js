const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.resolve(__dirname, '../../config.env') });

const SUPPORTED_PROVIDERS = ['sendgrid', 'mailtrap'];

/**
 * Determine authoritative delivery provider:
 * 1. Explicit process.env.EMAIL_PROVIDER ('sendgrid' | 'mailtrap') - case-insensitive
 * 2. If unset: defaults to 'sendgrid' if SENDGRID_API_KEY is present or in production; otherwise 'mailtrap'.
 */
function getProvider() {
  const raw = process.env.EMAIL_PROVIDER;
  if (raw && typeof raw === 'string' && raw.trim() !== '') {
    const normalized = raw.trim().toLowerCase();
    if (!SUPPORTED_PROVIDERS.includes(normalized)) {
      throw new Error(
        `[Email Config Error] Unsupported EMAIL_PROVIDER "${raw}". Supported values: ${SUPPORTED_PROVIDERS.join(', ')}`
      );
    }
    return normalized;
  }

  // Automatic default when EMAIL_PROVIDER is not explicitly set
  const apiKey = process.env.SENDGRID_API_KEY || process.env.SENDGRID_PASSWORD;
  if (apiKey || process.env.NODE_ENV === 'production') {
    return 'sendgrid';
  }
  return 'mailtrap';
}

/**
 * Validates provider-specific configuration at initialization time.
 * Enforces required environment variables for the selected provider.
 * Throws explicit descriptive error if requirements are not met.
 *
 * @param {string} [targetProvider] - Provider to validate (defaults to active provider)
 * @returns {boolean}
 */
function validateProviderConfig(targetProvider) {
  const provider = targetProvider || getProvider();

  // Validate sender email address
  const fromEmail = process.env.EMAIL_FROM || 'hello@tourtravel.com';
  if (!fromEmail || typeof fromEmail !== 'string' || !fromEmail.includes('@')) {
    throw new Error(
      '[Email Config Error] EMAIL_FROM must be a valid email address (e.g., hello@tourtravel.com or your verified SendGrid Single Sender).'
    );
  }

  if (provider === 'sendgrid') {
    const apiKey = process.env.SENDGRID_API_KEY || process.env.SENDGRID_PASSWORD;
    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim() === '') {
      throw new Error(
        '[Email Config Error] SENDGRID_API_KEY is required when EMAIL_PROVIDER=sendgrid. Please define SENDGRID_API_KEY in your config.env file.'
      );
    }
    return true;
  }

  if (provider === 'mailtrap') {
    const user = process.env.EMAIL_USERNAME;
    const pass = process.env.EMAIL_PASSWORD;

    if (!user || !pass) {
      throw new Error(
        '[Email Config Error] EMAIL_USERNAME and EMAIL_PASSWORD are required when EMAIL_PROVIDER=mailtrap. Please provide your Mailtrap SMTP credentials in config.env.'
      );
    }
    return true;
  }

  throw new Error(
    `[Email Config Error] Unsupported email provider "${provider}". Supported values: ${SUPPORTED_PROVIDERS.join(', ')}`
  );
}

module.exports = {
  // Sender details
  fromEmail: process.env.EMAIL_FROM || 'hello@tourtravel.com',
  fromName: process.env.EMAIL_FROM_NAME || 'TourTravel',
  replyTo: process.env.EMAIL_REPLY_TO || undefined,

  // Provider configuration
  isProduction: process.env.NODE_ENV === 'production',

  // SendGrid configuration
  sendgrid: {
    apiKey: process.env.SENDGRID_API_KEY || process.env.SENDGRID_PASSWORD || null,
    username: process.env.SENDGRID_USERNAME || null,
  },

  // Mailtrap SMTP configuration
  mailtrap: {
    host: process.env.EMAIL_HOST || 'sandbox.smtp.mailtrap.io',
    port: parseInt(process.env.EMAIL_PORT || '2525', 10),
    auth: {
      user: process.env.EMAIL_USERNAME || '',
      pass: process.env.EMAIL_PASSWORD || '',
    },
  },

  // Target frontend URL for email deep links
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, ''),

  SUPPORTED_PROVIDERS,
  getProvider,
  validateProviderConfig,
};
