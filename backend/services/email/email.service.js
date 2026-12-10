const config = require('./email.config');
const { renderEmail } = require('./email.renderer');
const sendgridProvider = require('./providers/sendgrid.provider');
const mailtrapProvider = require('./providers/mailtrap.provider');

/**
 * Validates email address format
 */
function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email.trim());
}

/**
 * Universal Email Dispatcher
 * Coordinates React Email rendering and provider delivery.
 * Supports explicit EMAIL_PROVIDER selection ('sendgrid' | 'mailtrap') regardless of NODE_ENV.
 *
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} options.template - Template registry key ('welcome', 'passwordReset', etc.)
 * @param {Object} options.data - Template props
 * @param {string} [options.from] - Optional custom sender email override
 * @returns {Promise<Object>} Delivery summary
 */
async function sendEmail({ to, subject, template, data = {}, from }) {
  // 1) Validate recipient
  if (!isValidEmail(to)) {
    throw new Error(`[Email Service] Invalid recipient email address: "${to}"`);
  }

  // 2) Validate subject
  if (!subject || typeof subject !== 'string') {
    throw new Error('[Email Service] A valid email subject is required.');
  }

  // 3) Authoritative provider resolution & upfront validation
  const providerName = config.getProvider();
  config.validateProviderConfig(providerName);

  const provider = providerName === 'sendgrid' ? sendgridProvider : mailtrapProvider;

  // 4) Render React Email template to HTML and plain text
  const { html, text } = await renderEmail(template, {
    ...data,
    frontendUrl: data.frontendUrl || config.frontendUrl,
  });

  // 5) Dispatch email through the designated provider
  const startTime = Date.now();
  try {
    const result = await provider.sendMail({
      to: to.trim(),
      subject,
      html,
      text,
      from,
    });

    const duration = Date.now() - startTime;
    return {
      success: true,
      provider: providerName,
      to,
      subject,
      durationMs: duration,
      ...result,
    };
  } catch (err) {
    const duration = Date.now() - startTime;
    console.error(
      `[Email Service Error] Delivery via ${providerName} failed after ${duration}ms: ${err.message}`
    );
    // Strict requirement: Never silently fall back to another provider
    throw err;
  }
}

module.exports = {
  sendEmail,
  isValidEmail,
};
