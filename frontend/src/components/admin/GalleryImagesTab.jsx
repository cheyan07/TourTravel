import { Upload, Trash2, RefreshCw, Link2 } from 'lucide-react';
import { getTourImageUrl, handleImageError, isCloudinaryUrl } from '../../utils/imageHelper';

export default function GalleryImagesTab({
  tour,
  galleryFiles,
  galleryManualUrl,
  setGalleryManualUrl,
  uploadingGallery,
  galleryProgress,
  deletingIndex,
  replacingIndex,
  isDraggingGallery,
  galleryInputRef,
  onDragOver,
  onDragLeave,
  onDrop,
  onFilesSelect,
  onUploadGallery,
  onAddManualUrl,
  onDeleteGalleryImage,
  onReplaceGalleryImage,
  getDestinationPreset,
}) {
  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between mb-3">
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] font-bold">
            CURRENT EXPEDITION GALLERY ({tour.images?.length || 0}/25)
          </span>
          <span className="font-mono text-[11px] text-[#6B6B67] dark:text-[#8C938D]">
            Auto-optimized with <code className="text-[#63F76B]">f_auto,q_auto</code>
          </span>
        </div>

        {!tour.images || tour.images.length === 0 ? (
          <div className="p-8 border border-dashed border-[#DEDED8] dark:border-[#3A413B] text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
            NO GALLERY IMAGES CURRENTLY ATTACHED TO THIS TOUR.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {tour.images.map((img, index) => (
              <div
                key={index}
                className="relative group border border-[#DEDED8] dark:border-[#3A413B] bg-[#1E1E1E] overflow-hidden"
              >
                <div className="h-44 overflow-hidden">
                  <img
                    src={getTourImageUrl(img, { width: 600, height: 400 })}
                    alt={`${tour.name} route ${index + 1}`}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    loading="lazy"
                    onError={e => handleImageError(e, 'gallery', `${tour.name}+${index + 1}`)}
                  />
                </div>

                <div className="absolute top-2 left-2 flex items-center gap-1">
                  <span className="bg-[#121212]/90 backdrop-blur-xs text-[#63F76B] font-mono text-[9px] font-bold px-2 py-0.5 border border-white/10 uppercase">
                    #{index + 1}
                  </span>
                  {isCloudinaryUrl(img) && (
                    <span className="bg-[#63F76B] text-[#121212] font-mono text-[8px] font-bold px-1.5 py-0.5 uppercase">
                      CLOUD
                    </span>
                  )}
                </div>

                <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onReplaceGalleryImage(index, img)}
                    disabled={replacingIndex === index || deletingIndex === index}
                    className="p-1.5 bg-[#121212]/90 hover:bg-black text-[#63F76B] text-xs font-mono border border-white/20 transition-colors flex items-center gap-1 shadow-sm"
                    title="Replace image URL"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${replacingIndex === index ? 'animate-spin' : ''}`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteGalleryImage(img, index)}
                    disabled={deletingIndex === index}
                    className="p-1.5 bg-red-600/90 hover:bg-red-700 text-white text-xs font-mono border border-white/20 transition-colors flex items-center gap-1 shadow-sm"
                    title="Delete image"
                  >
                    {deletingIndex === index ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#DEDED8] dark:border-[#3A413B]">
        <div
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={`border p-4 transition-colors ${
            isDraggingGallery
              ? 'border-[#63F76B] bg-[#63F76B]/5 dark:bg-[#63F76B]/10'
              : 'bg-white dark:bg-[#202421] border-[#DEDED8] dark:border-[#3A413B]'
          }`}
        >
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2 font-bold flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-[#63F76B]" />
            BATCH UPLOAD TO CLOUDINARY (OR DROP FILES HERE)
          </span>
          <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-3">
            Upload multiple route photos at once (max 10 files per batch, 5MB each,
            JPEG/PNG/WebP/AVIF).
          </p>

          <input
            type="file"
            ref={galleryInputRef}
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={onFilesSelect}
            className="hidden"
            id="gallery-file-input"
          />

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={uploadingGallery}
              className="w-full py-2 px-3 border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] hover:border-[#121212] dark:hover:border-[#63F76B] font-mono text-xs font-bold uppercase transition-colors text-center text-[#121212] dark:text-[#F3F4F0]"
            >
              {galleryFiles.length > 0
                ? `${galleryFiles.length} FILE(S) SELECTED`
                : 'SELECT GALLERY IMAGES...'}
            </button>

            <button
              type="button"
              onClick={onUploadGallery}
              disabled={galleryFiles.length === 0 || uploadingGallery}
              className="w-full py-2 px-4 bg-[#63F76B] text-[#121212] font-mono text-xs font-extrabold uppercase hover:bg-[#52e45a] disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
            >
              {uploadingGallery ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  {galleryProgress > 0 ? `UPLOADING (${galleryProgress}%)...` : 'PROCESSING...'}
                </>
              ) : (
                `UPLOAD ${galleryFiles.length > 0 ? `(${galleryFiles.length})` : ''} TO CLOUDINARY`
              )}
            </button>
          </div>

          {uploadingGallery && galleryProgress > 0 && (
            <div className="w-full bg-[#DEDED8] dark:bg-[#3A413B] h-1.5 mt-3 overflow-hidden">
              <div
                className="bg-[#63F76B] h-full transition-all duration-300"
                style={{ width: `${galleryProgress}%` }}
              />
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-4">
          <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2 font-bold flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[#63F76B]" />
            ADD SINGLE IMAGE BY URL
          </span>
          <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-3">
            Append an image URL directly to the gallery array.
          </p>

          <div className="space-y-2">
            <input
              type="url"
              placeholder="https://images.unsplash.com/... or https://placehold.co/..."
              value={galleryManualUrl}
              onChange={e => setGalleryManualUrl(e.target.value)}
              className="w-full px-3 py-2 border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-xs font-mono text-[#121212] dark:text-[#F3F4F0] focus:border-[#63F76B] outline-none"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onAddManualUrl()}
                disabled={!galleryManualUrl.trim() || uploadingGallery}
                className="flex-1 py-2 px-3 bg-[#121212] dark:bg-[#171A18] text-white border border-[#2A2A2A] dark:border-[#3A413B] font-mono text-xs font-bold uppercase hover:bg-black disabled:opacity-50 transition-colors"
              >
                ADD TO GALLERY
              </button>

              <button
                type="button"
                onClick={() =>
                  onAddManualUrl(getDestinationPreset('gallery', (tour.images?.length || 0) + 1))
                }
                disabled={uploadingGallery}
                className="py-2 px-3 border border-[#DEDED8] dark:border-[#3A413B] font-mono text-[10px] uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] hover:border-[#121212] dark:hover:border-[#63F76B]"
              >
                + PRESET
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
