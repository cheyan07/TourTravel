const sgMail = require('@sendgrid/mail');
const config = require('../email.config');

let isInitialized = false;

function initSendGrid() {
  const apiKey =
    process.env.SENDGRID_API_KEY || process.env.SENDGRID_PASSWORD || config.sendgrid.apiKey;
  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim() === '') {
    throw new Error(
      '[SendGrid Provider] SENDGRID_API_KEY is not configured in environment variables. Set SENDGRID_API_KEY to send emails via SendGrid.'
    );
  }

  sgMail.setApiKey(apiKey.trim());
  isInitialized = true;
  return true;
}

/**
 * SendGrid Mail Send API Dispatcher
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} options.html - Rendered HTML content
 * @param {string} options.text - Plain text content
 * @param {string} [options.from] - Custom from address override
 */
async function sendMail({ to, subject, html, text, from }) {
  initSendGrid();

  const fromAddress = from || process.env.EMAIL_FROM || config.fromEmail;
  const fromName = process.env.EMAIL_FROM_NAME || config.fromName;
  const replyTo = process.env.EMAIL_REPLY_TO || config.replyTo;

  const msg = {
    to,
    from: {
      email: fromAddress,
      name: fromName,
    },
    subject,
    text,
    html,
  };

  if (replyTo) {
    msg.replyTo = replyTo;
  }

  try {
    const [response] = await sgMail.send(msg);
    console.log(
      `[SendGrid Provider] Dispatched email "${subject}" to ${to} (Status: ${response.statusCode})`
    );
    return {
      success: true,
      provider: 'sendgrid',
      statusCode: response.statusCode,
      messageId: response.headers?.['x-message-id'] || null,
    };
  } catch (error) {
    const errorDetails = error.response?.body?.errors
      ? JSON.stringify(error.response.body.errors)
      : error.message;

    console.error(`[SendGrid Provider Error] Failed to send email to ${to}: ${errorDetails}`);
    throw new Error(`SendGrid delivery failure: ${errorDetails}`);
  }
}

module.exports = {
  sendMail,
  initSendGrid,
};
