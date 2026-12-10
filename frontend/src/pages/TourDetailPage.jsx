import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Star,
  CreditCard,
  AlertCircle,
  ChevronLeft,
  Share2,
  Image as ImageIcon,
  Users,
  Plus,
  Minus,
} from 'lucide-react';
import { tourService } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { showToast } from '../components/ui/Toast';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import TourMap from '../components/maps/TourMap';
import ReviewCard from '../components/reviews/ReviewCard';
import ReviewForm from '../components/reviews/ReviewForm';
import TourImageManager from '../components/admin/TourImageManager';
import GroupBookingModal from '../components/booking/GroupBookingModal';
import { getTourImageUrl, getUserImageUrl, handleImageError } from '../utils/imageHelper';

export default function TourDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();

  const [tour, setTour] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isImageManagerOpen, setIsImageManagerOpen] = useState(false);
  const [selectedTravelerCount, setSelectedTravelerCount] = useState(1);
  const [isGroupBookingOpen, setIsGroupBookingOpen] = useState(false);

  const handleTourUpdated = updatedFields => {
    setTour(prev => ({
      ...prev,
      ...updatedFields,
    }));
  };

  const fetchTour = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await tourService.getBySlug(slug);
        const tourData = res.data?.data || res.data;
        if (!tourData) {
          throw new Error('Tour not found');
        }
        setTour(tourData);
        document.title = `${tourData.name} Tour — TourTravel`;
      } catch (err) {
        if (!silent) {
          setError(err.message || 'Failed to load expedition details.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [slug]
  );

  const refreshTourData = useCallback(() => fetchTour({ silent: true }), [fetchTour]);

  useEffect(() => {
    fetchTour();
  }, [fetchTour]);

  // Always ensure the tour page opens from the very top
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [slug]);

  // When tour details finish loading and render, guarantee scroll is pinned to top
  const loadedTourId = tour?._id;
  useEffect(() => {
    if (!loading && loadedTourId) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;

      const raf = requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [loading, loadedTourId]);

  // Check for cancellation redirect from Stripe
  useEffect(() => {
    if (searchParams.get('canceled') === 'true') {
      showToast(
        'info',
        'Checkout was cancelled. Your card was not charged and no booking was made.'
      );
      searchParams.delete('canceled');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleBookTour = async () => {
    if (!user) {
      navigate(`/login?redirect=/tour/${slug}`);
      return;
    }

    if (user.isVerified !== true) {
      showToast('error', 'Please verify your email address before making a booking.');
      return;
    }

    setIsGroupBookingOpen(true);
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator
        .share({
          title: `${tour.name} Tour`,
          text: tour.summary,
          url: window.location.href,
        })
        .catch(() => {});
    } else {
      navigator.clipboard.writeText(window.location.href);
      showToast('success', 'Tour link copied to clipboard!');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#171A18] flex flex-col items-center justify-center py-20 font-mono text-xs transition-colors">
        <LoadingSpinner size="md" className="text-[#121212] dark:text-[#63F76B] mb-3" />
        <p className="text-[#6B6B67] dark:text-[#8C938D]">LOADING EXPEDITION TELEMETRY...</p>
      </div>
    );
  }

  if (error || !tour) {
    return (
      <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#171A18] flex items-center justify-center px-6 py-20 transition-colors">
        <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-10 max-w-md w-full text-center">
          <AlertCircle className="w-8 h-8 text-[#121212] dark:text-[#63F76B] mx-auto mb-3" />
          <h2 className="font-mono text-base font-bold uppercase text-[#121212] dark:text-[#F3F4F0] mb-2">
            EXPEDITION NOT FOUND
          </h2>
          <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-6 font-sans">
            {error || 'The requested trail could not be retrieved from the repository.'}
          </p>
          <Link
            to="/tours"
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-semibold w-full transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            BACK TO ALL TOURS
          </Link>
        </div>
      </div>
    );
  }

  const nextDate = tour.startDates?.[0]
    ? new Date(tour.startDates[0]).toLocaleDateString('en-us', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Flexible Departures';

  const paragraphs = tour.description ? tour.description.split('\n') : [tour.summary];

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid pb-24 transition-colors duration-200">
      {/* =========================================================================
          HERO BANNER
         ========================================================================= */}
      <div className="relative h-[440px] md:h-[520px] bg-[#121212] border-b border-[#DEDED8] dark:border-[#3A413B]">
        <img
          src={getTourImageUrl(tour.imageCover, { width: 1920, height: 1080 })}
          alt={tour.name}
          className="w-full h-full object-cover brightness-60"
          onError={e => handleImageError(e, 'cover', tour.name)}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#121212] via-[#121212]/40 to-transparent" />

        {/* Top Controls */}
        <div className="absolute top-6 left-6 right-6 max-w-7xl mx-auto flex items-center justify-between">
          <Link
            to="/tours"
            className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#121212]/90 backdrop-blur-xs text-white font-mono text-xs uppercase tracking-wider border border-white/20 hover:bg-[#121212]"
          >
            <ChevronLeft className="w-3.5 h-3.5 text-[#63F76B]" />
            ALL EXPEDITIONS
          </Link>
          <div className="flex items-center gap-2">
            {(user?.role === 'admin' || user?.role === 'lead-guide') && (
              <button
                type="button"
                onClick={() => setIsImageManagerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#63F76B] text-[#121212] font-mono text-xs uppercase tracking-wider font-extrabold hover:bg-[#52e45a] transition-colors border border-[#63F76B]"
                title="Manage tour images on Cloudinary"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                MANAGE MEDIA
              </button>
            )}
            <button
              onClick={handleShare}
              className="p-2 bg-[#121212]/90 backdrop-blur-xs text-white border border-white/20 hover:bg-[#121212]"
              title="Share tour"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Hero Title & Telemetry */}
        <div className="absolute bottom-8 left-6 right-6 max-w-7xl mx-auto">
          <div className="max-w-4xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-[#63F76B] text-[#121212] font-mono text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5">
                {tour.difficulty}
              </span>
              <span className="bg-[#121212]/90 text-white font-mono text-[11px] uppercase tracking-wider px-2.5 py-0.5 border border-white/20">
                {tour.duration} DAYS DURATION
              </span>
              <span className="bg-[#121212]/90 text-white font-mono text-[11px] uppercase tracking-wider px-2.5 py-0.5 border border-white/20">
                {tour.startLocation?.description}
              </span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold text-white tracking-tight leading-tight">
              {tour.name}
            </h1>

            <p className="text-sm sm:text-base text-[#D0D0C8] font-sans max-w-2xl leading-relaxed">
              {tour.summary}
            </p>
          </div>
        </div>
      </div>

      {/* Main Body */}
      <div className="max-w-7xl mx-auto px-6 -mt-6 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Column (8 cols) */}
          <div className="lg:col-span-8 space-y-8">
            {/* Technical Fact Matrix */}
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-6 shadow-xs transition-colors">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-4">
                EXPEDITION PARAMETERS
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 font-mono text-xs">
                <div className="border-r border-[#ECECE6] dark:border-[#2D332E] pr-4">
                  <span className="text-[10px] text-[#9E9E98] dark:text-[#8C938D] uppercase tracking-wider block">
                    NEXT DEPARTURE
                  </span>
                  <span className="font-bold text-[#121212] dark:text-[#F3F4F0] block mt-1">
                    {nextDate}
                  </span>
                </div>
                <div className="border-r border-[#ECECE6] dark:border-[#2D332E] pr-4">
                  <span className="text-[10px] text-[#9E9E98] dark:text-[#8C938D] uppercase tracking-wider block">
                    DIFFICULTY
                  </span>
                  <span className="font-bold text-[#121212] dark:text-[#F3F4F0] uppercase block mt-1">
                    {tour.difficulty}
                  </span>
                </div>
                <div className="border-r border-[#ECECE6] dark:border-[#2D332E] pr-4">
                  <span className="text-[10px] text-[#9E9E98] dark:text-[#8C938D] uppercase tracking-wider block">
                    GROUP CAPACITY
                  </span>
                  <span className="font-bold text-[#121212] dark:text-[#F3F4F0] block mt-1">
                    MAX {tour.maxGroupSize}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#9E9E98] dark:text-[#8C938D] uppercase tracking-wider block">
                    RATING
                  </span>
                  <span className="font-bold text-[#121212] dark:text-[#F3F4F0] flex items-center gap-1 mt-1">
                    <Star className="w-3 h-3 text-[#121212] fill-[#121212] dark:text-[#63F76B] dark:fill-[#63F76B]" />
                    {tour.ratingsAverage} / 5 ({tour.ratingsQuantity})
                  </span>
                </div>
              </div>
            </div>

            {/* About the Tour */}
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-8 shadow-xs transition-colors">
              <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2">
                01. TRAIL ITINERARY OVERVIEW
              </span>
              <h2 className="text-2xl font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight mb-6">
                About the {tour.name}
              </h2>
              <div className="space-y-4 text-sm text-[#3A3A38] dark:text-[#B3B8B2] leading-relaxed font-sans">
                {paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>
            </div>

            {/* Gallery Images */}
            {((tour.images && tour.images.length > 0) ||
              user?.role === 'admin' ||
              user?.role === 'lead-guide') && (
              <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-8 shadow-xs transition-colors">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D]">
                    02. ROUTE PHOTOGRAPHY
                  </span>
                  {(user?.role === 'admin' || user?.role === 'lead-guide') && (
                    <button
                      type="button"
                      onClick={() => setIsImageManagerOpen(true)}
                      className="font-mono text-xs text-[#63F76B] hover:underline flex items-center gap-1 font-bold"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      MANAGE GALLERY
                    </button>
                  )}
                </div>
                <h2 className="text-xl font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight mb-6">
                  Expedition Gallery
                </h2>

                {!tour.images || tour.images.length === 0 ? (
                  <div className="p-8 border border-dashed border-[#DEDED8] dark:border-[#3A413B] text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
                    NO ROUTE PHOTOGRAPHS YET.{' '}
                    {(user?.role === 'admin' || user?.role === 'lead-guide') && (
                      <button
                        onClick={() => setIsImageManagerOpen(true)}
                        className="text-[#63F76B] font-bold hover:underline ml-1"
                      >
                        UPLOAD VIA CLOUDINARY
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {tour.images.map((img, i) => (
                      <div
                        key={i}
                        className="h-48 overflow-hidden border border-[#DEDED8] dark:border-[#3A413B] bg-[#1E1E1E]"
                      >
                        <img
                          src={getTourImageUrl(img, { width: 800, height: 600 })}
                          alt={`${tour.name} preview ${i + 1}`}
                          className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                          onError={e => handleImageError(e, 'gallery', `${tour.name}+${i + 1}`)}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Mapbox Route Visualization */}
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-8 shadow-xs transition-colors">
              <div className="flex items-center justify-between pb-4 border-b border-[#DEDED8] dark:border-[#3A413B] mb-6 font-mono">
                <div>
                  <span className="text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block">
                    03. GEOSPATIAL MAPPING
                  </span>
                  <h2 className="text-xl font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight mt-1">
                    Route Waypoints
                  </h2>
                </div>
                <span className="text-[11px] bg-[#121212] dark:bg-[#63F76B] text-[#63F76B] dark:text-[#17251A] px-2.5 py-1 font-bold">
                  MAPBOX GL JS
                </span>
              </div>
              <TourMap locations={tour.locations} startLocation={tour.startLocation} />
            </div>

            {/* Reviews Section */}
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-8 shadow-xs transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#DEDED8] dark:border-[#3A413B] mb-6 gap-2">
                <div>
                  <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block">
                    04. VERIFIED TRAVELER FEEDBACK
                  </span>
                  <h2 className="text-xl font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight mt-1">
                    Expedition Reviews
                  </h2>
                </div>
                <div className="font-mono text-xs flex items-center gap-2">
                  <Star className="w-3.5 h-3.5 text-[#121212] fill-[#121212] dark:text-[#63F76B] dark:fill-[#63F76B]" />
                  <span className="font-bold text-sm text-[#121212] dark:text-[#F3F4F0]">
                    {tour.ratingsAverage || 5}
                  </span>
                  <span className="text-[#6B6B67] dark:text-[#8C938D]">
                    ({tour.ratingsQuantity || 0} reviews)
                  </span>
                </div>
              </div>

              {/* Review Form */}
              {user ? (
                user.role === 'admin' ? (
                  <div className="bg-[#FAFAF8] dark:bg-[#171A18] border border-amber-300 dark:border-amber-800/70 p-4 mb-8 font-mono text-xs flex items-center justify-between gap-2">
                    <span className="text-amber-800 dark:text-amber-300 font-bold uppercase tracking-wider">
                      Administrator Moderation Mode
                    </span>
                    <span className="text-[#6B6B67] dark:text-[#8C938D] text-[11px]">
                      Admins can moderate or remove reviews below.
                    </span>
                  </div>
                ) : (
                  <div className="mb-8">
                    <ReviewForm tourId={tour._id || tour.id} onReviewAdded={refreshTourData} />
                  </div>
                )
              ) : (
                <div className="bg-[#FAFAF8] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B] p-4 text-center mb-8 font-mono text-xs">
                  <span className="text-[#6B6B67] dark:text-[#8C938D]">
                    Traveled on this route?{' '}
                  </span>
                  <Link
                    to={`/login?redirect=/tour/${slug}`}
                    className="font-bold text-[#121212] dark:text-[#63F76B] underline ml-1"
                  >
                    SIGN IN TO POST YOUR REVIEW
                  </Link>
                </div>
              )}

              {/* Reviews List */}
              {tour.reviews && tour.reviews.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {tour.reviews.map(rev => (
                    <ReviewCard
                      key={rev._id || rev.id}
                      review={rev}
                      currentUser={user}
                      onReviewChanged={refreshTourData}
                    />
                  ))}
                </div>
              ) : (
                <div className="border border-[#DEDED8] dark:border-[#3A413B] p-8 text-center font-mono text-xs text-[#6B6B67] dark:text-[#8C938D]">
                  NO REVIEWS FILED YET FOR THIS ROUTE.
                </div>
              )}
            </div>
          </div>

          {/* Sticky Sidebar (4 cols) */}
          <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
            {/* Booking Card */}
            <div className="bg-white dark:bg-[#202421] border border-[#121212] dark:border-[#3A413B] p-6 shadow-md transition-colors">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-1">
                DEPARTURE RESERVATION
              </span>

              <div className="flex items-baseline justify-between mb-5 pb-4 border-b border-[#DEDED8] dark:border-[#3A413B]">
                <div>
                  <span className="text-3xl font-black text-[#121212] dark:text-[#F3F4F0]">
                    ₹{(tour.priceDiscount || tour.price)?.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs font-mono text-[#6B6B67] dark:text-[#8C938D] ml-1">
                    / TRAVELER
                  </span>
                </div>
                {tour.priceDiscount && (
                  <span className="bg-[#63F76B] text-[#121212] font-mono text-[10px] font-bold px-2 py-0.5">
                    DISCOUNT APPLIED
                  </span>
                )}
              </div>

              {/* Group Size Limit Telemetry */}
              <div className="mb-4 flex items-center justify-between bg-[#F2F2EE] dark:bg-[#1B201D] p-2.5 border border-[#DEDED8] dark:border-[#3A413B] font-mono text-xs">
                <span className="text-[#6B6B67] dark:text-[#8C938D] uppercase text-[10px] font-bold">
                  MAX PER BOOKING:
                </span>
                <span className="font-bold text-[#121212] dark:text-[#63F76B]">
                  {tour.maxGroupSize || 12} TRAVELERS
                </span>
              </div>

              {/* Number of Travelers Selector */}
              <div className="mb-5 p-3.5 bg-[#FAFAF8] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B]">
                <div className="flex items-center justify-between mb-2 font-mono">
                  <span className="text-xs font-bold text-[#121212] dark:text-[#F3F4F0] uppercase flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#63F76B]" />
                    NUMBER OF TRAVELERS
                  </span>
                  <span className="text-[10px] text-[#6B6B67] dark:text-[#8C938D]">
                    1 to {tour.maxGroupSize || 12}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1 font-mono">
                    <button
                      type="button"
                      onClick={() => setSelectedTravelerCount(c => Math.max(1, c - 1))}
                      disabled={selectedTravelerCount <= 1}
                      className="w-8 h-8 flex items-center justify-center bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] disabled:opacity-40 cursor-pointer hover:bg-[#F2F2EE] dark:hover:bg-[#272C28]"
                      aria-label="Decrease travelers"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <div className="w-10 h-8 flex items-center justify-center bg-white dark:bg-[#202421] border border-[#121212] dark:border-[#63F76B] font-bold text-sm text-[#121212] dark:text-[#F3F4F0]">
                      {selectedTravelerCount}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedTravelerCount(c => Math.min(tour.maxGroupSize || 12, c + 1))
                      }
                      disabled={selectedTravelerCount >= (tour.maxGroupSize || 12)}
                      className="w-8 h-8 flex items-center justify-center bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] disabled:opacity-40 cursor-pointer hover:bg-[#F2F2EE] dark:hover:bg-[#272C28]"
                      aria-label="Increase travelers"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Live Estimated Total */}
                  <div className="text-right font-mono">
                    <span className="block text-[9px] uppercase text-[#8C938D] tracking-wider">
                      ESTIMATED TOTAL
                    </span>
                    <span className="text-base font-extrabold text-[#121212] dark:text-[#63F76B]">
                      ₹
                      {(
                        (tour.priceDiscount || tour.price || 0) * selectedTravelerCount
                      ).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Inclusions */}
              <div className="space-y-2.5 font-mono text-xs text-[#4A4A46] dark:text-[#B3B8B2] mb-6">
                <div className="flex items-center gap-2">
                  <span className="text-[#63F76B] font-bold">✓</span>
                  <span>Certified Lead Wilderness Guide</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[#63F76B] font-bold">✓</span>
                  <span>National Park Entry & Permits</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[#63F76B] font-bold">✓</span>
                  <span>Expedition Logistics & Safety Kit</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[#63F76B] font-bold">✓</span>
                  <span>Stripe 256-Bit Encrypted Payment</span>
                </div>
              </div>

              {/* Action */}
              {user ? (
                <button
                  type="button"
                  onClick={handleBookTour}
                  className="w-full py-3.5 px-4 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <CreditCard className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                  <span>
                    BOOK FOR {selectedTravelerCount}{' '}
                    {selectedTravelerCount === 1 ? 'TRAVELER' : 'TRAVELERS'} (₹
                    {(
                      (tour.priceDiscount || tour.price || 0) * selectedTravelerCount
                    ).toLocaleString('en-IN')}
                    )
                  </span>
                </button>
              ) : (
                <Link
                  to={`/login?redirect=/tour/${slug}`}
                  className="w-full py-3.5 px-4 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors text-center"
                >
                  <span>SIGN IN TO RESERVE (₹{tour.price?.toLocaleString('en-IN')})</span>
                </Link>
              )}

              <p className="font-mono text-[10px] text-center text-[#8E8E8A] mt-3">
                INSTANT CONFIRMATION · NO BOOKING FEES
              </p>
            </div>

            {/* Guides Panel */}
            {tour.guides && tour.guides.length > 0 && (
              <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-6 shadow-xs font-mono transition-colors">
                <span className="text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-3 font-bold">
                  CERTIFIED EXPEDITION GUIDES
                </span>
                <div className="space-y-4">
                  {tour.guides.map(guide => (
                    <div key={guide._id || guide.id} className="flex items-center gap-3">
                      <img
                        src={getUserImageUrl(guide.photo, { width: 140, height: 140 })}
                        alt={guide.name}
                        className="w-10 h-10 object-cover border border-[#DEDED8] dark:border-[#3A413B]"
                        onError={e => handleImageError(e, 'avatar')}
                      />
                      <div>
                        <p className="text-xs font-bold text-[#121212] dark:text-[#F3F4F0]">
                          {guide.name}
                        </p>
                        <span className="text-[10px] text-[#121212] dark:text-[#17251A] bg-[#63F76B] px-1.5 py-0.2 uppercase font-bold inline-block mt-0.5">
                          {guide.role === 'lead-guide' ? 'LEAD GUIDE' : 'MOUNTAIN GUIDE'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Group Booking Modal */}
      <GroupBookingModal
        isOpen={isGroupBookingOpen}
        onClose={() => setIsGroupBookingOpen(false)}
        tour={tour}
        user={user}
        initialCount={selectedTravelerCount}
      />

      {/* Admin Cloudinary Media Manager Modal */}
      {(user?.role === 'admin' || user?.role === 'lead-guide') && (
        <TourImageManager
          tour={tour}
          isOpen={isImageManagerOpen}
          onClose={() => setIsImageManagerOpen(false)}
          onTourUpdated={handleTourUpdated}
        />
      )}
    </div>
  );
}
