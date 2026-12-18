const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema(
  {
    tour: {
      type: mongoose.Schema.ObjectId,
      ref: 'Tour',
      required: [true, 'Booking must belong to a Tour!'],
    },
    user: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
      required: [true, 'Booking must belong to a User!'],
    },
    // Authoritative price in INR rupees (synchronized with totalPrice for backward compatibility)
    price: {
      type: Number,
      required: [true, 'Booking must have a price.'],
    },
    pricePerPerson: {
      type: Number,
    },
    totalPrice: {
      type: Number,
    },
    spoc: {
      name: {
        type: String,
        trim: true,
      },
      email: {
        type: String,
        trim: true,
        lowercase: true,
      },
      phone: {
        type: String,
        trim: true,
      },
    },
    travelers: [
      {
        name: {
          type: String,
          required: [true, 'Traveler name is required'],
          trim: true,
        },
        age: {
          type: Number,
          required: [true, 'Traveler age is required'],
          min: [1, 'Traveler age must be at least 1'],
        },
      },
    ],
    numberOfTravelers: {
      type: Number,
      default: 1,
      min: [1, 'Number of travelers must be at least 1'],
    },
    currency: {
      type: String,
      default: 'inr',
      lowercase: true,
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    paidAt: {
      type: Date,
    },
    refundedAt: {
      type: Date,
    },
    refundInitiatedAt: {
      type: Date,
    },
    refundFailedAt: {
      type: Date,
    },
    refundReason: {
      type: String,
      trim: true,
    },
    refundFailureReason: {
      type: String,
      trim: true,
    },
    stripeRefundId: {
      type: String,
      trim: true,
    },
    refundStatus: {
      type: String,
      enum: ['none', 'pending', 'succeeded', 'failed', 'canceled'],
      default: 'none',
    },
    refundAmount: {
      type: Number,
    },
    refundAmountMinor: {
      type: Number,
    },
    refundCurrency: {
      type: String,
      lowercase: true,
      trim: true,
    },
    refundIdempotencyKey: {
      type: String,
      trim: true,
    },
    refundAttemptCount: {
      type: Number,
      default: 0,
    },
    refundInitiatedBy: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
    },
    bookingStatus: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled'],
      default: 'pending',
    },
    cancelledAt: {
      type: Date,
    },
    cancellationReason: {
      type: String,
      trim: true,
    },
    capacityRestored: {
      type: Boolean,
      default: false,
    },
    capacityRestoredAt: {
      type: Date,
    },
    supersededAt: {
      type: Date,
    },
    // Backward-compatible boolean indicator synchronized with paymentStatus
    paid: {
      type: Boolean,
      default: false,
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'expired', 'refund_pending', 'refunded', 'refund_failed'],
      default: 'pending',
    },
    stripeCheckoutSessionId: {
      type: String,
      trim: true,
    },
    stripePaymentIntentId: {
      type: String,
      trim: true,
    },
    // Client/request idempotency key (unique per user when present)
    idempotencyKey: {
      type: String,
      trim: true,
    },
    // Canonical SHA-256 fingerprint of the immutable checkout snapshot
    requestHash: {
      type: String,
      trim: true,
    },
    // Deterministic idempotency key passed to Stripe SDK for this checkout attempt
    stripeIdempotencyKey: {
      type: String,
      trim: true,
    },
    hasPaymentDiscrepancy: {
      type: Boolean,
      default: false,
    },
    lastPaymentError: {
      type: String,
      trim: true,
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Sparse unique index ensures one checkout session maps to at most one booking
bookingSchema.index({ stripeCheckoutSessionId: 1 }, { unique: true, sparse: true });
bookingSchema.index({ stripePaymentIntentId: 1 }, { sparse: true });
bookingSchema.index({ stripeRefundId: 1 }, { unique: true, sparse: true });
bookingSchema.index({ user: 1, createdAt: -1 });
bookingSchema.index({ user: 1, tour: 1, paymentStatus: 1 });
bookingSchema.index({ tour: 1 });
// User-scoped unique idempotency constraint (applied only when idempotencyKey is a string)
bookingSchema.index(
  { user: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);

// Keep price, totalPrice, numberOfTravelers, and payment flags strictly synchronized
bookingSchema.pre('save', function () {
  if (this.travelers && this.travelers.length > 0) {
    this.numberOfTravelers = this.travelers.length;
  }
  if (this.totalPrice && !this.price) {
    this.price = this.totalPrice;
  } else if (this.price && !this.totalPrice) {
    this.totalPrice = this.price;
  }
  if (!this.pricePerPerson && this.totalPrice && this.numberOfTravelers) {
    this.pricePerPerson = Math.round(this.totalPrice / this.numberOfTravelers);
  }

  if (['paid', 'refund_pending', 'refund_failed'].includes(this.paymentStatus)) {
    this.paid = true;
    if (this.bookingStatus !== 'cancelled') {
      this.bookingStatus = 'confirmed';
    }
    if (!this.paidAt) {
      this.paidAt = new Date();
    }
  } else {
    this.paid = false;
    if (this.paymentStatus === 'refunded') {
      this.bookingStatus = 'cancelled';
      if (!this.refundedAt) {
        this.refundedAt = new Date();
      }
      if (!this.cancelledAt) {
        this.cancelledAt = this.refundedAt;
      }
    } else if (['failed', 'expired'].includes(this.paymentStatus) && this.supersededAt) {
      this.bookingStatus = 'cancelled';
    }
  }
});

/**
 * Verifies whether the specified user has an eligible, verified paid booking for a specific tour.
 * Excludes pending, failed, expired, refunded, or unverified legacy bookings without payment proof.
 */
bookingSchema.statics.findVerifiedPaidBooking = function (userId, tourId) {
  return this.findOne({
    user: userId,
    tour: tourId,
    paid: true,
    $or: [
      {
        paymentStatus: 'paid',
        $or: [
          { stripeCheckoutSessionId: { $exists: true, $nin: [null, ''] } },
          { stripePaymentIntentId: { $exists: true, $nin: [null, ''] } },
          { paidAt: { $exists: true, $ne: null } },
        ],
      },
      {
        // Legacy pre-migration compatibility only when verified Stripe PaymentIntent exists
        paymentStatus: { $exists: false },
        stripePaymentIntentId: { $exists: true, $nin: [null, ''] },
      },
    ],
  })
    .setOptions({ skipPopulate: true })
    .select('_id paymentStatus paid paidAt stripeCheckoutSessionId stripePaymentIntentId');
};

// Automatically populate user and tour data unless skipped for lightweight checks
bookingSchema.pre(/^find/, function () {
  if (this.getOptions().skipPopulate) return;

  this.populate({
    path: 'user',
    select: 'name email photo',
  }).populate({
    path: 'tour',
    select: 'name imageCover slug duration difficulty price summary startLocation startDates',
  });
});

const Booking = mongoose.model('Booking', bookingSchema);

module.exports = Booking;
