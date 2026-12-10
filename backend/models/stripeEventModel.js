const mongoose = require('mongoose');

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
  },
  processedAt: {
    type: Date,
    default: Date.now,
    expires: 60 * 60 * 24 * 30, // Automatically expire after 30 days
  },
});

const StripeEvent = mongoose.model('StripeEvent', stripeEventSchema);

module.exports = StripeEvent;
