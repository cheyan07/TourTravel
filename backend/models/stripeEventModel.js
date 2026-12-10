const mongoose = require('mongoose');

/**
 * Durable Stripe Webhook Event processing log.
 * Tracks lifecycle state (`received` -> `processing` -> `completed` | `failed`)
 * with lease expiration so interrupted handlers can be safely retried without
 * double-fulfilling concurrent deliveries.
 */
const stripeEventSchema = new mongoose.Schema({
  eventId: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  type: {
    type: String,
    required: true,
    trim: true,
  },
  sessionId: {
    type: String,
    trim: true,
    index: true,
  },
  bookingId: {
    type: mongoose.Schema.ObjectId,
    ref: 'Booking',
  },
  status: {
    type: String,
    enum: ['received', 'processing', 'completed', 'failed'],
    default: 'received',
    index: true,
  },
  attempts: {
    type: Number,
    default: 1,
  },
  receivedAt: {
    type: Date,
    default: Date.now,
  },
  processingStartedAt: {
    type: Date,
  },
  leaseExpiresAt: {
    type: Date,
    index: true,
  },
  completedAt: {
    type: Date,
  },
  processedAt: {
    type: Date,
  },
  outcome: {
    type: String,
    trim: true,
  },
  lastError: {
    type: String,
    trim: true,
  },
});

// Expire only completed webhook logs after 30 days so failed/interrupted events stay durable
stripeEventSchema.index(
  { completedAt: 1 },
  {
    expireAfterSeconds: 60 * 60 * 24 * 30,
    partialFilterExpression: { status: 'completed' },
  }
);

const StripeEvent = mongoose.model('StripeEvent', stripeEventSchema);

module.exports = StripeEvent;
