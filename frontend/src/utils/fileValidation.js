const ALLOWED_IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|avif)$/i;
const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
];

export const MAX_IMAGE_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export function isValidImageFile(file) {
  if (!file) return false;
  const mime = (file.type || '').toLowerCase();
  return (
    ALLOWED_IMAGE_MIME_TYPES.includes(mime) ||
    (mime.startsWith('image/') && ALLOWED_IMAGE_EXT_REGEX.test(file.name || '')) ||
    ALLOWED_IMAGE_EXT_REGEX.test(file.name || '')
  );
}

export function validateSingleImageFile(file) {
  if (!file) return { valid: false, error: 'No file selected.' };
  if (!isValidImageFile(file)) {
    return {
      valid: false,
      error: 'Please select a valid image file (JPEG, PNG, WebP, or AVIF).',
    };
  }
  if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
    return { valid: false, error: 'File size exceeds 5MB limit.' };
  }
  return { valid: true, error: null };
}
