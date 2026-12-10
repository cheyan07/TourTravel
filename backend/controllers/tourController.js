const mongoose = require('mongoose'); // Mongoose for ObjectId validation
const multer = require('multer'); // Middleware for handling file uploads (images, files, etc.)
const sharp = require('sharp'); // Library for resizing, compressing, and verifying image content
const Tour = require('./../models/tourModel'); // Mongoose model for Tours (connects controller to MongoDB)
const catchAsync = require('./../utils/catchAsync'); // Utility to catch async errors and forward them to global error handler
const factory = require('./handlerFactory'); // Factory functions for common CRUD operations (getAll, getOne, etc.)
const AppError = require('./../utils/appError'); // Custom error class for operational (expected) errors
const cloudinaryUtil = require('./../utils/cloudinary'); // Centralized Cloudinary image service

// stored as req.file.buffer in memory
const multerStorage = multer.memoryStorage();

// Allowed raster image MIME types
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif'];

// Initial MIME type & extension filter for Multer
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
  limits: { fileSize: 5 * 1024 * 1024 }, // Strict 5MB limit per file
});

/**
 * Deep buffer validator using Sharp to inspect image magic bytes and format.
 * Prevents file extension spoofing and rejects corrupted files.
 */
const validateImageBuffer = async buffer => {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new AppError('Invalid image data provided.', 400);
  }
  try {
    const metadata = await sharp(buffer).metadata();
    const allowedFormats = ['jpeg', 'png', 'webp', 'avif'];
    if (!metadata || !metadata.format || !allowedFormats.includes(metadata.format)) {
      throw new AppError(
        `Invalid or unsupported image format (${metadata?.format || 'unknown'}). Allowed: JPEG, PNG, WebP, AVIF.`,
        400
      );
    }
    return metadata;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('The uploaded file is not a valid or readable raster image.', 400);
  }
};

/**
 * Validates image URLs for manual assignments.
 * Rejects javascript:, data:, and malformed URIs.
 */
const isValidImageUrl = url => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.length < 4) return false;

  // Reject dangerous protocols
  if (/^(javascript:|data:|vbscript:)/i.test(trimmed)) return false;

  // Allow standard HTTP/HTTPS URLs
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) return true;

  // Allow legacy local paths (/img/tours/...)
  if (/^\/img\/tours\/[a-zA-Z0-9_\-.]+\.(jpg|jpeg|png|webp|avif)$/i.test(trimmed)) return true;

  return false;
};

// Dedicated Multer middlewares for Cloudinary endpoints
exports.uploadCoverSingle = upload.single('imageCover');
exports.uploadGalleryMultiple = upload.array('images', 10);

// Middleware to preset query parameters for "top 5 cheap tours"
exports.aliasTopTours = (req, res, next) => {
  req.query.limit = '5'; // return only 5 tours
  req.query.sort = '-ratingsAverage,price'; // best rated, then cheapest
  req.query.fields = 'name,price,ratingsAverage,summary,difficulty'; // limit fields
  next();
};

// CRUD controllers for tours using reusable factory functions
exports.getAllTours = factory.getAll(Tour);
exports.getTour = factory.getOne(Tour, { path: 'reviews' }); // populate tour reviews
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
    data: {
      data: tour,
    },
  });
});
exports.createTour = factory.createOne(Tour);
exports.updateTour = factory.updateOne(Tour);

// Delete tour from MongoDB first, then automatically clean up associated Cloudinary assets
exports.deleteTour = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid Tour ID format.', 400));
  }

  const tour = await Tour.findById(req.params.id);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  // 1) Collect all Cloudinary public IDs associated with this tour
  const publicIdsToDelete = [];
  if (tour.imageCoverPublicId) {
    publicIdsToDelete.push(tour.imageCoverPublicId);
  }
  if (Array.isArray(tour.imagePublicIds)) {
    publicIdsToDelete.push(...tour.imagePublicIds.filter(Boolean));
  }

  // 2) Delete tour document from MongoDB FIRST
  await Tour.findByIdAndDelete(req.params.id);

  // 3) Clean up Cloudinary assets only AFTER successful database deletion
  if (publicIdsToDelete.length > 0) {
    const cleanupResult = await cloudinaryUtil.deleteMultipleImages(publicIdsToDelete);
    if (cleanupResult.failed && cleanupResult.failed.length > 0) {
      console.warn(
        `[Cloudinary Cleanup Warning] ${cleanupResult.failed.length} asset(s) could not be removed after tour deletion:`,
        cleanupResult.failed
      );
    }
  }

  res.status(204).json({
    status: 'success',
    data: null,
  });
});

// =========================================================================
// CLOUDINARY IMAGE MANAGEMENT CONTROLLERS
// =========================================================================

/**
 * Returns Cloudinary integration status and public configuration.
 * Never exposes CLOUDINARY_API_SECRET.
 */
exports.getTourImageConfig = catchAsync(async (req, res, next) => {
  res.status(200).json({
    status: 'success',
    data: {
      cloudinaryConfigured: cloudinaryUtil.isCloudinaryConfigured(),
      cloudName: process.env.CLOUDINARY_CLOUD_NAME || null,
      folder: 'tourtravel/tours',
    },
  });
});

/**
 * Uploads a tour cover image to Cloudinary (buffer -> stream)
 * Sequence:
 * 1. Validate ID & file buffer
 * 2. Upload new image to Cloudinary
 * 3. Save new URL and public ID in MongoDB
 * 4. Only AFTER MongoDB update succeeds, delete previous Cloudinary image
 * If MongoDB save fails, deletes newly uploaded Cloudinary asset and preserves previous state.
 */
exports.uploadTourCoverCloudinary = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid Tour ID format.', 400));
  }

  if (!req.file) {
    return next(new AppError('Please select an image file to upload as cover.', 400));
  }

  // Deep inspection of image buffer to reject spoofed/corrupted files
  await validateImageBuffer(req.file.buffer);

  const tour = await Tour.findById(req.params.id);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  if (!cloudinaryUtil.isCloudinaryConfigured()) {
    return next(
      new AppError(
        'Cloudinary credentials are not configured on the server. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in config.env to enable direct file uploads. Alternatively, use manual URL input for development.',
        503
      )
    );
  }

  const previousPublicId = tour.imageCoverPublicId;
  const tourFolder = cloudinaryUtil.getTourFolder(tour);

  // 1) Upload buffer to Cloudinary in predictable folder hierarchy
  const uploadResult = await cloudinaryUtil.uploadBuffer(req.file.buffer, {
    public_id: `cover-${Date.now()}`,
    folder: tourFolder,
    transformation: [
      { width: 2000, height: 1333, crop: 'fill', quality: 'auto', fetch_format: 'auto' },
    ],
  });

  // 2) Save new URL & public ID in MongoDB with rollback guard
  try {
    tour.imageCover = uploadResult.url;
    tour.imageCoverPublicId = uploadResult.publicId;
    await tour.save({ validateBeforeSave: false });
  } catch (dbErr) {
    // Rollback: delete newly uploaded Cloudinary image to prevent orphaned asset
    await cloudinaryUtil.deleteImage(uploadResult.publicId);
    return next(
      new AppError('Failed to save tour cover image to database. Upload rolled back.', 500)
    );
  }

  // 3) Only AFTER MongoDB save succeeds, clean up previous Cloudinary asset
  if (previousPublicId && previousPublicId !== uploadResult.publicId) {
    const delRes = await cloudinaryUtil.deleteImage(previousPublicId);
    if (delRes && !delRes.success) {
      console.warn(
        `[Cloudinary Cleanup Warning] Could not remove previous cover asset "${previousPublicId}":`,
        delRes.error
      );
    }
  }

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

/**
 * Deletes the cover image from Cloudinary and resets the tour cover to a destination placeholder.
 * Sequence:
 * 1. Find tour.
 * 2. Save placeholder cover URL & clear public ID in MongoDB.
 * 3. After successful database update, delete previous Cloudinary asset.
 */
exports.deleteTourCover = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid Tour ID format.', 400));
  }

  const tour = await Tour.findById(req.params.id);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  const previousPublicId = tour.imageCoverPublicId;

  // 1) Set placeholder cover in MongoDB
  const encodedName = encodeURIComponent(tour.name || 'Tour');
  tour.imageCover = `https://placehold.co/1200x800/171A18/63F76B?text=${encodedName}+Cover`;
  tour.imageCoverPublicId = null;
  await tour.save({ validateBeforeSave: false });

  // 2) Delete previous Cloudinary asset only AFTER database update succeeds
  if (previousPublicId) {
    const delRes = await cloudinaryUtil.deleteImage(previousPublicId);
    if (delRes && !delRes.success) {
      console.warn(
        `[Cloudinary Cleanup Warning] Could not delete cover asset "${previousPublicId}":`,
        delRes.error
      );
    }
  }

  res.status(200).json({
    status: 'success',
    message: 'Cover image removed and reset to placeholder',
    data: {
      imageCover: tour.imageCover,
      tour,
    },
  });
});

/**
 * Uploads multiple gallery images to Cloudinary (buffer -> stream) with atomic rollback.
 * Uses Promise.allSettled: if any upload fails or MongoDB save fails, rolls back all
 * newly uploaded assets in that batch to guarantee no orphaned Cloudinary files.
 */
exports.uploadTourGalleryCloudinary = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid Tour ID format.', 400));
  }

  if (!req.files || req.files.length === 0) {
    return next(new AppError('Please select at least one image file to upload.', 400));
  }

  if (req.files.length > 10) {
    return next(new AppError('Cannot upload more than 10 gallery images per request.', 400));
  }

  const tour = await Tour.findById(req.params.id);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  // Enforce sensible overall gallery limit (maximum 25 images total)
  if ((tour.images?.length || 0) + req.files.length > 25) {
    return next(
      new AppError(
        `Gallery limit reached. Maximum 25 images allowed per tour (currently ${tour.images?.length || 0}).`,
        400
      )
    );
  }

  // Deep validation of all uploaded image buffers
  for (const file of req.files) {
    await validateImageBuffer(file.buffer);
  }

  if (!cloudinaryUtil.isCloudinaryConfigured()) {
    return next(
      new AppError(
        'Cloudinary credentials are not configured on the server. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in config.env to enable direct file uploads. Alternatively, use manual URL input for development.',
        503
      )
    );
  }

  const tourFolder = cloudinaryUtil.getTourFolder(tour);

  // 1) Upload all images concurrently using Promise.allSettled
  const uploadPromises = req.files.map((file, i) =>
    cloudinaryUtil.uploadBuffer(file.buffer, {
      public_id: `gallery-${Date.now()}-${i + 1}`,
      folder: tourFolder,
      transformation: [
        { width: 2000, height: 1333, crop: 'fill', quality: 'auto', fetch_format: 'auto' },
      ],
    })
  );

  const settledResults = await Promise.allSettled(uploadPromises);

  const succeeded = [];
  const failed = [];

  settledResults.forEach((res, index) => {
    if (res.status === 'fulfilled') {
      succeeded.push(res.value);
    } else {
      failed.push({
        fileIndex: index,
        error: res.reason?.message || 'Upload failed',
      });
    }
  });

  // 2) Partial upload failure handling: rollback all successful uploads in this batch
  if (failed.length > 0) {
    if (succeeded.length > 0) {
      await cloudinaryUtil.deleteMultipleImages(succeeded.map(s => s.publicId));
    }
    return next(
      new AppError(
        `Batch upload failed: ${failed.length} image(s) could not be uploaded. Upload was rolled back. First error: ${failed[0].error}`,
        500
      )
    );
  }

  // 3) Save new images to MongoDB with rollback guard
  try {
    tour.images = [...(tour.images || []), ...succeeded.map(r => r.url)];
    tour.imagePublicIds = [...(tour.imagePublicIds || []), ...succeeded.map(r => r.publicId)];
    await tour.save({ validateBeforeSave: false });
  } catch (dbErr) {
    // If database save fails, clean up all newly uploaded Cloudinary assets
    await cloudinaryUtil.deleteMultipleImages(succeeded.map(s => s.publicId));
    return next(
      new AppError('Failed to save gallery images to database. Upload rolled back.', 500)
    );
  }

  res.status(200).json({
    status: 'success',
    message: `${succeeded.length} gallery image(s) uploaded successfully`,
    data: {
      uploaded: succeeded,
      images: tour.images,
      imagePublicIds: tour.imagePublicIds,
      tour,
    },
  });
});

/**
 * Deletes a gallery image from Cloudinary and removes it from the tour.
 * Accepts { imageUrl }, { publicId }, or { imageIndex } in request body.
 * Verifies ownership before removing to ensure no foreign assets are touched.
 */
exports.deleteTourGalleryImage = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid Tour ID format.', 400));
  }

  const tour = await Tour.findById(req.params.id);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  const { imageUrl, publicId, imageIndex } = req.body;
  let targetIndex = -1;

  if (
    typeof imageIndex === 'number' &&
    imageIndex >= 0 &&
    imageIndex < (tour.images || []).length
  ) {
    targetIndex = imageIndex;
  } else if (publicId && Array.isArray(tour.imagePublicIds)) {
    targetIndex = tour.imagePublicIds.indexOf(publicId);
  } else if (imageUrl && Array.isArray(tour.images)) {
    targetIndex = tour.images.indexOf(imageUrl);
  }

  if (targetIndex === -1) {
    return next(
      new AppError(
        'Requested gallery image not found in this tour or invalid identifier provided.',
        404
      )
    );
  }

  // Ownership verification: extract the public ID belonging to this index
  const targetPublicId =
    Array.isArray(tour.imagePublicIds) && tour.imagePublicIds.length > targetIndex
      ? tour.imagePublicIds[targetIndex]
      : null;

  if (publicId && targetPublicId && publicId !== targetPublicId) {
    return next(
      new AppError('Provided public ID does not match the image at the specified index.', 400)
    );
  }

  // 1) Remove from MongoDB arrays at the matching index
  tour.images.splice(targetIndex, 1);
  if (Array.isArray(tour.imagePublicIds) && tour.imagePublicIds.length > targetIndex) {
    tour.imagePublicIds.splice(targetIndex, 1);
  }

  await tour.save({ validateBeforeSave: false });

  // 2) Delete from Cloudinary ONLY after MongoDB update succeeds
  if (targetPublicId) {
    const delRes = await cloudinaryUtil.deleteImage(targetPublicId);
    if (delRes && !delRes.success) {
      console.warn(
        `[Cloudinary Cleanup Warning] Could not remove gallery asset "${targetPublicId}":`,
        delRes.error
      );
    }
  }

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

/**
 * Manually update tour image URLs without uploading binary files.
 * Essential for testing, placeholder assignment, external CDNs, and image replacement.
 * Strictly maintains 1:1 index alignment between images and imagePublicIds.
 */
exports.updateTourImageUrlsManual = catchAsync(async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return next(new AppError('Invalid Tour ID format.', 400));
  }

  const tour = await Tour.findById(req.params.id);
  if (!tour) {
    return next(new AppError('No tour found with that ID', 404));
  }

  const { imageCover, images, addImage, replaceIndex, replaceUrl, removeIndex } = req.body;

  const publicIdsToClean = [];

  // 1) Update Cover Image URL
  if (imageCover !== undefined) {
    const trimmedCover = String(imageCover).trim();
    if (!isValidImageUrl(trimmedCover)) {
      return next(
        new AppError(
          'Invalid cover image URL format. Must be a valid HTTP/HTTPS URL or /img/tours path.',
          400
        )
      );
    }

    if (tour.imageCoverPublicId && !trimmedCover.includes('res.cloudinary.com')) {
      publicIdsToClean.push(tour.imageCoverPublicId);
      tour.imageCoverPublicId = null;
    }
    tour.imageCover = trimmedCover;
  }

  // 2) Replace All Gallery Images
  if (Array.isArray(images)) {
    for (const imgUrl of images) {
      if (!isValidImageUrl(imgUrl)) {
        return next(
          new AppError(
            `Invalid gallery image URL: "${imgUrl}". Must be a valid HTTP/HTTPS URL.`,
            400
          )
        );
      }
    }

    // Collect any superseded Cloudinary public IDs
    if (Array.isArray(tour.imagePublicIds)) {
      tour.imagePublicIds.filter(Boolean).forEach(id => publicIdsToClean.push(id));
    }

    tour.images = images.map(img => String(img).trim());
    tour.imagePublicIds = images.map(() => null);
  }

  // 3) Add Single Image to Gallery
  if (addImage) {
    const trimmed = String(addImage).trim();
    if (!isValidImageUrl(trimmed)) {
      return next(new AppError('Invalid gallery image URL to add.', 400));
    }
    if ((tour.images?.length || 0) >= 25) {
      return next(new AppError('Gallery limit reached (maximum 25 images).', 400));
    }

    tour.images = [...(tour.images || []), trimmed];
    tour.imagePublicIds = [...(tour.imagePublicIds || []), null];
  }

  // 4) Replace Individual Gallery Image at Index
  if (typeof replaceIndex === 'number' && replaceUrl) {
    if (replaceIndex < 0 || replaceIndex >= (tour.images || []).length) {
      return next(new AppError('Invalid gallery index for image replacement.', 400));
    }
    const trimmed = String(replaceUrl).trim();
    if (!isValidImageUrl(trimmed)) {
      return next(new AppError('Invalid replacement gallery image URL.', 400));
    }

    if (tour.imagePublicIds?.[replaceIndex]) {
      publicIdsToClean.push(tour.imagePublicIds[replaceIndex]);
    }
    tour.images[replaceIndex] = trimmed;
    tour.imagePublicIds[replaceIndex] = null;
  }

  // 5) Remove Individual Gallery Image at Index
  if (
    typeof removeIndex === 'number' &&
    removeIndex >= 0 &&
    removeIndex < (tour.images || []).length
  ) {
    if (tour.imagePublicIds?.[removeIndex]) {
      publicIdsToClean.push(tour.imagePublicIds[removeIndex]);
    }
    tour.images.splice(removeIndex, 1);
    if (Array.isArray(tour.imagePublicIds) && tour.imagePublicIds.length > removeIndex) {
      tour.imagePublicIds.splice(removeIndex, 1);
    }
  }

  // 6) Save to MongoDB FIRST
  await tour.save({ validateBeforeSave: false });

  // 7) Clean up any superseded Cloudinary assets ONLY after database save succeeds
  if (publicIdsToClean.length > 0) {
    const cleanupRes = await cloudinaryUtil.deleteMultipleImages(publicIdsToClean);
    if (cleanupRes.failed.length > 0) {
      console.warn(
        `[Cloudinary Cleanup Warning] Failed to clean up ${cleanupRes.failed.length} superseded asset(s):`,
        cleanupRes.failed
      );
    }
  }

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

exports.getTourStats = catchAsync(async (req, res, next) => {
  const stats = await Tour.aggregate([
    // Aggregate tour statistics
    {
      $match: { ratingsAverage: { $gte: 4.5 } }, // Consider only highly rated tours
    },
    {
      $group: {
        // Group tours by difficulty and calculate stats
        _id: { $toUpper: '$difficulty' }, // group key
        numTours: { $sum: 1 },
        numRatings: { $sum: '$ratingsQuantity' },
        avgRating: { $avg: '$ratingsAverage' },
        avgPrice: { $avg: '$price' },
        minPrice: { $min: '$price' },
        maxPrice: { $max: '$price' },
      },
    },
    {
      $sort: { avgPrice: 1 },
    },
    // {
    //   $match: { _id: { $ne: 'EASY' } }
    // }
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      stats,
    },
  });
});

exports.getMonthlyPlan = catchAsync(async (req, res, next) => {
  const year = req.params.year * 1; // 2021              // Extract year from URL

  const plan = await Tour.aggregate([
    {
      $unwind: '$startDates', // Split startDates array into separate documents
    },
    {
      $match: {
        // Filter tours starting within the given year
        startDates: {
          $gte: new Date(`${year}-01-01`),
          $lte: new Date(`${year}-12-31`),
        },
      },
    },
    {
      $group: {
        // Group tours by month of start date
        _id: { $month: '$startDates' },
        numTourStarts: { $sum: 1 },
        tours: { $push: '$name' },
      },
    },
    {
      $addFields: { month: '$_id' }, // Add month field for readability
    },
    {
      $project: {
        // Remove _id from output
        _id: 0,
      },
    },
    {
      $sort: { numTourStarts: -1 }, // Sort months by number of tour starts
    },
    {
      $limit: 12, // Limit to 12 months
    },
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      plan,
    },
  });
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

// /tours-within/:distance/center/:latlng/unit/:unit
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
    data: {
      data: tours,
    },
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
        near: {
          type: 'Point',
          coordinates: [coords.lng, coords.lat],
        },
        distanceField: 'distance',
        distanceMultiplier: multiplier,
      },
    },
    {
      $project: {
        distance: 1,
        name: 1,
      },
    },
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      data: distances,
    },
  });
});
