import { useState, useEffect, useRef } from 'react';
import { X, Image as ImageIcon, CheckCircle2, AlertTriangle, Layers, Sparkles } from 'lucide-react';
import { tourImageService } from '../../services/api';
import {
  validateSingleImageFile,
  isValidImageFile,
  MAX_IMAGE_FILE_SIZE_BYTES,
} from '../../utils/fileValidation';
import CoverImageTab from './CoverImageTab';
import GalleryImagesTab from './GalleryImagesTab';

export default function TourImageManager({ tour, isOpen, onClose, onTourUpdated }) {
  const [activeTab, setActiveTab] = useState('cover');
  const [config, setConfig] = useState({
    cloudinaryConfigured: false,
    cloudName: null,
    folder: 'tourtravel/tours',
  });

  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(null);
  const [coverManualUrl, setCoverManualUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverProgress, setCoverProgress] = useState(0);

  const [galleryFiles, setGalleryFiles] = useState([]);
  const [galleryPreviews, setGalleryPreviews] = useState([]);
  const [galleryManualUrl, setGalleryManualUrl] = useState('');
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [galleryProgress, setGalleryProgress] = useState(0);
  const [deletingIndex, setDeletingIndex] = useState(null);
  const [replacingIndex, setReplacingIndex] = useState(null);

  const [isDraggingCover, setIsDraggingCover] = useState(false);
  const [isDraggingGallery, setIsDraggingGallery] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const coverInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const tourId = tour?._id || tour?.id;

  const showStatus = (type, text) => {
    setStatusMessage({ type, text });
    if (type === 'success') {
      setTimeout(() => setStatusMessage(null), 5000);
    }
  };

  const acceptSingleCoverFile = file => {
    const check = validateSingleImageFile(file);
    if (!check.valid) {
      showStatus('error', check.error);
      return;
    }
    setCoverFile(file);
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverPreview(URL.createObjectURL(file));
    setStatusMessage(null);
  };

  const acceptGalleryFiles = (files, { append = false } = {}) => {
    const validFiles = [];
    const newPreviews = [];

    for (const f of files) {
      if (!isValidImageFile(f)) {
        if (!append) showStatus('error', `Skipped "${f.name}": Not an image.`);
        continue;
      }
      if (f.size > MAX_IMAGE_FILE_SIZE_BYTES) {
        if (!append) showStatus('error', `Skipped "${f.name}": Exceeds 5MB limit.`);
        continue;
      }
      validFiles.push(f);
      newPreviews.push(URL.createObjectURL(f));
    }

    if (append) {
      if (validFiles.length > 0) {
        setGalleryFiles(prev => [...prev, ...validFiles].slice(0, 10));
        setGalleryPreviews(prev => [...prev, ...newPreviews].slice(0, 10));
      }
    } else {
      setGalleryFiles(validFiles);
      galleryPreviews.forEach(p => URL.revokeObjectURL(p));
      setGalleryPreviews(newPreviews);
    }
  };

  useEffect(() => {
    if (!isOpen || !tourId) return;
    let isMounted = true;
    setStatusMessage(null);

    tourImageService
      .getConfig(tourId)
      .then(res => {
        if (isMounted && res?.data) setConfig(res.data);
      })
      .catch(() => {
        if (isMounted) {
          setConfig({
            cloudinaryConfigured: false,
            cloudName: null,
            folder: 'tourtravel/tours',
          });
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, tourId]);

  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
      galleryPreviews.forEach(p => URL.revokeObjectURL(p));
    };
  }, [coverPreview, galleryPreviews]);

  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !tour) return null;

  const handleUploadCover = async () => {
    if (!coverFile) return;
    if (!config.cloudinaryConfigured) {
      showStatus(
        'info',
        'Cloudinary credentials are not configured in config.env yet. To set an image in development, use the manual URL field below (placeholder URLs supported).'
      );
      return;
    }

    setUploadingCover(true);
    setCoverProgress(0);
    setStatusMessage(null);

    try {
      const res = await tourImageService.uploadCover(tourId, coverFile, progressEvent => {
        if (progressEvent.total) {
          setCoverProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total));
        }
      });

      const updated = res.data?.tour || {
        imageCover: res.data?.imageCover,
        imageCoverPublicId: res.data?.imageCoverPublicId,
      };
      if (onTourUpdated) onTourUpdated(updated);
      setCoverFile(null);
      if (coverPreview) URL.revokeObjectURL(coverPreview);
      setCoverPreview(null);
      if (coverInputRef.current) coverInputRef.current.value = '';
      showStatus('success', 'Cover image uploaded and optimized via Cloudinary.');
    } catch (err) {
      showStatus('error', err.message || 'Failed to upload cover image to Cloudinary.');
    } finally {
      setUploadingCover(false);
      setCoverProgress(0);
    }
  };

  const handleSetManualCover = async urlToSet => {
    const targetUrl = (urlToSet || coverManualUrl).trim();
    if (!targetUrl) {
      showStatus('error', 'Please provide a valid image URL.');
      return;
    }

    setUploadingCover(true);
    setStatusMessage(null);
    try {
      const res = await tourImageService.updateManualUrls(tourId, { imageCover: targetUrl });
      if (onTourUpdated) onTourUpdated(res.data?.tour || { imageCover: targetUrl });
      setCoverManualUrl('');
      showStatus('success', 'Cover image URL updated successfully.');
    } catch (err) {
      showStatus('error', err.message || 'Failed to update cover image URL.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleDeleteCover = async () => {
    if (!window.confirm('Reset this tour cover to default placeholder?')) return;
    setUploadingCover(true);
    setStatusMessage(null);
    try {
      const res = await tourImageService.deleteCover(tourId);
      if (onTourUpdated) onTourUpdated(res.data?.tour || { imageCover: res.data?.imageCover });
      showStatus('success', 'Cover image removed and reset to placeholder.');
    } catch (err) {
      showStatus('error', err.message || 'Failed to remove cover image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleUploadGallery = async () => {
    if (galleryFiles.length === 0) return;
    if (!config.cloudinaryConfigured) {
      showStatus(
        'info',
        'Cloudinary credentials are not configured in config.env yet. To add gallery images in development, use the manual URL field below.'
      );
      return;
    }

    setUploadingGallery(true);
    setGalleryProgress(0);
    setStatusMessage(null);

    try {
      const res = await tourImageService.uploadGallery(tourId, galleryFiles, progressEvent => {
        if (progressEvent.total) {
          setGalleryProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total));
        }
      });
      const updated = res.data?.tour || {
        images: res.data?.images,
        imagePublicIds: res.data?.imagePublicIds,
      };
      if (onTourUpdated) onTourUpdated(updated);
      setGalleryFiles([]);
      galleryPreviews.forEach(p => URL.revokeObjectURL(p));
      setGalleryPreviews([]);
      if (galleryInputRef.current) galleryInputRef.current.value = '';
      showStatus(
        'success',
        `${res.data?.uploaded?.length || galleryFiles.length} gallery image(s) uploaded to Cloudinary.`
      );
    } catch (err) {
      showStatus('error', err.message || 'Failed to upload gallery images to Cloudinary.');
    } finally {
      setUploadingGallery(false);
      setGalleryProgress(0);
    }
  };

  const handleAddManualGalleryUrl = async urlToSet => {
    const targetUrl = (urlToSet || galleryManualUrl).trim();
    if (!targetUrl) {
      showStatus('error', 'Please provide a valid image URL.');
      return;
    }

    setUploadingGallery(true);
    setStatusMessage(null);
    try {
      const res = await tourImageService.updateManualUrls(tourId, { addImage: targetUrl });
      if (onTourUpdated) onTourUpdated(res.data?.tour);
      setGalleryManualUrl('');
      showStatus('success', 'Image URL added to gallery successfully.');
    } catch (err) {
      showStatus('error', err.message || 'Failed to add image URL.');
    } finally {
      setUploadingGallery(false);
    }
  };

  const handleDeleteGalleryImage = async (imgUrl, index) => {
    if (!window.confirm(`Delete gallery image #${index + 1}?`)) return;
    setDeletingIndex(index);
    setStatusMessage(null);
    try {
      const res = await tourImageService.deleteGalleryImage(tourId, {
        imageUrl: imgUrl,
        imageIndex: index,
      });
      if (onTourUpdated) onTourUpdated(res.data?.tour || { images: res.data?.images });
      showStatus('success', 'Gallery image deleted.');
    } catch (err) {
      showStatus('error', err.message || 'Failed to delete gallery image.');
    } finally {
      setDeletingIndex(null);
    }
  };

  const handleReplaceGalleryImage = async (index, currentUrl) => {
    const input = window.prompt(
      `Enter new image URL to replace gallery photo #${index + 1}:`,
      currentUrl || ''
    );
    if (!input || !input.trim() || input.trim() === currentUrl) return;

    setReplacingIndex(index);
    setStatusMessage(null);
    try {
      const res = await tourImageService.updateManualUrls(tourId, {
        replaceIndex: index,
        replaceUrl: input.trim(),
      });
      if (onTourUpdated) onTourUpdated(res.data?.tour);
      showStatus('success', `Gallery image #${index + 1} replaced successfully.`);
    } catch (err) {
      showStatus('error', err.message || 'Failed to replace gallery image.');
    } finally {
      setReplacingIndex(null);
    }
  };

  const getDestinationPreset = (type, index = 1) => {
    const name = encodeURIComponent(tour.name || 'Tour');
    return type === 'cover'
      ? `https://placehold.co/1200x800/171A18/63F76B?text=${name}+Cover`
      : `https://placehold.co/900x600/202421/63F76B?text=${name}+Route+${index}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-image-manager-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-[#FAFAF8] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B] shadow-2xl my-8 transition-colors">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421]">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#63F76B] font-bold">
                MEDIA ASSET MANAGEMENT
              </span>
              <span className="text-[#9E9E98] dark:text-[#8C938D] text-xs">/</span>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D]">
                CLOUDINARY PIPELINE
              </span>
            </div>
            <h2
              id="tour-image-manager-title"
              className="text-lg md:text-xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight mt-0.5"
            >
              {tour.name}
            </h2>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] hover:bg-[#F2F2EE] dark:hover:bg-[#272C28] transition-colors"
            aria-label="Close image manager"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-2.5 bg-[#F2F2EE] dark:bg-[#1B201D] border-b border-[#DEDED8] dark:border-[#3A413B] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                config.cloudinaryConfigured
                  ? 'bg-[#63F76B] shadow-[0_0_8px_#63F76B]'
                  : 'bg-amber-400 shadow-[0_0_8px_#F59E0B]'
              }`}
            />
            <span className="text-[#121212] dark:text-[#F3F4F0] font-bold">
              {config.cloudinaryConfigured
                ? `CLOUDINARY CONNECTED (${config.cloudName || 'Active'})`
                : 'DEVELOPMENT PLACEHOLDER MODE'}
            </span>
            <span className="text-[#6B6B67] dark:text-[#8C938D] hidden sm:inline">
              · Folder: <code className="text-[#63F76B]">{config.folder}</code>
            </span>
          </div>

          {!config.cloudinaryConfigured && (
            <span className="text-[11px] text-amber-700 dark:text-amber-400">
              Add Cloudinary keys to config.env to activate live uploads
            </span>
          )}
        </div>

        {statusMessage && (
          <div
            className={`px-6 py-3 border-b font-mono text-xs flex items-center justify-between ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : statusMessage.type === 'error'
                  ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-300'
                  : 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusMessage.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              )}
              {statusMessage.type === 'error' && (
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              )}
              {statusMessage.type === 'info' && (
                <Sparkles className="w-4 h-4 flex-shrink-0 text-blue-500" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              onClick={() => setStatusMessage(null)}
              className="text-xs opacity-70 hover:opacity-100 ml-3"
            >
              DISMISS
            </button>
          </div>
        )}

        <div className="flex border-b border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421]">
          <button
            onClick={() => setActiveTab('cover')}
            className={`flex-1 py-3 px-4 font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border-b-2 transition-colors ${
              activeTab === 'cover'
                ? 'border-[#63F76B] text-[#121212] dark:text-[#F3F4F0] bg-[#F2F2EE]/50 dark:bg-[#272C28]/50'
                : 'border-transparent text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0]'
            }`}
          >
            <ImageIcon className="w-4 h-4 text-[#63F76B]" />
            <span>01. COVER IMAGE</span>
          </button>
          <button
            onClick={() => setActiveTab('gallery')}
            className={`flex-1 py-3 px-4 font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border-b-2 transition-colors ${
              activeTab === 'gallery'
                ? 'border-[#63F76B] text-[#121212] dark:text-[#F3F4F0] bg-[#F2F2EE]/50 dark:bg-[#272C28]/50'
                : 'border-transparent text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0]'
            }`}
          >
            <Layers className="w-4 h-4 text-[#63F76B]" />
            <span>02. GALLERY IMAGES ({tour.images?.length || 0})</span>
          </button>
        </div>

        <div className="p-6 max-h-[65vh] overflow-y-auto">
          {activeTab === 'cover' && (
            <CoverImageTab
              tour={tour}
              coverFile={coverFile}
              coverPreview={coverPreview}
              coverManualUrl={coverManualUrl}
              setCoverManualUrl={setCoverManualUrl}
              uploadingCover={uploadingCover}
              coverProgress={coverProgress}
              isDraggingCover={isDraggingCover}
              coverInputRef={coverInputRef}
              onDragOver={e => {
                e.preventDefault();
                setIsDraggingCover(true);
              }}
              onDragLeave={() => setIsDraggingCover(false)}
              onDrop={e => {
                e.preventDefault();
                setIsDraggingCover(false);
                if (e.dataTransfer.files?.[0]) acceptSingleCoverFile(e.dataTransfer.files[0]);
              }}
              onFileSelect={e => {
                if (e.target.files?.[0]) acceptSingleCoverFile(e.target.files[0]);
              }}
              onUploadCover={handleUploadCover}
              onSetManualCover={handleSetManualCover}
              onDeleteCover={handleDeleteCover}
              getDestinationPreset={getDestinationPreset}
            />
          )}

          {activeTab === 'gallery' && (
            <GalleryImagesTab
              tour={tour}
              galleryFiles={galleryFiles}
              galleryManualUrl={galleryManualUrl}
              setGalleryManualUrl={setGalleryManualUrl}
              uploadingGallery={uploadingGallery}
              galleryProgress={galleryProgress}
              deletingIndex={deletingIndex}
              replacingIndex={replacingIndex}
              isDraggingGallery={isDraggingGallery}
              galleryInputRef={galleryInputRef}
              onDragOver={e => {
                e.preventDefault();
                setIsDraggingGallery(true);
              }}
              onDragLeave={() => setIsDraggingGallery(false)}
              onDrop={e => {
                e.preventDefault();
                setIsDraggingGallery(false);
                const files = Array.from(e.dataTransfer.files || []);
                if (files.length > 0) acceptGalleryFiles(files, { append: true });
              }}
              onFilesSelect={e => {
                const files = Array.from(e.target.files || []);
                if (files.length > 0) acceptGalleryFiles(files, { append: false });
              }}
              onUploadGallery={handleUploadGallery}
              onAddManualUrl={handleAddManualGalleryUrl}
              onDeleteGalleryImage={handleDeleteGalleryImage}
              onReplaceGalleryImage={handleReplaceGalleryImage}
              getDestinationPreset={getDestinationPreset}
            />
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421] flex items-center justify-between">
          <div className="text-[11px] font-mono text-[#6B6B67] dark:text-[#8C938D]">
            Changes persist directly to MongoDB & Cloudinary
          </div>
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-5 bg-[#121212] dark:bg-[#FAFAF8] text-white dark:text-[#121212] font-mono text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-opacity"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
}
