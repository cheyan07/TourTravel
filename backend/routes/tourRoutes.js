const express = require('express');
const tourController = require('./../controllers/tourController');
const authController = require('./../controllers/authController');
const reviewRouter = require('./../routes/reviewRoutes');
const { createTourSearchLimiter } = require('./../middleware/rateLimiters');

const router = express.Router();
const tourSearchLimiter = createTourSearchLimiter();

router.use('/:tourId/reviews', reviewRouter);

router
  .route('/top-5-cheap')
  .get(tourSearchLimiter, tourController.aliasTopTours, tourController.getAllTours);

router.route('/tour-stats').get(tourController.getTourStats);
router
  .route('/monthly-plan/:year')
  .get(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide', 'guide'),
    tourController.getMonthlyPlan
  );

router
  .route('/tours-within/:distance/center/:latlng/unit/:unit')
  .get(tourSearchLimiter, tourController.getToursWithin);

router.route('/distances/:latlng/unit/:unit').get(tourSearchLimiter, tourController.getDistances);

router
  .route('/')
  .get(tourSearchLimiter, tourController.getAllTours)
  .post(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.createTour
  );

router.route('/slug/:slug').get(tourController.getTourBySlug);

// =========================================================================
// CLOUDINARY IMAGE MANAGEMENT ROUTES (Admin & Lead-guide only)
// =========================================================================
router
  .route('/:id/image-config')
  .get(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.getTourImageConfig
  );

router
  .route('/:id/image-cover')
  .post(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.uploadCoverSingle,
    tourController.uploadTourCoverCloudinary
  )
  .delete(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.deleteTourCover
  );

router
  .route('/:id/images')
  .post(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.uploadGalleryMultiple,
    tourController.uploadTourGalleryCloudinary
  )
  .delete(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.deleteTourGalleryImage
  );

router
  .route('/:id/image-urls')
  .patch(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.updateTourImageUrlsManual
  );

router
  .route('/:id')
  .get(tourController.getTour)
  .patch(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.updateTour
  )
  .delete(
    authController.protect,
    authController.restrictTo('admin', 'lead-guide'),
    tourController.deleteTour
  );

module.exports = router;
