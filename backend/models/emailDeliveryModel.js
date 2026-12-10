const mongoose = require('mongoose');

/**
 * Lightweight MongoDB-backed email delivery outbox.
 * Ensures payment confirmation emails survive transient SMTP/API failures with bounded retries
 * while dedupeKey prevents duplicate confirmation dispatches across concurrent fulfillment paths.
 */
const emailDeliverySchema = new mongoose.Schema({
  dedupeKey: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  booking: {
    type: mongoose.Schema.ObjectId,
    ref: 'Booking',
    index: true,
  },
  to: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
  },
  subject: {
    type: String,
    required: true,
    trim: true,
  },
  template: {
    type: String,
    required: true,
    trim: true,
  },
  data: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'sent', 'failed'],
    default: 'pending',
    index: true,
  },
  attempts: {
    type: Number,
    default: 0,
  },
  maxAttempts: {
    type: Number,
    default: 5,
  },
  nextRetryAt: {
    type: Date,
    default: Date.now,
    index: true,
  },
  processingStartedAt: {
    type: Date,
  },
  sentAt: {
    type: Date,
  },
  lastError: {
    type: String,
    trim: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

emailDeliverySchema.index({ status: 1, nextRetryAt: 1 });

const EmailDelivery = mongoose.model('EmailDelivery', emailDeliverySchema);

module.exports = EmailDelivery;
