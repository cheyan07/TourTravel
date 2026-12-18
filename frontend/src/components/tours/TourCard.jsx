import { Link } from 'react-router-dom';
import { ArrowUpRight, Star, Users } from 'lucide-react';
import { getTourImageUrl, handleImageError } from '../../utils/imageHelper';

export default function TourCard({ tour, onViewManifest }) {
  if (!tour) return null;

  // Defensive normalization: support both direct Tour documents and populated Booking documents
  const tourData = tour.tour && typeof tour.tour === 'object' ? tour.tour : tour;
  const bookingMeta = tour.tour && typeof tour.tour === 'object' ? tour : null;

  // Resolve authoritative payment status (paymentStatus primary, paid boolean fallback)
  const effectivePaymentStatus = (() => {
    if (!bookingMeta) return null;
    if (typeof bookingMeta.paymentStatus === 'string' && bookingMeta.paymentStatus.trim() !== '') {
      return bookingMeta.paymentStatus.toLowerCase().trim();
    }
    if (typeof bookingMeta.paid === 'boolean') {
      return bookingMeta.paid ? 'paid' : 'pending';
    }
    return 'pending';
  })();

  // Dynamic payment label according to booking lifecycle state
  const getPaymentAmountLabel = () => {
    if (!bookingMeta) return 'INVESTMENT';
    switch (effectivePaymentStatus) {
      case 'paid':
        return 'AMOUNT PAID';
      case 'pending':
        return 'AMOUNT DUE';
      case 'failed':
        return 'PAYMENT FAILED';
      case 'expired':
        return 'CHECKOUT EXPIRED';
      case 'refund_pending':
        return 'REFUND AMOUNT';
      case 'refunded':
        return 'AMOUNT REFUNDED';
      case 'refund_failed':
        return 'AMOUNT PAID (REFUND FAILED)';
      default:
        return bookingMeta.paid ? 'AMOUNT PAID' : 'AMOUNT DUE';
    }
  };

  // Suffix next to amount
  const getAmountSuffix = () => {
    if (!bookingMeta) return '/ PERSON';
    if (effectivePaymentStatus === 'refund_pending') return 'PROCESSING';
    if (effectivePaymentStatus === 'refunded') return 'REFUNDED';
    if (effectivePaymentStatus === 'refund_failed') return 'RETRYABLE';
    if (effectivePaymentStatus === 'failed' || effectivePaymentStatus === 'expired') {
      return 'UNPAID';
    }
    return 'TOTAL';
  };

  const getBadgeConfig = () => {
    switch (effectivePaymentStatus) {
      case 'paid':
        return { cls: 'bg-[#63F76B] text-[#121212]', label: 'RESERVED' };
      case 'pending':
        return { cls: 'bg-amber-400 text-[#121212]', label: 'PENDING' };
      case 'refund_pending':
        return { cls: 'bg-amber-400 text-[#121212]', label: 'REFUND PENDING' };
      case 'refunded':
        return {
          cls: 'bg-[#121212]/90 dark:bg-[#2A302B] text-[#F3F4F0] border border-[#3A413B]',
          label: 'REFUNDED',
        };
      case 'refund_failed':
        return { cls: 'bg-red-500 text-white', label: 'REFUND FAILED' };
      default:
        return {
          cls: 'bg-red-500 text-white',
          label: (effectivePaymentStatus || 'PENDING').toUpperCase(),
        };
    }
  };

  const badge = bookingMeta ? getBadgeConfig() : null;
  const hasRefundTelemetry =
    bookingMeta && ['refund_pending', 'refunded', 'refund_failed'].includes(effectivePaymentStatus);

  const displayedAmount = bookingMeta
    ? effectivePaymentStatus === 'refunded' || effectivePaymentStatus === 'refund_pending'
      ? (bookingMeta.refundAmount ?? bookingMeta.totalPrice ?? bookingMeta.price ?? 0)
      : bookingMeta.totalPrice || bookingMeta.price || 0
    : tourData.priceDiscount || tourData.price || 0;

  const nextDate = tourData.startDates?.[0]
    ? new Date(tourData.startDates[0]).toLocaleDateString('en-us', {
        month: 'short',
        year: 'numeric',
      })
    : 'TBA';

  return (
    <article className="group bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] hover:border-[#121212] dark:hover:border-[#63F76B] transition-colors flex flex-col justify-between">
      {/* Top Media Container */}
      <div className="relative h-56 overflow-hidden bg-[#1E1E1E] border-b border-[#DEDED8] dark:border-[#3A413B]">
        <img
          src={getTourImageUrl(tourData.imageCover, { width: 800, height: 600 })}
          alt={tourData.name || 'Expedition'}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
          onError={e => handleImageError(e, 'cover', tourData.name)}
        />

        {/* Monospace Technical Badges */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
          <span className="bg-[#121212] dark:bg-[#171A18] text-[#63F76B] font-mono text-[10px] tracking-widest px-2.5 py-1 uppercase font-bold border border-[#2A2A2A] dark:border-[#3A413B]">
            {tourData.difficulty || 'ADVENTURE'}
          </span>
          {bookingMeta && badge ? (
            <>
              <span
                className={`font-mono text-[10px] tracking-wider px-2 py-1 font-bold uppercase ${badge.cls}`}
              >
                {badge.label}
              </span>
              <span className="bg-[#121212] dark:bg-[#171A18] text-[#63F76B] font-mono text-[10px] tracking-wider px-2 py-1 uppercase font-bold border border-[#2A2A2A] dark:border-[#3A413B]">
                {bookingMeta.numberOfTravelers || 1}{' '}
                {(bookingMeta.numberOfTravelers || 1) === 1 ? 'TRAVELLER' : 'TRAVELLERS'}
              </span>
            </>
          ) : tourData.priceDiscount ? (
            <span className="bg-[#63F76B] text-[#121212] font-mono text-[10px] tracking-wider px-2 py-1 font-bold">
              SAVE ₹{(tourData.price - tourData.priceDiscount)?.toLocaleString('en-IN')}
            </span>
          ) : null}
        </div>

        <div className="absolute bottom-3 right-3 bg-[#121212]/90 dark:bg-[#171A18]/90 backdrop-blur-xs text-white font-mono text-[10px] tracking-wider px-2 py-0.5 border border-white/10 dark:border-white/20">
          DEP: {nextDate}
        </div>
      </div>

      {/* Content Area */}
      <div className="p-6 flex-1 flex flex-col justify-between">
        <div>
          {/* Location Line */}
          <div className="flex items-center justify-between text-[11px] font-mono text-[#6B6B67] dark:text-[#8C938D] uppercase tracking-wider mb-2">
            <span>{tourData.startLocation?.description || 'GLOBAL EXPEDITION'}</span>
            <span className="flex items-center gap-1 text-[#121212] dark:text-[#F3F4F0] font-semibold">
              <Star className="w-3 h-3 text-[#121212] dark:text-[#63F76B] fill-[#121212] dark:fill-[#63F76B]" />
              {tourData.ratingsAverage || 4.5}
            </span>
          </div>

          {/* Title */}
          <h3 className="text-lg font-bold text-[#121212] dark:text-[#F3F4F0] tracking-tight leading-snug mb-2 group-hover:underline decoration-1 underline-offset-4">
            {tourData.name || 'Expedition'}
          </h3>

          <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] line-clamp-2 leading-relaxed mb-6">
            {tourData.summary || 'Backcountry expedition itinerary.'}
          </p>
        </div>

        {/* Technical Data Matrix */}
        <div>
          <div className="grid grid-cols-2 border-t border-b border-[#ECECE6] dark:border-[#2D332E] py-3 gap-2 mb-3 font-mono text-[11px] text-[#6B6B67] dark:text-[#8C938D]">
            <div>
              <span className="block text-[9px] uppercase text-[#9E9E98] dark:text-[#8C938D] tracking-widest">
                DURATION
              </span>
              <span className="font-semibold text-[#121212] dark:text-[#F3F4F0]">
                {tourData.duration || 6} DAYS
              </span>
            </div>
            <div>
              <span className="block text-[9px] uppercase text-[#9E9E98] dark:text-[#8C938D] tracking-widest">
                {bookingMeta ? 'BOOKING REF' : 'GROUP SIZE'}
              </span>
              <span className="font-semibold text-[#121212] dark:text-[#F3F4F0]">
                {bookingMeta
                  ? `#${bookingMeta._id.toString().slice(-6).toUpperCase()}`
                  : `MAX ${tourData.maxGroupSize || 12}`}
              </span>
            </div>
          </div>

          {bookingMeta && (
            <div className="grid grid-cols-2 pb-3 mb-4 font-mono text-[11px] text-[#6B6B67] dark:text-[#8C938D] border-b border-[#ECECE6] dark:border-[#2D332E]">
              <div>
                <span className="block text-[9px] uppercase text-[#9E9E98] dark:text-[#8C938D] tracking-widest">
                  PRIMARY SPOC
                </span>
                <span
                  className="font-semibold text-[#121212] dark:text-[#F3F4F0] truncate block"
                  title={bookingMeta.spoc?.name || 'Primary Booker'}
                >
                  {bookingMeta.spoc?.name || 'Primary Booker'}
                </span>
              </div>
              <div>
                <span className="block text-[9px] uppercase text-[#9E9E98] dark:text-[#8C938D] tracking-widest">
                  GROUP MANIFEST
                </span>
                <span className="font-semibold text-[#121212] dark:text-[#63F76B]">
                  {bookingMeta.numberOfTravelers || 1}{' '}
                  {(bookingMeta.numberOfTravelers || 1) === 1 ? 'TRAVELLER' : 'TRAVELLERS'}
                </span>
              </div>
            </div>
          )}

          {hasRefundTelemetry && (
            <div className="mb-3 p-2.5 bg-[#F2F2EE] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B] font-mono text-[10px] space-y-1">
              <div className="flex items-center justify-between gap-2 text-[#121212] dark:text-[#F3F4F0]">
                <span className="uppercase text-[#6B6B67] dark:text-[#8C938D]">REFUND ID</span>
                <span className="font-bold truncate">
                  {bookingMeta.stripeRefundId || 'AWAITING STRIPE REF'}
                </span>
              </div>
              {effectivePaymentStatus === 'refunded' && bookingMeta.refundedAt && (
                <div className="flex items-center justify-between gap-2 text-[#6B6B67] dark:text-[#8C938D]">
                  <span className="uppercase">SETTLED</span>
                  <span className="text-[#121212] dark:text-[#63F76B] font-semibold">
                    {new Date(bookingMeta.refundedAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              )}
              {effectivePaymentStatus === 'refund_pending' && bookingMeta.refundInitiatedAt && (
                <div className="flex items-center justify-between gap-2 text-amber-700 dark:text-amber-400">
                  <span className="uppercase">INITIATED</span>
                  <span className="font-semibold">
                    {new Date(bookingMeta.refundInitiatedAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              )}
              {effectivePaymentStatus === 'refund_failed' && bookingMeta.refundFailureReason && (
                <div
                  className="text-red-600 dark:text-red-400 truncate"
                  title={bookingMeta.refundFailureReason}
                >
                  ERR: {bookingMeta.refundFailureReason}
                </div>
              )}
            </div>
          )}

          {/* Price & Action Row */}
          <div className="flex items-center justify-between pt-1">
            <div>
              <span className="block text-[9px] font-mono text-[#6B6B67] dark:text-[#8C938D] uppercase tracking-widest">
                {getPaymentAmountLabel()}
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight">
                  ₹{Number(displayedAmount).toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] font-mono text-[#6B6B67] dark:text-[#8C938D]">
                  {getAmountSuffix()}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {bookingMeta && (
                <button
                  type="button"
                  onClick={() => onViewManifest && onViewManifest(bookingMeta)}
                  className="inline-flex items-center gap-1 px-3 py-2 bg-transparent hover:bg-[#F2F2EE] dark:hover:bg-[#2A302B] text-[#121212] dark:text-[#63F76B] border border-[#DEDED8] dark:border-[#3A413B] font-mono text-xs uppercase tracking-wider font-semibold transition-colors cursor-pointer"
                  title="View group traveler roster and SPOC info"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>ROSTER</span>
                </button>
              )}

              <Link
                to={`/tour/${tourData.slug || ''}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-semibold transition-colors"
              >
                <span>DETAILS</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#63F76B] dark:text-[#17251A]" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
