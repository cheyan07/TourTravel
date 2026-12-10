import { Upload, Trash2, RefreshCw, Link2 } from 'lucide-react';
import {
  getTourImageUrl,
  handleImageError,
  isCloudinaryUrl,
  isPlaceholderUrl,
} from '../../utils/imageHelper';

export default function CoverImageTab({
  tour,
  coverFile,
  coverPreview,
  coverManualUrl,
  setCoverManualUrl,
  uploadingCover,
  coverProgress,
  isDraggingCover,
  coverInputRef,
  onDragOver,
  onDragLeave,
  onDrop,
  onFileSelect,
  onUploadCover,
  onSetManualCover,
  onDeleteCover,
  getDestinationPreset,
}) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-7">
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2 font-bold">
            ACTIVE COVER PREVIEW
          </span>
          <div className="relative h-64 sm:h-72 border border-[#DEDED8] dark:border-[#3A413B] bg-[#1E1E1E] overflow-hidden group">
            <img
              src={coverPreview || getTourImageUrl(tour.imageCover, { width: 1200, height: 800 })}
              alt={tour.name}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-102"
              onError={e => handleImageError(e, 'cover', tour.name)}
            />

            <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
              {isCloudinaryUrl(tour.imageCover) ? (
                <span className="bg-[#63F76B] text-[#121212] font-mono text-[9px] font-bold px-2 py-0.5 uppercase tracking-wider">
                  CLOUDINARY HOSTED
                </span>
              ) : isPlaceholderUrl(tour.imageCover) ? (
                <span className="bg-[#121212]/90 text-[#63F76B] font-mono text-[9px] font-bold px-2 py-0.5 uppercase tracking-wider border border-white/20">
                  DEV PLACEHOLDER
                </span>
              ) : (
                <span className="bg-[#121212]/90 text-white font-mono text-[9px] px-2 py-0.5 uppercase tracking-wider border border-white/20">
                  LOCAL / EXTERNAL
                </span>
              )}

              {coverPreview && (
                <span className="bg-blue-600 text-white font-mono text-[9px] font-bold px-2 py-0.5 uppercase tracking-wider">
                  UNSAVED FILE PREVIEW
                </span>
              )}
            </div>

            {tour.imageCoverPublicId && (
              <div className="absolute bottom-3 left-3 bg-[#121212]/90 backdrop-blur-xs text-[#8C938D] font-mono text-[9px] px-2 py-0.5 border border-white/10 max-w-[90%] truncate">
                ID: {tour.imageCoverPublicId}
              </div>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between text-xs font-mono">
            <span className="text-[#6B6B67] dark:text-[#8C938D] truncate max-w-xs">
              {tour.imageCover || 'No cover image set'}
            </span>
            <button
              type="button"
              onClick={onDeleteCover}
              disabled={uploadingCover}
              className="text-red-600 dark:text-red-400 hover:underline flex items-center gap-1 font-bold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              RESET TO PLACEHOLDER
            </button>
          </div>
        </div>

        <div className="md:col-span-5 space-y-6">
          <div
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            className={`border p-4 transition-colors ${
              isDraggingCover
                ? 'border-[#63F76B] bg-[#63F76B]/5 dark:bg-[#63F76B]/10'
                : 'bg-white dark:bg-[#202421] border-[#DEDED8] dark:border-[#3A413B]'
            }`}
          >
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2 font-bold flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-[#63F76B]" />
              UPLOAD TO CLOUDINARY (OR DROP IMAGE HERE)
            </span>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-3">
              Select or drop a new high-resolution cover (max 5MB, JPEG/PNG/WebP/AVIF).
            </p>

            <input
              type="file"
              ref={coverInputRef}
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={onFileSelect}
              className="hidden"
              id="cover-file-input"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={uploadingCover}
                className="flex-1 py-2 px-3 border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] hover:border-[#121212] dark:hover:border-[#63F76B] font-mono text-xs font-bold uppercase transition-colors text-center text-[#121212] dark:text-[#F3F4F0]"
              >
                {coverFile ? coverFile.name : 'CHOOSE IMAGE...'}
              </button>

              <button
                type="button"
                onClick={onUploadCover}
                disabled={!coverFile || uploadingCover}
                className="py-2 px-4 bg-[#63F76B] text-[#121212] font-mono text-xs font-extrabold uppercase hover:bg-[#52e45a] disabled:opacity-50 transition-colors flex items-center gap-1.5"
              >
                {uploadingCover ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    {coverProgress > 0 ? `${coverProgress}%` : 'UPLOADING...'}
                  </>
                ) : (
                  'UPLOAD'
                )}
              </button>
            </div>

            {uploadingCover && coverProgress > 0 && (
              <div className="w-full bg-[#DEDED8] dark:bg-[#3A413B] h-1.5 mt-3 overflow-hidden">
                <div
                  className="bg-[#63F76B] h-full transition-all duration-300"
                  style={{ width: `${coverProgress}%` }}
                />
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-4">
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2 font-bold flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-[#63F76B]" />
              MANUAL URL ASSIGNMENT
            </span>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-3">
              Assign an external CDN, Unsplash, or custom URL directly.
            </p>

            <div className="space-y-2">
              <input
                type="url"
                placeholder="https://images.unsplash.com/... or https://placehold.co/..."
                value={coverManualUrl}
                onChange={e => setCoverManualUrl(e.target.value)}
                className="w-full px-3 py-2 border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-xs font-mono text-[#121212] dark:text-[#F3F4F0] focus:border-[#63F76B] outline-none"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onSetManualCover()}
                  disabled={!coverManualUrl.trim() || uploadingCover}
                  className="flex-1 py-2 px-3 bg-[#121212] dark:bg-[#171A18] text-white border border-[#2A2A2A] dark:border-[#3A413B] font-mono text-xs font-bold uppercase hover:bg-black disabled:opacity-50 transition-colors"
                >
                  APPLY URL
                </button>

                <button
                  type="button"
                  onClick={() => onSetManualCover(getDestinationPreset('cover'))}
                  disabled={uploadingCover}
                  className="py-2 px-3 border border-[#DEDED8] dark:border-[#3A413B] font-mono text-[10px] uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] hover:border-[#121212] dark:hover:border-[#63F76B]"
                >
                  SET PRESET
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
