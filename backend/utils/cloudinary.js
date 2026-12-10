const cloudinary = require('cloudinary').v2;

/**
 * Checks whether all required Cloudinary environment variables are present.
 * Prevents server boot crashes if credentials are not yet configured.
 */
const isCloudinaryConfigured = () => {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
};

// Initialize Cloudinary instance lazily / when credentials are present
const initCloudinary = () => {
  if (isCloudinaryConfigured()) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  }
};

initCloudinary();

/**
 * Derives a predictable, sanitized Cloudinary folder path for a given tour.
 * Follows the structure: tourtravel/tours/<tour-slug>
 * @param {Object|string} tourOrSlug - Tour document or slug string
 * @returns {string} Cloudinary folder path
 */
const getTourFolder = tourOrSlug => {
  const base = 'tourtravel/tours';
  if (!tourOrSlug) return base;

  const rawSlug =
    typeof tourOrSlug === 'string' ? tourOrSlug : tourOrSlug.slug || tourOrSlug.id || '';

  // Clean slug: remove leading 'the-', strip unsafe characters
  const cleanSlug = String(rawSlug)
    .replace(/^the-/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-');

  return cleanSlug ? `${base}/${cleanSlug}` : base;
};

/**
 * Uploads an image buffer (from Multer memoryStorage) directly to Cloudinary.
 * @param {Buffer} buffer - File buffer
 * @param {Object} options - Custom Cloudinary upload options
 * @returns {Promise<{url: string, publicId: string, format: string, width: number, height: number, bytes: number}>}
 */
const uploadBuffer = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    initCloudinary();

    if (!isCloudinaryConfigured()) {
      const err = new Error(
        'Cloudinary credentials are not configured. To enable live image uploads, please add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to your config.env file.'
      );
      err.statusCode = 503;
      err.isOperational = true;
      return reject(err);
    }

    const uploadOptions = {
      folder: 'tourtravel/tours',
      resource_type: 'image',
      transformation: [{ quality: 'auto', fetch_format: 'auto' }],
      ...options,
    };

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) {
        const uploadErr = new Error(error.message || 'Cloudinary upload failed');
        uploadErr.statusCode = error.http_code || 500;
        uploadErr.isOperational = true;
        return reject(uploadErr);
      }

      resolve({
        url: result.secure_url,
        publicId: result.public_id,
        format: result.format,
        width: result.width,
        height: result.height,
        bytes: result.bytes,
      });
    });

    stream.end(buffer);
  });
};

/**
 * Deletes an image from Cloudinary by its public ID.
 * Returns detailed status to distinguish success, not found, or failures.
 * Never throws an unhandled error so callers can safely proceed.
 *
 * @param {string} publicId
 * @returns {Promise<{success: boolean, result: string, publicId: string, error?: string}>}
 */
const deleteImage = async publicId => {
  if (!publicId || typeof publicId !== 'string') {
    return { success: true, result: 'skipped_empty', publicId };
  }

  initCloudinary();

  if (!isCloudinaryConfigured()) {
    console.warn(
      `[Cloudinary] Skipping deletion of "${publicId}": Cloudinary credentials not configured.`
    );
    return {
      success: false,
      result: 'unconfigured',
      publicId,
      error: 'Cloudinary credentials not configured',
    };
  }

  try {
    const res = await cloudinary.uploader.destroy(publicId);
    // Cloudinary returns { result: 'ok' } or { result: 'not found' }
    if (res && (res.result === 'ok' || res.result === 'not found')) {
      return {
        success: true,
        result: res.result,
        publicId,
      };
    }

    return {
      success: false,
      result: res?.result || 'unknown',
      publicId,
      error: `Unexpected Cloudinary response: ${JSON.stringify(res)}`,
    };
  } catch (err) {
    console.error(`[Cloudinary] Failed to delete image "${publicId}":`, err.message);
    return {
      success: false,
      result: 'error',
      publicId,
      error: err.message,
      httpCode: err.http_code,
    };
  }
};

/**
 * Deletes multiple images from Cloudinary concurrently using Promise.allSettled.
 * @param {string[]} publicIds
 * @returns {Promise<{successful: string[], failed: Array<{publicId: string, error: string}>}>}
 */
const deleteMultipleImages = async (publicIds = []) => {
  const validIds = (publicIds || []).filter(
    id => id && typeof id === 'string' && id.trim().length > 0
  );

  if (validIds.length === 0) {
    return { successful: [], failed: [] };
  }

  const results = await Promise.allSettled(validIds.map(id => deleteImage(id)));

  const successful = [];
  const failed = [];

  results.forEach((res, i) => {
    const id = validIds[i];
    if (res.status === 'fulfilled' && res.value?.success) {
      successful.push(id);
    } else {
      failed.push({
        publicId: id,
        error: res.status === 'rejected' ? res.reason?.message : res.value?.error,
      });
    }
  });

  if (failed.length > 0) {
    console.warn(`[Cloudinary] ${failed.length} of ${validIds.length} deletions failed:`, failed);
  }

  return { successful, failed };
};

/**
 * Generates an optimized Cloudinary delivery URL with responsive dimensions.
 * Carefully avoids duplicating transformations or corrupting external/placeholder URLs.
 *
 * @param {string} publicIdOrUrl - Cloudinary public ID or existing URL
 * @param {Object} transforms - Transformations (width, height, crop, format)
 * @returns {string}
 */
const getOptimizedUrl = (publicIdOrUrl, transforms = {}) => {
  if (!publicIdOrUrl || typeof publicIdOrUrl !== 'string') return '';

  const clean = publicIdOrUrl.trim();

  // 1) External URL (placeholder, external CDN, Unsplash) that is NOT Cloudinary
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    if (!clean.includes('res.cloudinary.com')) {
      // Do not corrupt non-Cloudinary URLs
      return clean;
    }

    // It is a Cloudinary URL: check if it already has transformations
    if (clean.includes('/upload/')) {
      // If already transformed with auto params, do not duplicate
      if (clean.includes('/f_auto') || clean.includes('/q_auto')) {
        return clean;
      }

      const transformParts = ['f_auto', 'q_auto'];
      if (transforms.width) transformParts.push(`w_${transforms.width}`);
      if (transforms.height) transformParts.push(`h_${transforms.height}`);
      if (transforms.crop) transformParts.push(`c_${transforms.crop}`);
      else if (transforms.width && transforms.height) transformParts.push('c_fill');

      const transformStr = transformParts.join(',');
      return clean.replace('/upload/', `/upload/${transformStr}/`);
    }

    return clean;
  }

  // 2) It is a Cloudinary Public ID (e.g. "tourtravel/tours/ladakh/cover-123")
  if (isCloudinaryConfigured()) {
    initCloudinary();
    return cloudinary.url(clean, {
      secure: true,
      quality: 'auto',
      fetch_format: 'auto',
      ...transforms,
    });
  }

  return clean;
};

module.exports = {
  cloudinary,
  isCloudinaryConfigured,
  getTourFolder,
  uploadBuffer,
  deleteImage,
  deleteMultipleImages,
  getOptimizedUrl,
};
