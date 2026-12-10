const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema(
  {
    // Reference to the tour that is being booked
    tour: {
      type: mongoose.Schema.ObjectId,
      ref: 'Tour',
      required: [true, 'Booking must belong to a Tour!'],
    },

    // Reference to the user who made the booking
    user: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
      required: [true, 'Booking must belong to a User!'],
    },

    // Price of the tour at the time of booking (in INR rupees)
    // Synchronized with totalPrice for full backward compatibility
    price: {
      type: Number,
      required: [true, 'Booking must have a price.'],
    },

    // Price per person at the time of booking
    pricePerPerson: {
      type: Number,
    },

    // Authoritative total price for all travelers (numberOfTravelers * pricePerPerson)
    totalPrice: {
      type: Number,
    },

    // Single Point of Contact (SPOC) information snapshot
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

    // Group travelers roster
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

    // Number of travelers in this group booking
    numberOfTravelers: {
      type: Number,
      default: 1,
      min: [1, 'Number of travelers must be at least 1'],
    },

    // Currency used for the booking (default: 'inr')
    currency: {
      type: String,
      default: 'inr',
      lowercase: true,
      trim: true,
    },

    // Timestamp when the booking attempt was created
    createdAt: {
      type: Date,
      default: Date.now,
    },

    // Timestamp when payment was confirmed by Stripe / webhook
    paidAt: {
      type: Date,
    },

    // Backward-compatible boolean indicator (synchronized with paymentStatus)
    paid: {
      type: Boolean,
      default: false,
    },

    // Persistent payment lifecycle state: 'pending' | 'paid' | 'failed' | 'expired' | 'refunded'
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'expired', 'refunded'],
      default: 'pending',
    },

    // Stripe Hosted Checkout Session ID (e.g. cs_test_...)
    stripeCheckoutSessionId: {
      type: String,
      trim: true,
    },

    // Stripe PaymentIntent ID (e.g. pi_...)
    stripePaymentIntentId: {
      type: String,
      trim: true,
    },

    // Client/session idempotency key to prevent duplicate booking attempts
    idempotencyKey: {
      type: String,
      trim: true,
    },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes
// Sparse unique index on stripeCheckoutSessionId ensures idempotent webhook and payment reconciliation
bookingSchema.index({ stripeCheckoutSessionId: 1 }, { unique: true, sparse: true });
bookingSchema.index({ user: 1, createdAt: -1 });
bookingSchema.index({ user: 1, tour: 1, paymentStatus: 1 });
bookingSchema.index({ tour: 1 });
bookingSchema.index({ idempotencyKey: 1 }, { sparse: true });

// Keep price, totalPrice, numberOfTravelers, and payment flags synchronized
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

  // Strictly synchronize paid boolean with authoritative paymentStatus
  if (this.paymentStatus === 'paid') {
    this.paid = true;
    if (!this.paidAt) {
      this.paidAt = new Date();
    }
  } else {
    this.paid = false;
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
