const mongoose = require('mongoose');
const multer = require('multer');
const Tour = require('./../models/tourModel');
const catchAsync = require('./../utils/catchAsync');
const factory = require('./handlerFactory');
const AppError = require('./../utils/appError');
const cloudinaryUtil = require('./../utils/cloudinary');
const tourMediaService = require('./../services/tour/tourMediaService');

const multerStorage = multer.memoryStorage();

const multerFilter = (req, file, cb) => {
  const mime = file.mimetype ? file.mimetype.toLowerCase() : '';
  const isImageMime = mime.startsWith('image/');
  const hasImageExt = /\.(jpe?g|png|webp|avif)$/i.test(file.originalname);
  if (isImageMime || hasImageExt) {
    cb(null, true);
  } else {
    cb(
      new AppError(
        `Unsupported file type (${file.mimetype}). Please upload only JPEG, PNG, WebP, or AVIF images.`,
        400
      ),
      false
    );
  }
};

const upload = multer({
  storage: multerStorage,
  fileFilter: multerFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

exports.uploadCoverSingle = upload.single('imageCover');
exports.uploadGalleryMultiple = upload.array('images', 10);

exports.aliasTopTours = (req, res, next) => {
  req.query.limit = '5';
  req.query.sort = '-ratingsAverage,price';
  req.query.fields = 'name,price,ratingsAverage,summary,difficulty';
  next();
};

exports.getAllTours = factory.getAll(Tour);
exports.getTour = factory.getOne(Tour, { path: 'reviews' });

exports.getTourBySlug = catchAsync(async (req, res, next) => {
  const tour = await Tour.findOne({ slug: req.params.slug }).populate({
    path: 'reviews',
    select: 'review rating user createdAt',
  });

  if (!tour) {
    return next(new AppError('There is no tour with that name.', 404));
  }

  res.status(200).json({
    status: 'success',
    data: { data: tour },
  });
});

exports.createTour = factory.createOne(Tour);
exports.updateTour = factory.updateOne(Tour);

exports.deleteTour = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid Tour ID format.', 400));
  }

  const tour = await Tour.findById(req.params.id);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  const publicIdsToDelete = [];
  if (tour.imageCoverPublicId) publicIdsToDelete.push(tour.imageCoverPublicId);
  if (Array.isArray(tour.imagePublicIds)) {
    publicIdsToDelete.push(...tour.imagePublicIds.filter(Boolean));
  }

  // Delete MongoDB document first so Cloudinary cleanup never leaves broken references
  await Tour.findByIdAndDelete(req.params.id);

  if (publicIdsToDelete.length > 0) {
    const cleanupResult = await cloudinaryUtil.deleteMultipleImages(publicIdsToDelete);
    if (cleanupResult.failed && cleanupResult.failed.length > 0) {
      console.warn(
        `[Cloudinary Cleanup Warning] ${cleanupResult.failed.length} asset(s) could not be removed after tour deletion:`,
        cleanupResult.failed
      );
    }
  }

  res.status(204).json({ status: 'success', data: null });
});

exports.getTourImageConfig = catchAsync(async (req, res) => {
  res.status(200).json({
    status: 'success',
    data: tourMediaService.getCloudinaryConfigSummary(),
  });
});

exports.uploadTourCoverCloudinary = catchAsync(async (req, res) => {
  const tour = await tourMediaService.uploadTourCover({
    tourId: req.params.id,
    file: req.file,
  });

  res.status(200).json({
    status: 'success',
    message: 'Cover image uploaded and updated successfully',
    data: {
      imageCover: tour.imageCover,
      imageCoverPublicId: tour.imageCoverPublicId,
      tour,
    },
  });
});

exports.deleteTourCover = catchAsync(async (req, res) => {
  const tour = await tourMediaService.resetTourCoverToPlaceholder(req.params.id);

  res.status(200).json({
    status: 'success',
    message: 'Cover image removed and reset to placeholder',
    data: {
      imageCover: tour.imageCover,
      tour,
    },
  });
});

exports.uploadTourGalleryCloudinary = catchAsync(async (req, res) => {
  const { uploaded, tour } = await tourMediaService.uploadTourGallery({
    tourId: req.params.id,
    files: req.files,
  });

  res.status(200).json({
    status: 'success',
    message: `${uploaded.length} gallery image(s) uploaded successfully`,
    data: {
      uploaded,
      images: tour.images,
      imagePublicIds: tour.imagePublicIds,
      tour,
    },
  });
});

exports.deleteTourGalleryImage = catchAsync(async (req, res) => {
  const tour = await tourMediaService.removeTourGalleryImage({
    tourId: req.params.id,
    imageUrl: req.body?.imageUrl,
    publicId: req.body?.publicId,
    imageIndex: req.body?.imageIndex,
  });

  res.status(200).json({
    status: 'success',
    message: 'Gallery image removed successfully',
    data: {
      images: tour.images,
      imagePublicIds: tour.imagePublicIds,
      tour,
    },
  });
});

exports.updateTourImageUrlsManual = catchAsync(async (req, res) => {
  const tour = await tourMediaService.updateTourManualUrls({
    tourId: req.params.id,
    body: req.body,
  });

  res.status(200).json({
    status: 'success',
    message: 'Tour image URLs updated successfully',
    data: {
      imageCover: tour.imageCover,
      imageCoverPublicId: tour.imageCoverPublicId,
      images: tour.images,
      imagePublicIds: tour.imagePublicIds,
      tour,
    },
  });
});

exports.getTourStats = catchAsync(async (req, res) => {
  const stats = await Tour.aggregate([
    { $match: { ratingsAverage: { $gte: 4.5 } } },
    {
      $group: {
        _id: { $toUpper: '$difficulty' },
        numTours: { $sum: 1 },
        numRatings: { $sum: '$ratingsQuantity' },
        avgRating: { $avg: '$ratingsAverage' },
        avgPrice: { $avg: '$price' },
        minPrice: { $min: '$price' },
        maxPrice: { $max: '$price' },
      },
    },
    { $sort: { avgPrice: 1 } },
  ]);

  res.status(200).json({ status: 'success', data: { stats } });
});

exports.getMonthlyPlan = catchAsync(async (req, res) => {
  const year = req.params.year * 1;
  const plan = await Tour.aggregate([
    { $unwind: '$startDates' },
    {
      $match: {
        startDates: {
          $gte: new Date(`${year}-01-01`),
          $lte: new Date(`${year}-12-31`),
        },
      },
    },
    {
      $group: {
        _id: { $month: '$startDates' },
        numTourStarts: { $sum: 1 },
        tours: { $push: '$name' },
      },
    },
    { $addFields: { month: '$_id' } },
    { $project: { _id: 0 } },
    { $sort: { numTourStarts: -1 } },
    { $limit: 12 },
  ]);

  res.status(200).json({ status: 'success', data: { plan } });
});

const parseCoordinates = latlng => {
  if (!latlng || typeof latlng !== 'string') return null;
  const parts = latlng.split(',');
  if (parts.length !== 2) return null;

  const lat = Number(parts[0].trim());
  const lng = Number(parts[1].trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  return { lat, lng };
};

exports.getToursWithin = catchAsync(async (req, res, next) => {
  const { distance, latlng, unit } = req.params;
  const coords = parseCoordinates(latlng);
  const parsedDistance = Number(distance);

  if (!coords) {
    return next(
      new AppError('Please provide valid latitude and longitude in the format lat,lng.', 400)
    );
  }

  if (!Number.isFinite(parsedDistance) || parsedDistance <= 0) {
    return next(new AppError('Please provide a valid positive search distance.', 400));
  }

  const radius = unit === 'mi' ? parsedDistance / 3963.2 : parsedDistance / 6378.1;
  const tours = await Tour.find({
    startLocation: { $geoWithin: { $centerSphere: [[coords.lng, coords.lat], radius] } },
  });

  res.status(200).json({
    status: 'success',
    results: tours.length,
    data: { data: tours },
  });
});

exports.getDistances = catchAsync(async (req, res, next) => {
  const { latlng, unit } = req.params;
  const coords = parseCoordinates(latlng);

  if (!coords) {
    return next(
      new AppError('Please provide valid latitude and longitude in the format lat,lng.', 400)
    );
  }

  const multiplier = unit === 'mi' ? 0.000621371 : 0.001;
  const distances = await Tour.aggregate([
    {
      $geoNear: {
        near: { type: 'Point', coordinates: [coords.lng, coords.lat] },
        distanceField: 'distance',
        distanceMultiplier: multiplier,
      },
    },
    { $project: { distance: 1, name: 1 } },
  ]);

  res.status(200).json({
    status: 'success',
    data: { data: distances },
  });
});
