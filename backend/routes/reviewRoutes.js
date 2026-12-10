const express = require('express');
const reviewController = require('./../controllers/reviewController');
const authController = require('./../controllers/authController');

// Create router
// mergeParams allows access to params from parent routes
// e.g. /tours/:tourId/reviews → req.params.tourId
const router = express.Router({ mergeParams: true });

router
  .route('/')
  // Get all reviews (public)
  // Works for:
  // GET /api/v1/reviews
  // GET /api/v1/tours/:tourId/reviews
  .get(reviewController.getAllReviews)
  .post(authController.protect, authController.restrictTo('user'), reviewController.createReview);

router
  .route('/:id')
  // Get a single review by ID (public)
  // GET /api/v1/reviews/:id
  .get(reviewController.getReview)
  .patch(
    authController.protect,
    authController.restrictTo('user', 'admin'),
    reviewController.updateReview
  )
  .delete(
    authController.protect,
    authController.restrictTo('user', 'admin'),
    reviewController.deleteReview
  );

module.exports = router;
