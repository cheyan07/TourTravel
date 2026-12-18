const express = require('express');
const bookingController = require('./../controllers/bookingController');
const authController = require('./../controllers/authController');
const {
  checkoutCreateLimiter,
  paymentReconcileLimiter,
  paymentVerifyLimiter,
  sessionStatusLimiter,
  refundRequestLimiter,
} = require('./../middleware/rateLimiters');

const router = express.Router();

// All booking routes require valid JWT authentication
router.use(authController.protect);

// Checkout session creation (POST only; state-changing GET endpoint removed)
router.post(
  '/checkout-session/:tourId',
  authController.requireVerifiedEmail,
  checkoutCreateLimiter,
  bookingController.getCheckoutSession
);

// Explicit payment verification & reconciliation mutations (POST)
router.post('/verify-session', paymentVerifyLimiter, bookingController.verifySession);
router.post('/:bookingId/reconcile', paymentReconcileLimiter, bookingController.reconcileBooking);

// Read-only payment status query
router.get('/session-status/:sessionId', sessionStatusLimiter, bookingController.getSessionStatus);

// Authenticated customer bookings
router.get('/my-bookings', bookingController.getMyBookings);
router.get('/my-tours', bookingController.getMyTours);

// Admin payment discrepancy & refund endpoints
router.get(
  '/discrepancies',
  authController.restrictTo('admin'),
  bookingController.getPaymentDiscrepancies
);
router.patch(
  '/discrepancies/:discrepancyId/resolve',
  authController.restrictTo('admin'),
  bookingController.resolvePaymentDiscrepancy
);

// Owner or Admin refund & booking cancellation endpoints (real Stripe Refunds API)
router.post('/:id/refund', refundRequestLimiter, bookingController.refundBooking);
router.post('/:id/cancel', refundRequestLimiter, bookingController.cancelAndRefundBooking);

// Admin & Lead-guide operational booking management (financial fields protected in controller)
const restrictStaff = authController.restrictTo('admin', 'lead-guide');

router
  .route('/')
  .get(restrictStaff, bookingController.getAllBookings)
  .post(restrictStaff, authController.requireVerifiedEmail, bookingController.createBooking);

router
  .route('/:id')
  .get(restrictStaff, bookingController.getBooking)
  .patch(restrictStaff, bookingController.updateBooking)
  .delete(restrictStaff, bookingController.deleteBooking);

module.exports = router;
