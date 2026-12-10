import { useState, useEffect, useRef } from 'react';
import {
  X,
  Upload,
  Trash2,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Layers,
  Sparkles,
  Link2,
} from 'lucide-react';
import { tourImageService } from '../../services/api';
import {
  getTourImageUrl,
  handleImageError,
  isCloudinaryUrl,
  isPlaceholderUrl,
} from '../../utils/imageHelper';

export default function TourImageManager({ tour, isOpen, onClose, onTourUpdated }) {
  const [activeTab, setActiveTab] = useState('cover'); // 'cover' | 'gallery'
  const [config, setConfig] = useState({
    cloudinaryConfigured: false,
    cloudName: null,
    folder: 'tourtravel/tours',
  });

  // Cover image states
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(null);
  const [coverManualUrl, setCoverManualUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverProgress, setCoverProgress] = useState(0);

  // Gallery states
  const [galleryFiles, setGalleryFiles] = useState([]);
  const [galleryPreviews, setGalleryPreviews] = useState([]);
  const [galleryManualUrl, setGalleryManualUrl] = useState('');
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [galleryProgress, setGalleryProgress] = useState(0);
  const [deletingIndex, setDeletingIndex] = useState(null);
  const [replacingIndex, setReplacingIndex] = useState(null);

  // Drag and drop visual feedback states
  const [isDraggingCover, setIsDraggingCover] = useState(false);
  const [isDraggingGallery, setIsDraggingGallery] = useState(false);

  // Feedback states
  const [statusMessage, setStatusMessage] = useState(null); // { type: 'success' | 'error' | 'info', text: string }

  const coverInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const tourId = tour?._id || tour?.id;

  // Drag and drop handlers
  const handleCoverDragOver = e => {
    e.preventDefault();
    setIsDraggingCover(true);
  };

  const handleCoverDragLeave = () => {
    setIsDraggingCover(false);
  };

  const handleCoverDrop = e => {
    e.preventDefault();
    setIsDraggingCover(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    const isImage =
      (file.type && file.type.startsWith('image/')) ||
      /\.(jpe?g|png|webp|avif)$/i.test(file.name || '');
    if (!isImage) {
      showStatus('error', 'Please drop a valid image file (JPEG, PNG, WebP, AVIF).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'File size exceeds 5MB limit.');
      return;
    }

    setCoverFile(file);
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverPreview(URL.createObjectURL(file));
  };

  const handleGalleryDragOver = e => {
    e.preventDefault();
    setIsDraggingGallery(true);
  };

  const handleGalleryDragLeave = () => {
    setIsDraggingGallery(false);
  };

  const handleGalleryDrop = e => {
    e.preventDefault();
    setIsDraggingGallery(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length === 0) return;

    const validFiles = [];
    const newPreviews = [];

    for (const f of files) {
      const isImg =
        (f.type && f.type.startsWith('image/')) || /\.(jpe?g|png|webp|avif)$/i.test(f.name || '');
      if (isImg && f.size <= 5 * 1024 * 1024) {
        validFiles.push(f);
        newPreviews.push(URL.createObjectURL(f));
      }
    }

    if (validFiles.length > 0) {
      setGalleryFiles(prev => [...prev, ...validFiles].slice(0, 10));
      setGalleryPreviews(prev => [...prev, ...newPreviews].slice(0, 10));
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

  // Fetch Cloudinary backend configuration status when modal opens
  useEffect(() => {
    if (!isOpen || !tourId) return;

    let isMounted = true;
    setStatusMessage(null);

    tourImageService
      .getConfig(tourId)
      .then(res => {
        if (isMounted && res?.data) {
          setConfig(res.data);
        }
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

  // Clean up blob URLs when component unmounts or files change
  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
      galleryPreviews.forEach(p => URL.revokeObjectURL(p));
    };
  }, [coverPreview, galleryPreviews]);

  // Handle ESC key to close modal
  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !tour) return null;

  const showStatus = (type, text) => {
    setStatusMessage({ type, text });
    if (type === 'success') {
      setTimeout(() => setStatusMessage(null), 5000);
    }
  };

  // -------------------------------------------------------------------------
  // COVER IMAGE HANDLERS
  // -------------------------------------------------------------------------
  const handleCoverFileSelect = e => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImage =
      (file.type && file.type.startsWith('image/')) ||
      /\.(jpe?g|png|webp|avif)$/i.test(file.name || '');
    if (!isImage) {
      showStatus('error', 'Please select a valid image file (JPEG, PNG, WebP).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'File size exceeds 5MB limit.');
      return;
    }

    setCoverFile(file);
    if (coverPreview) URL.revokeObjectURL(coverPreview);
    setCoverPreview(URL.createObjectURL(file));
    setStatusMessage(null);
  };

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
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setCoverProgress(percent);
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
      const res = await tourImageService.updateManualUrls(tourId, {
        imageCover: targetUrl,
      });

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

  // -------------------------------------------------------------------------
  // GALLERY IMAGE HANDLERS
  // -------------------------------------------------------------------------
  const handleGalleryFilesSelect = e => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const validFiles = [];
    const newPreviews = [];

    for (const f of files) {
      const isImg =
        (f.type && f.type.startsWith('image/')) || /\.(jpe?g|png|webp|avif)$/i.test(f.name || '');
      if (!isImg) {
        showStatus('error', `Skipped "${f.name}": Not an image.`);
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        showStatus('error', `Skipped "${f.name}": Exceeds 5MB limit.`);
        continue;
      }
      validFiles.push(f);
      newPreviews.push(URL.createObjectURL(f));
    }

    setGalleryFiles(validFiles);
    galleryPreviews.forEach(p => URL.revokeObjectURL(p));
    setGalleryPreviews(newPreviews);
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
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setGalleryProgress(percent);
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
      const res = await tourImageService.updateManualUrls(tourId, {
        addImage: targetUrl,
      });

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

  // Quick preset placeholder generator
  const getDestinationPreset = (type, index = 1) => {
    const name = encodeURIComponent(tour.name || 'Tour');
    if (type === 'cover') {
      return `https://placehold.co/1200x800/171A18/63F76B?text=${name}+Cover`;
    }
    return `https://placehold.co/900x600/202421/63F76B?text=${name}+Route+${index}`;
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
        {/* Modal Header */}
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

        {/* Integration Status Bar */}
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

        {/* Status Message Notification */}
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

        {/* Tab Navigation */}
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

        {/* Tab Body */}
        <div className="p-6 max-h-[65vh] overflow-y-auto">
          {/* TAB 1: COVER IMAGE */}
          {activeTab === 'cover' && (
            <div className="space-y-6">
              {/* Current Cover Display */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-7">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2 font-bold">
                    ACTIVE COVER PREVIEW
                  </span>
                  <div className="relative h-64 sm:h-72 border border-[#DEDED8] dark:border-[#3A413B] bg-[#1E1E1E] overflow-hidden group">
                    <img
                      src={
                        coverPreview ||
                        getTourImageUrl(tour.imageCover, {
                          width: 1200,
                          height: 800,
                        })
                      }
                      alt={tour.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-102"
                      onError={e => handleImageError(e, 'cover', tour.name)}
                    />

                    {/* Source Badge */}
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
                      onClick={handleDeleteCover}
                      disabled={uploadingCover}
                      className="text-red-600 dark:text-red-400 hover:underline flex items-center gap-1 font-bold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      RESET TO PLACEHOLDER
                    </button>
                  </div>
                </div>

                {/* Cover Upload & URL Assignment Controls */}
                <div className="md:col-span-5 space-y-6">
                  {/* File Upload to Cloudinary */}
                  <div
                    onDragOver={handleCoverDragOver}
                    onDragLeave={handleCoverDragLeave}
                    onDrop={handleCoverDrop}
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
                      onChange={handleCoverFileSelect}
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
                        onClick={handleUploadCover}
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

                  {/* Manual URL Assignment (Direct URL / Dev Placeholder) */}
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
                          onClick={() => handleSetManualCover()}
                          disabled={!coverManualUrl.trim() || uploadingCover}
                          className="flex-1 py-2 px-3 bg-[#121212] dark:bg-[#171A18] text-white border border-[#2A2A2A] dark:border-[#3A413B] font-mono text-xs font-bold uppercase hover:bg-black disabled:opacity-50 transition-colors"
                        >
                          APPLY URL
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetManualCover(getDestinationPreset('cover'))}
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
          )}

          {/* TAB 2: GALLERY IMAGES */}
          {activeTab === 'gallery' && (
            <div className="space-y-6">
              {/* Gallery Grid */}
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
                            onError={e =>
                              handleImageError(e, 'gallery', `${tour.name}+${index + 1}`)
                            }
                          />
                        </div>

                        {/* Top index badge */}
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

                        {/* Action buttons: Replace & Delete */}
                        <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReplaceGalleryImage(index, img)}
                            disabled={replacingIndex === index || deletingIndex === index}
                            className="p-1.5 bg-[#121212]/90 hover:bg-black text-[#63F76B] text-xs font-mono border border-white/20 transition-colors flex items-center gap-1 shadow-sm"
                            title="Replace image URL"
                          >
                            {replacingIndex === index ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteGalleryImage(img, index)}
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

              {/* Upload & Add Gallery Controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#DEDED8] dark:border-[#3A413B]">
                {/* Multi-file Upload */}
                <div
                  onDragOver={handleGalleryDragOver}
                  onDragLeave={handleGalleryDragLeave}
                  onDrop={handleGalleryDrop}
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
                    onChange={handleGalleryFilesSelect}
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
                      onClick={handleUploadGallery}
                      disabled={galleryFiles.length === 0 || uploadingGallery}
                      className="w-full py-2 px-4 bg-[#63F76B] text-[#121212] font-mono text-xs font-extrabold uppercase hover:bg-[#52e45a] disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
                    >
                      {uploadingGallery ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          {galleryProgress > 0
                            ? `UPLOADING (${galleryProgress}%)...`
                            : 'PROCESSING...'}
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

                {/* Add Manual Gallery URL */}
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
                        onClick={() => handleAddManualGalleryUrl()}
                        disabled={!galleryManualUrl.trim() || uploadingGallery}
                        className="flex-1 py-2 px-3 bg-[#121212] dark:bg-[#171A18] text-white border border-[#2A2A2A] dark:border-[#3A413B] font-mono text-xs font-bold uppercase hover:bg-black disabled:opacity-50 transition-colors"
                      >
                        ADD TO GALLERY
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleAddManualGalleryUrl(
                            getDestinationPreset('gallery', (tour.images?.length || 0) + 1)
                          )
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
          )}
        </div>

        {/* Modal Footer */}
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
