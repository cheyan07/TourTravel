const path = require('path');
const fs = require('fs');

const compiledBundlePath = path.resolve(__dirname, '../../dist/emails/index.js');
const sourceIndexPath = path.resolve(__dirname, '../../emails/index.ts');

let emailBundle = null;

/**
 * Loads or on-demand compiles the React Email TSX bundle using esbuild.
 * Ensures the CommonJS backend runtime can always execute templates.
 */
function getEmailBundle() {
  if (emailBundle) return emailBundle;

  if (fs.existsSync(compiledBundlePath)) {
    try {
      emailBundle = require(compiledBundlePath);
      return emailBundle;
    } catch (err) {
      console.warn(
        '[Email Renderer] Existing bundle load failed, recompiling on demand:',
        err.message
      );
    }
  }

  // On-demand compilation fallback for dev/testing when pre-build was not run
  try {
    const esbuild = require('esbuild');
    console.log('[Email Renderer] Compiling React Email TSX templates with esbuild...');
    esbuild.buildSync({
      entryPoints: [sourceIndexPath],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      outfile: compiledBundlePath,
      logLevel: 'warning',
    });
    // Invalidate require cache and load freshly compiled bundle
    delete require.cache[require.resolve(compiledBundlePath)];
    emailBundle = require(compiledBundlePath);
    return emailBundle;
  } catch (compileErr) {
    throw new Error(`Failed to compile React Email templates: ${compileErr.message}`);
  }
}

/**
 * Explicit template registry (prevents arbitrary file injection)
 */
const TEMPLATE_REGISTRY = {
  welcome: async data => {
    const bundle = getEmailBundle();
    return bundle.renderWelcomeEmail({
      firstName: data.firstName || 'Traveler',
      url: data.url || 'http://localhost:5173/me',
      frontendUrl: data.frontendUrl,
    });
  },

  passwordReset: async data => {
    const bundle = getEmailBundle();
    return bundle.renderPasswordResetEmail({
      firstName: data.firstName || 'Traveler',
      resetURL: data.resetURL || data.url || '',
      frontendUrl: data.frontendUrl,
    });
  },

  bookingConfirmation: async data => {
    const bundle = getEmailBundle();
    return bundle.renderBookingConfirmationEmail({
      firstName: data.firstName || data.spocName || 'Traveler',
      spocName: data.spocName || data.firstName || 'Traveler',
      tourName: data.tourName || 'Expedition Departure',
      bookingRef: data.bookingRef || 'TT-REF',
      departureDate: data.departureDate || 'TBA',
      duration: data.duration || 6,
      amount: data.amount || '0',
      currency: data.currency || 'INR',
      bookingUrl: data.bookingUrl || 'http://localhost:5173/my-tours',
      frontendUrl: data.frontendUrl,
      numberOfTravelers: data.numberOfTravelers || (data.travelers ? data.travelers.length : 1),
      pricePerPerson: data.pricePerPerson,
      travelers: data.travelers || [],
    });
  },

  paymentFailed: async data => {
    const bundle = getEmailBundle();
    return bundle.renderPaymentFailedEmail({
      firstName: data.firstName || 'Traveler',
      tourName: data.tourName || 'Expedition Departure',
      bookingRef: data.bookingRef || 'TT-REF',
      retryUrl: data.retryUrl || 'http://localhost:5173/tours',
      frontendUrl: data.frontendUrl,
    });
  },

  emailVerification: async data => {
    const bundle = getEmailBundle();
    return bundle.renderEmailVerificationEmail({
      firstName: data.firstName || 'Traveler',
      otp: data.otp || '000000',
      frontendUrl: data.frontendUrl,
    });
  },

  refundConfirmation: async data => {
    const bundle = getEmailBundle();
    return bundle.renderRefundConfirmationEmail({
      firstName: data.firstName || 'Traveler',
      tourName: data.tourName || 'Expedition Departure',
      bookingRef: data.bookingRef || 'TT-REF',
      refundRef: data.refundRef || 'N/A',
      refundAmount: data.refundAmount || '0',
      currency: data.currency || 'INR',
      refundReason: data.refundReason || 'Booking cancellation processed',
      refundedAt: data.refundedAt || 'Completed',
      bookingUrl: data.bookingUrl || 'http://localhost:5173/my-tours',
      frontendUrl: data.frontendUrl,
    });
  },
};

/**
 * Public render method
 * @param {string} template - Name from TEMPLATE_REGISTRY
 * @param {Object} data - Template variables
 * @returns {Promise<{ html: string, text: string }>}
 */
async function renderEmail(template, data = {}) {
  const renderFn = TEMPLATE_REGISTRY[template];
  if (!renderFn) {
    const valid = Object.keys(TEMPLATE_REGISTRY).join(', ');
    throw new Error(`[Email Renderer] Unknown template "${template}". Available: ${valid}`);
  }

  try {
    return await renderFn(data);
  } catch (err) {
    console.error(`[Email Renderer Error] Failed to render template "${template}":`, err.message);
    throw new Error(`Email template rendering error: ${err.message}`);
  }
}

module.exports = {
  renderEmail,
  TEMPLATE_REGISTRY,
  getEmailBundle,
};
