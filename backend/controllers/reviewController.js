const mongoose = require('mongoose');
const Review = require('./../models/reviewModel');
const Tour = require('./../models/tourModel');
const Booking = require('./../models/bookingModel');
const factory = require('./handlerFactory');
const catchAsync = require('./../utils/catchAsync');
const AppError = require('./../utils/appError');

const isStrictObjectId = val =>
  Boolean(val && /^[a-f\d]{24}$/i.test(String(val)) && mongoose.Types.ObjectId.isValid(val));

const extractReviewAuthorId = review => {
  const populatedId = typeof review.populated === 'function' ? review.populated('user') : null;
  if (populatedId) return String(populatedId);
  if (review.user && review.user._id) return review.user._id.toString();
  if (review.user) return review.user.toString();
  return null;
};

/**
 * Loads a review by ID, verifies optional nested :tourId scope, and checks
 * whether req.user is either the review owner or an administrator.
 */
const findAndAuthorizeReview = async (req, next) => {
  if (!isStrictObjectId(req.params.id)) {
    next(new AppError('Invalid review ID format.', 400));
    return null;
  }

  if (req.params.tourId && !isStrictObjectId(req.params.tourId)) {
    next(new AppError('Invalid tour ID format.', 400));
    return null;
  }

  const review = await Review.findById(req.params.id);
  if (!review) {
    next(new AppError('No review found with that ID.', 404));
    return null;
  }

  if (req.params.tourId && review.tour.toString() !== req.params.tourId) {
    next(new AppError('No review found for this tour with that ID.', 404));
    return null;
  }

  const authorId = extractReviewAuthorId(review);
  const isOwner = Boolean(authorId && authorId === req.user.id);
  const isAdmin = req.user.role === 'admin';

  if (!isOwner && !isAdmin) {
    next(new AppError('You do not have permission to perform this action on this review.', 403));
    return null;
  }

  return review;
};

// Legacy helper hardened: nested :tourId and authenticated req.user.id are strictly enforced
exports.setTourUserIds = (req, res, next) => {
  if (req.params.tourId) req.body.tour = req.params.tourId;
  req.body.user = req.user.id;
  next();
};

exports.getAllReviews = factory.getAll(Review);

exports.getReview = catchAsync(async (req, res, next) => {
  if (!isStrictObjectId(req.params.id)) {
    return next(new AppError('Invalid review ID format.', 400));
  }

  if (req.params.tourId && !isStrictObjectId(req.params.tourId)) {
    return next(new AppError('Invalid tour ID format.', 400));
  }

  const doc = await Review.findById(req.params.id);
  if (!doc) {
    return next(new AppError('No document found with that ID', 404));
  }

  if (req.params.tourId && doc.tour.toString() !== req.params.tourId) {
    return next(new AppError('No review found for this tour with that ID.', 404));
  }

  res.status(200).json({
    status: 'success',
    data: {
      data: doc,
    },
  });
});

/**
 * Creates a new review ONLY if the authenticated user has a verified,
 * paid booking for the target tour. Ignores client-supplied user IDs and
 * enforces nested :tourId when called under /tours/:tourId/reviews.
 */
exports.createReview = catchAsync(async (req, res, next) => {
  const tourId = req.params.tourId || req.body.tour;
  const userId = req.user.id;

  if (!isStrictObjectId(tourId)) {
    return next(new AppError('Please provide a valid tour ID.', 400));
  }

  const tour = await Tour.findById(tourId).select('_id');
  if (!tour) {
    return next(new AppError('No tour found with that ID.', 404));
  }

  const eligibleBooking = await Booking.findVerifiedPaidBooking(userId, tourId);
  if (!eligibleBooking) {
    return next(
      new AppError('You can only review tours for which you have a confirmed paid booking.', 403)
    );
  }

  const existingReview = await Review.findOne({ tour: tourId, user: userId }).select('_id');
  if (existingReview) {
    return next(new AppError('You have already submitted a review for this tour.', 400));
  }

  const doc = await Review.create({
    review: req.body.review,
    rating: req.body.rating,
    tour: tourId,
    user: userId,
  });

  res.status(201).json({
    status: 'success',
    data: {
      data: doc,
    },
  });
});

/**
 * Updates a review if req.user is the review owner or an admin.
 * Strictly allows editing only `review` and `rating`; immutable fields
 * (`user`, `tour`, `_id`, `createdAt`) cannot be altered.
 */
exports.updateReview = catchAsync(async (req, res, next) => {
  const review = await findAndAuthorizeReview(req, next);
  if (!review) return;

  const allowedUpdates = {};
  if (req.body.review !== undefined) allowedUpdates.review = req.body.review;
  if (req.body.rating !== undefined) allowedUpdates.rating = req.body.rating;

  if (Object.keys(allowedUpdates).length === 0) {
    return next(new AppError('Please provide review text or rating to update.', 400));
  }

  const updatedDoc = await Review.findByIdAndUpdate(review._id, allowedUpdates, {
    returnDocument: 'after',
    runValidators: true,
  });

  res.status(200).json({
    status: 'success',
    data: {
      data: updatedDoc,
    },
  });
});

/**
 * Deletes a review if req.user is the review owner or an admin.
 * Triggers Review findOneAndDelete hooks to recalculate tour rating metrics.
 */
exports.deleteReview = catchAsync(async (req, res, next) => {
  const review = await findAndAuthorizeReview(req, next);
  if (!review) return;

  await Review.findByIdAndDelete(review._id);

  res.status(204).json({
    status: 'success',
    data: null,
  });
});
