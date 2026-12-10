/**
 * TourTravel Image Helper Utility
 * Centralizes image URL resolution, Cloudinary dynamic transformations,
 * placeholder generation, and graceful error fallbacks.
 */

export const FALLBACK_COVER =
  'https://placehold.co/1200x800/171A18/63F76B?text=TourTravel+Expedition';

export const FALLBACK_GALLERY =
  'https://placehold.co/900x600/202421/63F76B?text=TourTravel+Gallery';

export const DEFAULT_USER_AVATAR = '/img/users/default.jpg';

const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

const resolveBackendImgPath = relativePath => {
  if (relativePath === DEFAULT_USER_AVATAR) return DEFAULT_USER_AVATAR;
  return API_BASE_URL ? `${API_BASE_URL}${relativePath}` : relativePath;
};

/**
 * Resolves a user profile avatar source into a valid, optimized display URL.
 * Handles:
 * 1. Full Cloudinary URLs (injects f_auto, q_auto, and optional width/height/crop)
 * 2. External HTTPS URLs, Data URIs, or Blob URIs
 * 3. Legacy relative filenames (e.g. 'user-123.jpg' or 'default.jpg' -> '/img/users/user-123.jpg')
 * 4. Empty/null sources -> '/img/users/default.jpg'
 *
 * @param {string} src - The image path, filename, or remote URL
 * @param {Object} options - Optional sizing and transform options { width, height, crop, fallback }
 * @returns {string} Resolvable image URL
 */
export function getUserImageUrl(src, options = {}) {
  if (!src || typeof src !== 'string' || src.trim() === '') {
    return options.fallback || DEFAULT_USER_AVATAR;
  }

  const clean = src.trim();

  // 1) Remote HTTP/HTTPS, Data URI, or Blob URI
  if (
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('data:') ||
    clean.startsWith('blob:')
  ) {
    if (clean.includes('res.cloudinary.com') && clean.includes('/upload/')) {
      if (!clean.includes('/f_auto') && (options.width || options.height || options.quality)) {
        const transforms = ['f_auto', 'q_auto'];
        if (options.width) transforms.push(`w_${options.width}`);
        if (options.height) transforms.push(`h_${options.height}`);
        if (options.crop) transforms.push(`c_${options.crop}`);
        else if (options.width && options.height) transforms.push('c_fill');

        const transformSegment = transforms.join(',');
        return clean.replace('/upload/', `/upload/${transformSegment}/`);
      }
    }
    return clean;
  }

  // 2) Absolute local path
  if (clean.startsWith('/')) {
    if (clean.startsWith('/img/')) {
      return resolveBackendImgPath(clean);
    }
    return clean;
  }

  // 3) Relative filename (e.g. 'default.jpg' or legacy 'user-123.jpeg')
  if (clean === 'default.jpg') {
    return DEFAULT_USER_AVATAR;
  }
  return resolveBackendImgPath(`/img/users/${clean}`);
}

/**
 * Resolves any tour image source into a valid, optimized display URL.
 * Handles:
 * 1. Full Cloudinary URLs (injects f_auto, q_auto, and optional width/height)
 * 2. External HTTPS URLs (placeholders, CDN, Unsplash)
 * 3. Local relative filenames (e.g. 'tour-1-cover.jpg' -> '/img/tours/tour-1-cover.jpg')
 * 4. Empty/null sources -> branded placeholder
 *
 * @param {string} src - The image path, filename, or remote URL
 * @param {Object} options - Optional sizing and transform options { width, height, crop, fallback }
 * @returns {string} Resolvable image URL
 */
export function getTourImageUrl(src, options = {}) {
  if (!src || typeof src !== 'string' || src.trim() === '') {
    return options.fallback || FALLBACK_COVER;
  }

  const clean = src.trim();

  // 1) Remote HTTP/HTTPS, Data URI, or Blob URI
  if (
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('data:') ||
    clean.startsWith('blob:')
  ) {
    // If it's a Cloudinary URL, apply dynamic transformation params if requested
    if (clean.includes('res.cloudinary.com') && clean.includes('/upload/')) {
      // Don't inject transformations repeatedly
      if (!clean.includes('/f_auto') && (options.width || options.height || options.quality)) {
        const transforms = ['f_auto', 'q_auto'];
        if (options.width) transforms.push(`w_${options.width}`);
        if (options.height) transforms.push(`h_${options.height}`);
        if (options.crop) transforms.push(`c_${options.crop}`);
        else if (options.width && options.height) transforms.push('c_fill');

        const transformSegment = transforms.join(',');
        return clean.replace('/upload/', `/upload/${transformSegment}/`);
      }
    }
    return clean;
  }

  // 2) Absolute local path
  if (clean.startsWith('/')) {
    if (clean.startsWith('/img/')) {
      return resolveBackendImgPath(clean);
    }
    return clean;
  }

  // 3) Relative filename (legacy local tours in backend/public/img/tours/)
  return resolveBackendImgPath(`/img/tours/${clean}`);
}

/**
 * Image error handler callback for <img> onError attribute.
 * Prevents infinite loop while guaranteeing a clean branded placeholder fallback.
 *
 * @param {Event} e - Image error event
 * @param {'cover'|'gallery'|'avatar'|'user'} type - Asset category
 * @param {string} title - Optional title to display in placeholder text
 */
export function handleImageError(e, type = 'cover', title = '') {
  if (type === 'avatar' || type === 'user') {
    if (
      e.target &&
      e.target.src !== DEFAULT_USER_AVATAR &&
      !e.target.src.endsWith(DEFAULT_USER_AVATAR)
    ) {
      e.target.src = DEFAULT_USER_AVATAR;
    }
    return;
  }

  const label = title
    ? encodeURIComponent(title.replace(/[^\w\s-]/g, '').trim())
    : type === 'cover'
      ? 'TourTravel+Expedition'
      : 'Gallery+Preview';

  const fallback =
    type === 'cover'
      ? `https://placehold.co/1200x800/171A18/63F76B?text=${label}`
      : `https://placehold.co/900x600/202421/63F76B?text=${label}`;

  if (e.target && e.target.src !== fallback) {
    e.target.src = fallback;
  }
}

/**
 * Checks if a given image URL is hosted on Cloudinary
 */
export function isCloudinaryUrl(url) {
  return Boolean(typeof url === 'string' && url.includes('res.cloudinary.com'));
}

/**
 * Checks if a given image URL is a placehold.co placeholder
 */
export function isPlaceholderUrl(url) {
  return Boolean(typeof url === 'string' && url.includes('placehold.co'));
}
