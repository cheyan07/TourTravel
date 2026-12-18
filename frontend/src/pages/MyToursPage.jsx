import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  AlertCircle,
  Briefcase,
  ArrowRight,
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { bookingService } from '../services/api';
import { formatRateLimitErrorMessage } from '../utils/rateLimitHelper';
import { showToast } from '../components/ui/Toast';
import TourCard from '../components/tours/TourCard';
import TourCardSkeleton from '../components/tours/TourCardSkeleton';
import BookingManifestModal from '../components/booking/BookingManifestModal';

export default function MyToursPage() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id');
  const alert = searchParams.get('alert');

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reconcilingId, setReconcilingId] = useState(null);
  const [refundingId, setRefundingId] = useState(null);
  const [selectedManifestId, setSelectedManifestId] = useState(null);
  const [sessionVerification, setSessionVerification] = useState({
    status: null, // 'processing' | 'confirmed' | 'failed' | 'timeout'
    message: '',
    loading: false,
  });

  const selectedBookingForManifest = selectedManifestId
    ? bookings.find(b => (b._id || b.id) === selectedManifestId) || null
    : null;

  // Ref guard blocks rapid duplicate refund clicks before React re-renders
  const refundLockRef = useRef(new Set());
  const pollingRef = useRef(false);

  const fetchBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await bookingService.getMyBookings();
      const bookedData = res.data?.data || res.data || [];
      setBookings(Array.isArray(bookedData) ? bookedData : []);
    } catch (err) {
      setError(err.message || 'Failed to retrieve your booked tours.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Immediate server-side verification and fallback polling when session_id is returned from Stripe
  useEffect(() => {
    if (!sessionId || !sessionId.startsWith('cs_')) {
      return;
    }

    if (pollingRef.current) return;
    pollingRef.current = true;
    let isCancelled = false;
    let pollTimeoutId = null;

    setSessionVerification({
      status: 'processing',
      message: 'Verifying payment with payment engine...',
      loading: true,
    });

    const verify = async () => {
      try {
        const verifyRes = await bookingService.verifySession(sessionId);
        if (isCancelled) return;
        const data = verifyRes.data || {};

        if (data.status === 'paid' || data.paid) {
          setSessionVerification({
            status: 'confirmed',
            message:
              'Your payment has been verified directly with Stripe and your departure reservation is secured.',
            loading: false,
          });
          fetchBookings();
          return;
        }
      } catch (err) {
        if (err?.status === 409) {
          setSessionVerification({
            status: 'failed',
            message:
              err.message ||
              'A payment discrepancy was detected. Please contact support for reconciliation.',
            loading: false,
          });
          fetchBookings();
          return;
        }
        console.warn('[MyTours] Direct verification waiting for webhook or retry:', err);
      }

      let attempts = 0;
      const maxAttempts = 6;
      const pollInterval = 1500;

      const pollStatus = async () => {
        if (isCancelled) return;
        attempts += 1;
        try {
          const res = await bookingService.getSessionStatus(sessionId);
          if (isCancelled) return;
          const data = res.data || {};

          if (data.status === 'confirmed' || data.paid) {
            setSessionVerification({
              status: 'confirmed',
              message: 'Your payment has been verified and your departure reservation is secured.',
              loading: false,
            });
            fetchBookings();
            return;
          }

          if (data.status === 'payment_detected' || data.stripePaid) {
            const verifyRetry = await bookingService.verifySession(sessionId);
            if (isCancelled) return;
            if (verifyRetry?.data?.status === 'paid' || verifyRetry?.data?.paid) {
              setSessionVerification({
                status: 'confirmed',
                message:
                  'Your payment has been verified and your departure reservation is secured.',
                loading: false,
              });
              fetchBookings();
              return;
            }
          }

          if (data.status === 'expired' || data.status === 'failed') {
            setSessionVerification({
              status: 'failed',
              message: 'This payment session has expired or could not be completed.',
              loading: false,
            });
            return;
          }

          if (attempts < maxAttempts) {
            pollTimeoutId = setTimeout(pollStatus, pollInterval);
          } else {
            setSessionVerification({
              status: 'timeout',
              message:
                'Payment received by Stripe. Webhook fulfillment is finalizing in the background. Your booking will appear shortly.',
              loading: false,
            });
            fetchBookings();
          }
        } catch {
          if (isCancelled) return;
          if (attempts < maxAttempts) {
            pollTimeoutId = setTimeout(pollStatus, pollInterval);
          } else {
            setSessionVerification({
              status: 'timeout',
              message:
                'Payment recorded. Awaiting final webhook confirmation. Please refresh in a few moments.',
              loading: false,
            });
            fetchBookings();
          }
        }
      };

      pollStatus();
    };

    verify();

    return () => {
      isCancelled = true;
      pollingRef.current = false;
      if (pollTimeoutId) clearTimeout(pollTimeoutId);
    };
  }, [sessionId, fetchBookings]);

  useEffect(() => {
    document.title = 'My Reserved Trips — TourTravel';
    fetchBookings();
  }, [fetchBookings]);

  // Action for user to manually reconcile pending payment or refund status
  const handleReconcile = async bookingId => {
    setReconcilingId(bookingId);
    try {
      const res = await bookingService.reconcileBooking(bookingId);
      const data = res.data || {};

      if (data.status === 'refunded') {
        showToast('success', 'Stripe confirmed refund settlement. Booking has been cancelled.');
      } else if (data.status === 'refund_pending') {
        showToast('info', 'Refund is still settling on Stripe. Please check again shortly.');
      } else if (data.status === 'refund_failed') {
        showToast(
          'error',
          'Previous refund attempt failed on Stripe. Your booking remains active and you may retry.'
        );
      } else if (data.status === 'paid' || data.paid) {
        showToast('success', 'Payment verified! Your expedition reservation is confirmed.');
      } else if (data.status === 'expired') {
        showToast('warning', 'Checkout session has expired. Please initiate a new reservation.');
      } else if (data.hasDiscrepancy) {
        showToast(
          'error',
          'A payment discrepancy was detected on this booking. Please contact support.'
        );
      } else {
        showToast('info', 'Payment is still processing on Stripe. Please retry in a moment.');
      }

      fetchBookings();
    } catch (err) {
      showToast('error', formatRateLimitErrorMessage(err, 'Failed to reconcile payment status.'));
      if (err?.status === 409) {
        fetchBookings();
      }
    } finally {
      setReconcilingId(null);
    }
  };

  // Idempotent cancellation + Stripe full refund handler with synchronous lock against double-clicks
  const handleRequestRefund = async (bookingId, reason) => {
    if (!bookingId || refundLockRef.current.has(bookingId)) return;
    refundLockRef.current.add(bookingId);
    setRefundingId(bookingId);

    try {
      const res = await bookingService.requestRefund(bookingId, reason);
      const data = res.data || {};
      const status = data.status;

      if (status === 'refunded') {
        showToast(
          'success',
          `Full Stripe refund confirmed${data.stripeRefundId ? ` (${data.stripeRefundId})` : ''}. A confirmation email has been queued.`
        );
      } else if (status === 'refund_pending') {
        showToast('info', 'Refund initiated with Stripe and awaiting final webhook confirmation.');
      } else {
        showToast('success', res.message || 'Refund status synchronized.');
      }

      await fetchBookings();
    } catch (err) {
      showToast(
        'error',
        formatRateLimitErrorMessage(
          err,
          err?.message || 'Unable to process refund with Stripe. Your booking remains protected.'
        )
      );
      await fetchBookings();
    } finally {
      refundLockRef.current.delete(bookingId);
      setRefundingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] dark:bg-[#171A18] bg-dot-grid py-12 md:py-16 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-6">
        {/* =========================================================================
            SESSION VERIFICATION BANNERS (Stripe Modernized Flow)
           ========================================================================= */}

        {/* 1. Verified Confirmed Banner */}
        {sessionVerification.status === 'confirmed' && (
          <div className="mb-8 p-6 bg-white dark:bg-[#202421] border-2 border-[#63F76B] shadow-xs animate-fade-in font-mono transition-colors">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#63F76B] mt-0.5 shrink-0" />
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block font-bold">
                  STRIPE TEST PAYMENT VERIFIED · BOOKING SECURED
                </span>
                <h4 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] uppercase mt-0.5">
                  Expedition Reservation Confirmed
                </h4>
                <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans leading-relaxed">
                  {sessionVerification.message} A confirmation receipt has been dispatched to your
                  email address.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 2. Webhook Processing In-Flight Banner */}
        {sessionVerification.status === 'processing' && (
          <div className="mb-8 p-6 bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] shadow-xs animate-fade-in font-mono transition-colors">
            <div className="flex items-start gap-3">
              <Loader2 className="w-5 h-5 text-[#121212] dark:text-[#63F76B] animate-spin mt-0.5 shrink-0" />
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block font-bold">
                  FINALIZING PAYMENT VERIFICATION
                </span>
                <h4 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] uppercase mt-0.5">
                  Awaiting Webhook Confirmation...
                </h4>
                <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans leading-relaxed">
                  Stripe Checkout completed. Synchronizing reservation data with the TourTravel
                  server.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 3. Timeout / Delayed Webhook Banner */}
        {sessionVerification.status === 'timeout' && (
          <div className="mb-8 p-6 bg-white dark:bg-[#202421] border border-amber-300 dark:border-amber-700/60 shadow-xs animate-fade-in font-mono transition-colors">
            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
              <div>
                <span className="text-[10px] uppercase tracking-widest text-amber-600 dark:text-amber-400 block font-bold">
                  PAYMENT RECEIVED · CONFIRMATION PENDING
                </span>
                <h4 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] uppercase mt-0.5">
                  Webhook Processing In Progress
                </h4>
                <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans leading-relaxed">
                  {sessionVerification.message}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 4. Payment Failed / Expired Banner */}
        {sessionVerification.status === 'failed' && (
          <div className="mb-8 p-6 bg-white dark:bg-[#202421] border border-red-300 dark:border-red-800 shadow-xs animate-fade-in font-mono transition-colors">
            <div className="flex items-start gap-3">
              <XCircle className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
              <div>
                <span className="text-[10px] uppercase tracking-widest text-red-500 block font-bold">
                  CHECKOUT SESSION CANCELLED OR EXPIRED
                </span>
                <h4 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] uppercase mt-0.5">
                  No Reservation Created
                </h4>
                <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans leading-relaxed">
                  {sessionVerification.message} You can return to any tour page and attempt
                  reservation again.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 5. Legacy Fallback Alert Banner */}
        {!sessionVerification.status && alert === 'booking' && (
          <div className="mb-8 p-6 bg-white dark:bg-[#202421] border-2 border-[#63F76B] shadow-xs animate-fade-in font-mono transition-colors">
            <div className="flex items-start gap-3">
              <span className="w-2.5 h-2.5 bg-[#63F76B] mt-1.5" />
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block">
                  PAYMENT NOTIFICATION
                </span>
                <h4 className="text-base font-bold text-[#121212] dark:text-[#F3F4F0] uppercase">
                  Reservation Updated
                </h4>
                <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mt-1 font-sans leading-relaxed">
                  Your reservation list is synchronized below.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 pb-6 border-b border-[#DEDED8] dark:border-[#3A413B] gap-4">
          <div>
            <span className="font-mono text-xs uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block mb-2">
              01. TRAVELER MANIFEST
            </span>
            <h1 className="text-3xl md:text-5xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
              My Reserved Trips
            </h1>
            <p className="text-[#6B6B67] dark:text-[#B3B8B2] text-sm md:text-base mt-2 max-w-xl font-sans">
              Manage your confirmed departures, guide assignments, and route waypoints.
            </p>
          </div>

          <Link
            to="/tours"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold border border-[#121212] dark:border-[#63F76B] transition-colors self-start md:self-auto"
          >
            <span>EXPLORE MORE TOURS</span>
            <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
          </Link>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 p-4 mb-8 flex items-center justify-between font-mono text-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              <span>{error}</span>
            </div>
            <button onClick={fetchBookings} className="underline font-bold cursor-pointer">
              RETRY
            </button>
          </div>
        )}

        {/* Loading Skeletons */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <TourCardSkeleton key={i} />
            ))}
          </div>
        )}

        {/* Booked Tours / Bookings Grid */}
        {!loading && bookings.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {bookings.map((item, index) => {
              const isBookingObject = item.tour && typeof item.tour === 'object';
              const itemId = item._id || item.id;
              const isPending = isBookingObject && item.paymentStatus === 'pending';
              const isRefundPending = isBookingObject && item.paymentStatus === 'refund_pending';
              const isRefundFailed = isBookingObject && item.paymentStatus === 'refund_failed';

              return (
                <div key={itemId} className="flex flex-col">
                  <TourCard
                    tour={item}
                    index={index}
                    onViewManifest={b => {
                      setSelectedManifestId(b._id || b.id);
                    }}
                  />

                  {/* Pending Checkout Reconciliation */}
                  {isPending && (
                    <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 font-mono text-xs flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                        <Clock className="w-3.5 h-3.5 animate-pulse" />
                        <span>AWAITING PAYMENT CONFIRMATION</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleReconcile(itemId)}
                        disabled={reconcilingId === itemId}
                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] tracking-wider uppercase flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {reconcilingId === itemId ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>CHECKING...</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="w-3 h-3" />
                            <span>REFRESH STATUS</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Refund Pending Reconciliation (blocks duplicate refund creation) */}
                  {isRefundPending && (
                    <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 font-mono text-xs flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                        <Clock className="w-3.5 h-3.5 animate-pulse shrink-0" />
                        <span>REFUND PROCESSING ON STRIPE</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleReconcile(itemId)}
                        disabled={reconcilingId === itemId}
                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] tracking-wider uppercase flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {reconcilingId === itemId ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>SYNCING...</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="w-3 h-3" />
                            <span>CHECK REFUND</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Refund Failed Action Strip */}
                  {isRefundFailed && (
                    <div className="mt-2 p-3 bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-800 font-mono text-xs flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-red-700 dark:text-red-400">
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>REFUND FAILED · RESERVATION STILL ACTIVE</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRequestRefund(itemId)}
                        disabled={refundingId === itemId}
                        className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-bold text-[10px] tracking-wider uppercase flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {refundingId === itemId ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>RETRYING...</span>
                          </>
                        ) : (
                          <span>RETRY REFUND</span>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Empty State */}
        {!loading && bookings.length === 0 && !error && (
          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-12 text-center max-w-md mx-auto my-12 transition-colors">
            <Briefcase className="w-8 h-8 text-[#6B6B67] dark:text-[#8C938D] mx-auto mb-3" />
            <h3 className="font-bold text-base text-[#121212] dark:text-[#F3F4F0] mb-1 uppercase font-mono">
              NO EXPEDITIONS BOOKED
            </h3>
            <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] mb-6 font-sans">
              You haven't reserved any backcountry departures yet. Browse our verified itineraries
              to book your next trip.
            </p>
            <Link
              to="/tours"
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold transition-colors"
            >
              <span>EXPLORE DEPARTURES</span>
              <ArrowRight className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
            </Link>
          </div>
        )}

        {/* Group Booking Traveler Manifest Modal */}
        <BookingManifestModal
          isOpen={Boolean(selectedBookingForManifest)}
          onClose={() => {
            setSelectedManifestId(null);
          }}
          booking={selectedBookingForManifest}
          onRequestRefund={handleRequestRefund}
          isRefunding={Boolean(
            refundingId &&
            selectedBookingForManifest &&
            refundingId === (selectedBookingForManifest._id || selectedBookingForManifest.id)
          )}
        />
      </div>
    </div>
  );
}
