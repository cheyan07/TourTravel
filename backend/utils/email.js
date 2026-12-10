const { sendEmail } = require('../services/email/email.service');
const config = require('../services/email/email.config');

/**
 * Modernized TourTravel Email Service Interface
 * Preserves 100% backward-compatible signature for authController and controllers,
 * while executing modern React Email templates via SendGrid (prod) & Mailtrap (dev).
 */
module.exports = class Email {
  /**
   * Constructs an Email instance matching the existing application interface.
   * @param {Object} user - User document or object containing email and name
   * @param {string} [url] - Contextual URL (e.g. account profile, password reset link)
   */
  constructor(user, url) {
    this.to = user?.email;
    this.firstName = user?.name ? user.name.split(' ')[0] : 'Traveler';
    this.url = url;
    this.from = `${config.fromName} <${config.fromEmail}>`;
  }

  /**
   * Generic sender delegating to the React Email Service pipeline
   * @param {string} template - Registered template name ('welcome', 'passwordReset', etc.)
   * @param {string} subject - Email subject
   * @param {Object} [extraData] - Additional template variables
   */
  async send(template, subject, extraData = {}) {
    return await sendEmail({
      to: this.to,
      subject,
      template,
      data: {
        firstName: this.firstName,
        url: this.url,
        resetURL: this.url,
        ...extraData,
      },
    });
  }

  /**
   * Sends welcome email after user signup
   */
  async sendWelcome() {
    await this.send('welcome', 'Welcome to the TourTravel Collective!');
  }

  /**
   * Sends password reset email with secure 10-minute token
   */
  async sendPasswordReset() {
    await this.send('passwordReset', 'TourTravel — Password Reset Request (Valid for 10 minutes)');
  }

  /**
   * Sends booking confirmation after verified Stripe payment
   * @param {Object} bookingData - Details of confirmed booking
   */
  async sendBookingConfirmation(bookingData) {
    await this.send(
      'bookingConfirmation',
      `Confirmed Departure — ${bookingData.tourName} [#${bookingData.bookingRef}]`,
      bookingData
    );
  }

  /**
   * Sends notification when payment attempt was cancelled or failed
   * @param {Object} bookingData - Details of failed booking attempt
   */
  async sendPaymentFailed(bookingData) {
    await this.send(
      'paymentFailed',
      `Payment Notification — Checkout Pending [#${bookingData.bookingRef}]`,
      bookingData
    );
  }

  /**
   * Sends 6-digit OTP verification code for new user registration or unverified account activation
   * @param {string} otp - 6-digit numeric verification code
   */
  async sendEmailVerification(otp) {
    await this.send('emailVerification', `TourTravel — Your Verification Code (${otp})`, { otp });
  }
};
