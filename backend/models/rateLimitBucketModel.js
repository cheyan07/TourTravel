const mongoose = require('mongoose');

/**
 * Atomic rolling-window rate limit bucket persisted in MongoDB.
 * Enables concurrency-safe sliding-window tracking across processes without storing raw PII.
 */
const rateLimitEventSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    ts: { type: Number, required: true },
  },
  { _id: false }
);

const rateLimitBucketSchema = new mongoose.Schema(
  {
    keyHash: {
      type: String,
      required: true,
      unique: true,
    },
    scope: {
      type: String,
      required: true,
      index: true,
    },
    events: {
      type: [rateLimitEventSchema],
      default: [],
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  {
    versionKey: false,
  }
);

const RateLimitBucket = mongoose.model('RateLimitBucket', rateLimitBucketSchema);

module.exports = RateLimitBucket;
