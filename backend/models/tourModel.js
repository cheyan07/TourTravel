const mongoose = require('mongoose'); //Imports Mongoose, which is an ODM (Object Data Modeling) library.  Define schemas, Create models, Talk to MongoDB using JavaScript objects instead of raw queries
const slugify = require('slugify'); //Used to convert human-readable text into URL-friendly strings  ->  slugify('The Forest Hiker', { lower: true }) // → 'the-forest-hiker'
// const User = require('./userModel');
// const validator = require('validator');

// “I am defining the blueprint of a Tour document that will be stored in MongoDB.”
const tourSchema = new mongoose.Schema(
  {
    name: {
      // Tour name
      type: String,
      required: [true, 'A tour must have a name'],
      unique: true,
      trim: true,
      maxlength: [40, 'A tour name must have less or equal then 40 characters'],
      minlength: [10, 'A tour name must have more or equal then 10 characters'],
      // validate: [validator.isAlpha, 'Tour name must only contain characters']
    },
    slug: String, // URL-friendly name
    duration: {
      // Duration in days
      type: Number,
      required: [true, 'A tour must have a duration'],
    },
    maxGroupSize: {
      // Max people allowed
      type: Number,
      required: [true, 'A tour must have a group size'],
    },
    difficulty: {
      // Difficulty level
      type: String,
      required: [true, 'A tour must have a difficulty'],
      enum: {
        values: ['easy', 'medium', 'difficult'],
        message: 'Difficulty is either: easy, medium, difficult',
      },
    },
    ratingsAverage: {
      // Average rating
      type: Number,
      default: 4.5,
      min: [1, 'Rating must be above 1.0'],
      max: [5, 'Rating must be below 5.0'],
      set: val => Math.round(val * 10) / 10, // 4.666666, 46.6666, 47, 4.7
    },
    ratingsQuantity: {
      // Number of ratings
      type: Number,
      default: 0,
    },
    price: {
      // Tour price
      type: Number,
      required: [true, 'A tour must have a price'],
    },
    priceDiscount: {
      type: Number,
      validate: {
        validator: function (val) {
          if (val === null || val === undefined) return true;
          // On Query updates (`findByIdAndUpdate`), `this` is the query rather than the full document
          if (typeof this.getUpdate === 'function') {
            const update = this.getUpdate() || {};
            const updatedPrice = update.price ?? update.$set?.price;
            return updatedPrice !== undefined ? val < updatedPrice : true;
          }
          return val < this.price;
        },
        message: 'Discount price ({VALUE}) should be below regular price',
      },
    },
    summary: {
      // Tour summary
      type: String,
      trim: true,
      required: [true, 'A tour must have a description'],
    },
    description: {
      // Tour description
      type: String,
      trim: true,
    },
    imageCover: {
      // Cover image (URL or local filename)
      type: String,
      required: [true, 'A tour must have a cover image'],
    },
    imageCoverPublicId: {
      // Cloudinary public ID for the cover image
      type: String,
      default: null,
    },
    images: {
      // Additional gallery images (URLs or filenames)
      type: [String],
      default: [],
    },
    imagePublicIds: {
      // Cloudinary public IDs for gallery images
      type: [String],
      default: [],
    },
    createdAt: {
      // Creation date
      type: Date,
      default: Date.now,
      select: false,
    },
    startDates: [Date], // Start dates
    secretTour: {
      // Secret tour
      type: Boolean,
      default: false,
    },

    // Starting location of the tour (GeoJSON format)
    // GeoJSON is a standard way to store location data so MongoDB
    // can perform geospatial queries like "tours near me"
    startLocation: {
      // Starting location (GeoJSON)
      // GeoJSON requires a 'type' field
      // 'Point' means a single location (not a line or area)
      type: {
        type: String, // Data type of this field
        default: 'Point', // Always a Point for single location
        enum: ['Point'], // Restricts value to 'Point' only
      },

      // Coordinates are stored as [longitude, latitude]
      // IMPORTANT: Order is [lng, lat], NOT [lat, lng]
      coordinates: [Number],
      address: String, // Human-readable address of the location
      description: String, // Short description of the location
    },
    locations: [
      // Tour locations (GeoJSON)
      {
        type: {
          type: String,
          default: 'Point',
          enum: ['Point'],
        },
        coordinates: [Number],
        address: String,
        description: String,
        day: Number,
      },
    ],
    guides: [
      // Tour guides (User references)
      {
        type: mongoose.Schema.ObjectId,
        ref: 'User',
      },
    ],
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// tourSchema.index({ price: 1 });
// Index for sorting tours by price (ascending)
// and ratingsAverage (descending) for fast queries
tourSchema.index({ price: 1, ratingsAverage: -1 });

// Index on slug field for fast lookup by URL
// Used when fetching tour details by slug
tourSchema.index({ slug: 1 });

// Geospatial index on startLocation
// Required for MongoDB to run geo queries like:
// - tours near a location
// - distance calculations
tourSchema.index({ startLocation: '2dsphere' });

// -------------------- VIRTUAL FIELD --------------------

// Create a virtual property called 'durationWeeks'
// Virtual fields are NOT stored in the database
// They are calculated dynamically when data is sent to the client
tourSchema.virtual('durationWeeks').get(function () {
  // 'this' refers to the current Tour document
  // Convert duration from days to weeks
  return this.duration / 7;
});

// -------------------- VIRTUAL POPULATE --------------------

// Create a virtual field called 'reviews'
// This allows us to populate reviews related to a tour
// WITHOUT storing review IDs inside the Tour document
tourSchema.virtual('reviews', {
  // Name of the model to populate from
  // Mongoose will look up the 'Review' model by this name
  ref: 'Review',

  // Field in the Review model that stores the Tour ID
  // (i.e., review.tour contains the tour's _id)
  foreignField: 'tour',

  // Field in the current Tour model to match with foreignField
  // '_id' of Tour is matched with 'tour' field in Review
  localField: '_id',
});

// -------------------- DOCUMENT MIDDLEWARE --------------------
// Document middleware runs on individual documents
// It executes before or after saving a document to MongoDB

tourSchema.pre('save', function () {
  this.slug = slugify(this.name, { lower: true });
});

// Keep gallery images and Cloudinary public IDs strictly 1:1 index-aligned
tourSchema.pre('save', function () {
  if (!Array.isArray(this.images)) {
    this.images = [];
  }
  if (!Array.isArray(this.imagePublicIds)) {
    this.imagePublicIds = [];
  }

  if (this.imagePublicIds.length < this.images.length) {
    while (this.imagePublicIds.length < this.images.length) {
      this.imagePublicIds.push(null);
    }
  } else if (this.imagePublicIds.length > this.images.length) {
    this.imagePublicIds = this.imagePublicIds.slice(0, this.images.length);
  }

  // Non-Cloudinary images (placeholders, local paths, external URLs) must have null public IDs
  for (let i = 0; i < this.images.length; i++) {
    const url = this.images[i];
    if (!url || typeof url !== 'string' || !url.includes('res.cloudinary.com')) {
      this.imagePublicIds[i] = null;
    }
  }

  if (
    !this.imageCover ||
    typeof this.imageCover !== 'string' ||
    !this.imageCover.includes('res.cloudinary.com')
  ) {
    this.imageCoverPublicId = null;
  }
});

tourSchema.pre(/^find/, function () {
  this.find({ secretTour: { $ne: true } });
});

tourSchema.pre(/^find/, function () {
  this.populate({
    path: 'guides',
    select: '-__v -passwordChangedAt',
  });
});

// Create the Tour model using the tour schema
// This registers the model with Mongoose and links it to the 'tours' collection
const Tour = mongoose.model('Tour', tourSchema);

// Export the Tour model so it can be used in controllers and other files
module.exports = Tour;
