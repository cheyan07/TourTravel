const nodemailer = require('nodemailer');
const config = require('../email.config');

let transporter = null;

function initMailtrap() {
  const host = process.env.EMAIL_HOST || config.mailtrap.host;
  const port = parseInt(process.env.EMAIL_PORT || config.mailtrap.port, 10);
  const user = process.env.EMAIL_USERNAME || config.mailtrap.auth.user;
  const pass = process.env.EMAIL_PASSWORD || config.mailtrap.auth.pass;

  if (!user || !pass) {
    throw new Error(
      '[Mailtrap Provider Error] EMAIL_USERNAME and EMAIL_PASSWORD are required when EMAIL_PROVIDER=mailtrap. Please configure Mailtrap credentials in config.env.'
    );
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    auth: { user, pass },
  });
  return transporter;
}

function getTransporter() {
  if (!transporter) {
    return initMailtrap();
  }
  return transporter;
}

/**
 * Mailtrap SMTP Dispatcher (Development & Testing)
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} options.html - Rendered HTML content
 * @param {string} options.text - Plain text content
 * @param {string} [options.from] - Custom from address override
 */
async function sendMail({ to, subject, html, text, from }) {
  const fromAddress = from || process.env.EMAIL_FROM || config.fromEmail;
  const fromName = process.env.EMAIL_FROM_NAME || config.fromName;

  const mailOptions = {
    from: `${fromName} <${fromAddress}>`,
    to,
    subject,
    text,
    html,
  };

  try {
    const info = await getTransporter().sendMail(mailOptions);
    console.log(
      `[Mailtrap Provider] Dispatched email "${subject}" to ${to} (MessageId: ${info.messageId})`
    );
    return {
      success: true,
      provider: 'mailtrap',
      messageId: info.messageId,
      response: info.response,
    };
  } catch (error) {
    console.warn(`[Mailtrap Provider Notice] SMTP delivery failed to ${to}: ${error.message}`);
    throw error;
  }
}

module.exports = {
  sendMail,
  getTransporter,
  initMailtrap,
};
