const mongoose = require('mongoose');

/**
 * Records payment integrity mismatches, duplicate payment attempts, or stale-refund
 * conflicts so no booking is silently corrupted and admins can reconcile/refund safely.
 */
const paymentDiscrepancySchema = new mongoose.Schema({
  booking: {
    type: mongoose.Schema.ObjectId,
    ref: 'Booking',
    index: true,
  },
  user: {
    type: mongoose.Schema.ObjectId,
    ref: 'User',
    index: true,
  },
  tour: {
    type: mongoose.Schema.ObjectId,
    ref: 'Tour',
  },
  stripeCheckoutSessionId: {
    type: String,
    trim: true,
    index: true,
  },
  stripePaymentIntentId: {
    type: String,
    trim: true,
  },
  stripeEventId: {
    type: String,
    trim: true,
  },
  reason: {
    type: String,
    required: true,
    enum: [
      'amount_mismatch',
      'currency_mismatch',
      'session_mismatch',
      'identity_mismatch',
      'duplicate_payment_conflict',
      'refunded_booking_conflict',
      'unmapped_paid_session',
      'refund_amount_mismatch',
      'refund_currency_mismatch',
      'refund_state_conflict',
      'unmapped_refund_event',
    ],
  },
  expectedAmountMinor: Number,
  actualAmountMinor: Number,
  expectedCurrency: String,
  actualCurrency: String,
  details: {
    type: String,
    trim: true,
  },
  status: {
    type: String,
    enum: ['open', 'resolved', 'ignored'],
    default: 'open',
    index: true,
  },
  resolutionNote: {
    type: String,
    trim: true,
  },
  resolvedAt: Date,
  resolvedBy: {
    type: mongoose.Schema.ObjectId,
    ref: 'User',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

paymentDiscrepancySchema.index(
  { stripeCheckoutSessionId: 1, reason: 1 },
  {
    unique: true,
    partialFilterExpression: { stripeCheckoutSessionId: { $type: 'string' } },
  }
);

const PaymentDiscrepancy = mongoose.model('PaymentDiscrepancy', paymentDiscrepancySchema);

module.exports = PaymentDiscrepancy;
