const mongoose = require('mongoose');
const sharp = require('sharp');
const Tour = require('../../models/tourModel');
const AppError = require('../../utils/appError');
const cloudinaryUtil = require('../../utils/cloudinary');

const ALLOWED_IMAGE_FORMATS = ['jpeg', 'png', 'webp', 'avif'];

async function validateImageBuffer(buffer) {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new AppError('Invalid image data provided.', 400);
  }
  try {
    const metadata = await sharp(buffer).metadata();
    if (!metadata || !metadata.format || !ALLOWED_IMAGE_FORMATS.includes(metadata.format)) {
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
}

function isValidImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.length < 4) return false;
  if (/^(javascript:|data:|vbscript:)/i.test(trimmed)) return false;
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) return true;
  if (/^\/img\/tours\/[a-zA-Z0-9_\-.]+\.(jpg|jpeg|png|webp|avif)$/i.test(trimmed)) return true;
  return false;
}

function getCloudinaryConfigSummary() {
  return {
    cloudinaryConfigured: cloudinaryUtil.isCloudinaryConfigured(),
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || null,
    folder: 'tourtravel/tours',
  };
}

async function uploadTourCover({ tourId, file }) {
  if (!mongoose.isValidObjectId(tourId)) {
    throw new AppError('Invalid Tour ID format.', 400);
  }
  if (!file) {
    throw new AppError('Please select an image file to upload as cover.', 400);
  }

  await validateImageBuffer(file.buffer);

  const tour = await Tour.findById(tourId);
  if (!tour) {
    throw new AppError('No tour found with that ID', 404);
  }

  if (!cloudinaryUtil.isCloudinaryConfigured()) {
    throw new AppError(
      'Cloudinary credentials are not configured on the server. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in config.env to enable direct file uploads. Alternatively, use manual URL input for development.',
      503
    );
  }

  const previousPublicId = tour.imageCoverPublicId;
  const tourFolder = cloudinaryUtil.getTourFolder(tour);

  const uploadResult = await cloudinaryUtil.uploadBuffer(file.buffer, {
    public_id: `cover-${Date.now()}`,
    folder: tourFolder,
    transformation: [
      { width: 2000, height: 1333, crop: 'fill', quality: 'auto', fetch_format: 'auto' },
    ],
  });

  try {
    tour.imageCover = uploadResult.url;
    tour.imageCoverPublicId = uploadResult.publicId;
    await tour.save({ validateBeforeSave: false });
  } catch (dbErr) {
    await cloudinaryUtil.deleteImage(uploadResult.publicId);
    throw new AppError('Failed to save tour cover image to database. Upload rolled back.', 500);
  }

  if (previousPublicId && previousPublicId !== uploadResult.publicId) {
    const delRes = await cloudinaryUtil.deleteImage(previousPublicId);
    if (delRes && !delRes.success) {
      console.warn(
        `[Cloudinary Cleanup Warning] Could not remove previous cover asset "${previousPublicId}":`,
        delRes.error
      );
    }
  }

  return tour;
}

async function resetTourCoverToPlaceholder(tourId) {
  if (!mongoose.isValidObjectId(tourId)) {
    throw new AppError('Invalid Tour ID format.', 400);
  }

  const tour = await Tour.findById(tourId);
  if (!tour) {
    throw new AppError('No tour found with that ID', 404);
  }

  const previousPublicId = tour.imageCoverPublicId;
  const encodedName = encodeURIComponent(tour.name || 'Tour');
  tour.imageCover = `https://placehold.co/1200x800/171A18/63F76B?text=${encodedName}+Cover`;
  tour.imageCoverPublicId = null;
  await tour.save({ validateBeforeSave: false });

  if (previousPublicId) {
    const delRes = await cloudinaryUtil.deleteImage(previousPublicId);
    if (delRes && !delRes.success) {
      console.warn(
        `[Cloudinary Cleanup Warning] Could not delete cover asset "${previousPublicId}":`,
        delRes.error
      );
    }
  }

  return tour;
}

async function uploadTourGallery({ tourId, files }) {
  if (!mongoose.isValidObjectId(tourId)) {
    throw new AppError('Invalid Tour ID format.', 400);
  }
  if (!files || files.length === 0) {
    throw new AppError('Please select at least one image file to upload.', 400);
  }
  if (files.length > 10) {
    throw new AppError('Cannot upload more than 10 gallery images per request.', 400);
  }

  const tour = await Tour.findById(tourId);
  if (!tour) {
    throw new AppError('No tour found with that ID', 404);
  }

  if ((tour.images?.length || 0) + files.length > 25) {
    throw new AppError(
      `Gallery limit reached. Maximum 25 images allowed per tour (currently ${tour.images?.length || 0}).`,
      400
    );
  }

  for (const file of files) {
    await validateImageBuffer(file.buffer);
  }

  if (!cloudinaryUtil.isCloudinaryConfigured()) {
    throw new AppError(
      'Cloudinary credentials are not configured on the server. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in config.env to enable direct file uploads. Alternatively, use manual URL input for development.',
      503
    );
  }

  const tourFolder = cloudinaryUtil.getTourFolder(tour);
  const settledResults = await Promise.allSettled(
    files.map((file, i) =>
      cloudinaryUtil.uploadBuffer(file.buffer, {
        public_id: `gallery-${Date.now()}-${i + 1}`,
        folder: tourFolder,
        transformation: [
          { width: 2000, height: 1333, crop: 'fill', quality: 'auto', fetch_format: 'auto' },
        ],
      })
    )
  );

  const succeeded = [];
  const failed = [];
  settledResults.forEach((res, index) => {
    if (res.status === 'fulfilled') {
      succeeded.push(res.value);
    } else {
      failed.push({ fileIndex: index, error: res.reason?.message || 'Upload failed' });
    }
  });

  if (failed.length > 0) {
    if (succeeded.length > 0) {
      await cloudinaryUtil.deleteMultipleImages(succeeded.map(s => s.publicId));
    }
    throw new AppError(
      `Batch upload failed: ${failed.length} image(s) could not be uploaded. Upload was rolled back. First error: ${failed[0].error}`,
      500
    );
  }

  try {
    tour.images = [...(tour.images || []), ...succeeded.map(r => r.url)];
    tour.imagePublicIds = [...(tour.imagePublicIds || []), ...succeeded.map(r => r.publicId)];
    await tour.save({ validateBeforeSave: false });
  } catch (dbErr) {
    await cloudinaryUtil.deleteMultipleImages(succeeded.map(s => s.publicId));
    throw new AppError('Failed to save gallery images to database. Upload rolled back.', 500);
  }

  return { uploaded: succeeded, tour };
}

async function removeTourGalleryImage({ tourId, imageUrl, publicId, imageIndex }) {
  if (!mongoose.isValidObjectId(tourId)) {
    throw new AppError('Invalid Tour ID format.', 400);
  }

  const tour = await Tour.findById(tourId);
  if (!tour) {
    throw new AppError('No tour found with that ID', 404);
  }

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
    throw new AppError(
      'Requested gallery image not found in this tour or invalid identifier provided.',
      404
    );
  }

  const targetPublicId =
    Array.isArray(tour.imagePublicIds) && tour.imagePublicIds.length > targetIndex
      ? tour.imagePublicIds[targetIndex]
      : null;

  if (publicId && targetPublicId && publicId !== targetPublicId) {
    throw new AppError('Provided public ID does not match the image at the specified index.', 400);
  }

  tour.images.splice(targetIndex, 1);
  if (Array.isArray(tour.imagePublicIds) && tour.imagePublicIds.length > targetIndex) {
    tour.imagePublicIds.splice(targetIndex, 1);
  }
  await tour.save({ validateBeforeSave: false });

  if (targetPublicId) {
    const delRes = await cloudinaryUtil.deleteImage(targetPublicId);
    if (delRes && !delRes.success) {
      console.warn(
        `[Cloudinary Cleanup Warning] Could not remove gallery asset "${targetPublicId}":`,
        delRes.error
      );
    }
  }

  return tour;
}

async function updateTourManualUrls({ tourId, body }) {
  if (!mongoose.isValidObjectId(tourId)) {
    throw new AppError('Invalid Tour ID format.', 400);
  }

  const tour = await Tour.findById(tourId);
  if (!tour) {
    throw new AppError('No tour found with that ID', 404);
  }

  const { imageCover, images, addImage, replaceIndex, replaceUrl, removeIndex } = body || {};
  const publicIdsToClean = [];

  if (imageCover !== undefined) {
    const trimmedCover = String(imageCover).trim();
    if (!isValidImageUrl(trimmedCover)) {
      throw new AppError(
        'Invalid cover image URL format. Must be a valid HTTP/HTTPS URL or /img/tours path.',
        400
      );
    }
    if (tour.imageCoverPublicId && !trimmedCover.includes('res.cloudinary.com')) {
      publicIdsToClean.push(tour.imageCoverPublicId);
      tour.imageCoverPublicId = null;
    }
    tour.imageCover = trimmedCover;
  }

  if (Array.isArray(images)) {
    for (const imgUrl of images) {
      if (!isValidImageUrl(imgUrl)) {
        throw new AppError(
          `Invalid gallery image URL: "${imgUrl}". Must be a valid HTTP/HTTPS URL.`,
          400
        );
      }
    }
    if (Array.isArray(tour.imagePublicIds)) {
      tour.imagePublicIds.filter(Boolean).forEach(id => publicIdsToClean.push(id));
    }
    tour.images = images.map(img => String(img).trim());
    tour.imagePublicIds = images.map(() => null);
  }

  if (addImage) {
    const trimmed = String(addImage).trim();
    if (!isValidImageUrl(trimmed)) {
      throw new AppError('Invalid gallery image URL to add.', 400);
    }
    if ((tour.images?.length || 0) >= 25) {
      throw new AppError('Gallery limit reached (maximum 25 images).', 400);
    }
    tour.images = [...(tour.images || []), trimmed];
    tour.imagePublicIds = [...(tour.imagePublicIds || []), null];
  }

  if (typeof replaceIndex === 'number' && replaceUrl) {
    if (replaceIndex < 0 || replaceIndex >= (tour.images || []).length) {
      throw new AppError('Invalid gallery index for image replacement.', 400);
    }
    const trimmed = String(replaceUrl).trim();
    if (!isValidImageUrl(trimmed)) {
      throw new AppError('Invalid replacement gallery image URL.', 400);
    }
    if (tour.imagePublicIds?.[replaceIndex]) {
      publicIdsToClean.push(tour.imagePublicIds[replaceIndex]);
    }
    tour.images[replaceIndex] = trimmed;
    tour.imagePublicIds[replaceIndex] = null;
  }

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

  await tour.save({ validateBeforeSave: false });

  if (publicIdsToClean.length > 0) {
    const cleanupRes = await cloudinaryUtil.deleteMultipleImages(publicIdsToClean);
    if (cleanupRes.failed.length > 0) {
      console.warn(
        `[Cloudinary Cleanup Warning] Failed to clean up ${cleanupRes.failed.length} superseded asset(s):`,
        cleanupRes.failed
      );
    }
  }

  return tour;
}

module.exports = {
  validateImageBuffer,
  isValidImageUrl,
  getCloudinaryConfigSummary,
  uploadTourCover,
  resetTourCoverToPlaceholder,
  uploadTourGallery,
  removeTourGalleryImage,
  updateTourManualUrls,
};
