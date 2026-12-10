const express = require('express');
const bookingController = require('./../controllers/bookingController');
const authController = require('./../controllers/authController');

const router = express.Router();

// All booking routes below are protected (require valid JWT login)
router.use(authController.protect);

// Modernized Checkout Session creation endpoint (POST) & backward-compatible GET alias
// Restricted to users with verified email address
router.post(
  '/checkout-session/:tourId',
  authController.requireVerifiedEmail,
  bookingController.getCheckoutSession
);
router.get(
  '/checkout-session/:tourId',
  authController.requireVerifiedEmail,
  bookingController.getCheckoutSession
);

// Secure payment verification endpoint (invoked on return from Stripe Hosted Checkout)
router.post('/verify-session', bookingController.verifySession);

// Secure booking reconciliation endpoint (invoked by user on a pending booking attempt)
router.post('/:bookingId/reconcile', bookingController.reconcileBooking);

// Payment status verification endpoint (read-only query)
router.get('/session-status/:sessionId', bookingController.getSessionStatus);

// User bookings (returns all lifecycle states: paid, pending, failed, expired)
router.get('/my-bookings', bookingController.getMyBookings);
router.get('/my-tours', bookingController.getMyTours);

// Admin & Lead-guide only routes
router.use(authController.restrictTo('admin', 'lead-guide'));

router
  .route('/')
  .get(bookingController.getAllBookings)
  .post(authController.requireVerifiedEmail, bookingController.createBooking);

router
  .route('/:id')
  .get(bookingController.getBooking)
  .patch(bookingController.updateBooking)
  .delete(bookingController.deleteBooking);

module.exports = router;
