import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Users,
  UserCheck,
  Calendar,
  CreditCard,
  ExternalLink,
  ShieldCheck,
  RotateCcw,
  Loader2,
  AlertTriangle,
} from 'lucide-react';

export default function BookingManifestModal({
  isOpen,
  onClose,
  booking,
  onRequestRefund = null,
  isRefunding = false,
}) {
  const [showRefundConfirm, setShowRefundConfirm] = useState(false);
  const [refundReasonInput, setRefundReasonInput] = useState('');

  useEffect(() => {
    setShowRefundConfirm(false);
    setRefundReasonInput('');
  }, [booking?._id, booking?.paymentStatus, isOpen]);

  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape' && isOpen && !isRefunding) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isRefunding, onClose]);

  if (!isOpen || !booking) return null;

  const tour = booking.tour && typeof booking.tour === 'object' ? booking.tour : {};
  const spoc = booking.spoc || { name: 'Primary Booker', email: 'N/A', phone: 'N/A' };
  const travelers =
    Array.isArray(booking.travelers) && booking.travelers.length > 0
      ? booking.travelers
      : [{ name: spoc.name || 'Primary Booker', age: 'N/A' }];
  const travelerCount = booking.numberOfTravelers || travelers.length || 1;
  const status = (booking.paymentStatus || (booking.paid ? 'paid' : 'pending')).toLowerCase();

  const formattedDepDate = tour.startDates?.[0]
    ? new Date(tour.startDates[0]).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Flexible Departures';

  const pricePerPerson =
    booking.pricePerPerson || (booking.price ? Math.round(booking.price / travelerCount) : 0);
  const totalPrice = booking.totalPrice || booking.price || 0;
  const refundAmount = booking.refundAmount ?? totalPrice;
  const canRequestRefund =
    typeof onRequestRefund === 'function' && (status === 'paid' || status === 'refund_failed');
  const hasRefundDetails = ['refund_pending', 'refunded', 'refund_failed'].includes(status);

  const statusLabelMap = {
    paid: 'CONFIRMED & RESERVED',
    pending: 'AWAITING PAYMENT',
    refund_pending: 'REFUND PROCESSING ON STRIPE',
    refunded: 'REFUNDED & CANCELLED',
    refund_failed: 'REFUND FAILED (RESERVATION ACTIVE)',
    failed: 'PAYMENT FAILED',
    expired: 'CHECKOUT EXPIRED',
  };

  const formatTimestamp = ts =>
    ts
      ? new Date(ts).toLocaleString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manifest-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl bg-[#FAFAF8] dark:bg-[#171A18] border border-[#121212] dark:border-[#3A413B] shadow-2xl my-8 transition-colors">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421]">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#63F76B] font-bold">
                EXPEDITION PASS & MANIFEST
              </span>
              <span className="text-[#9E9E98] dark:text-[#8C938D] text-xs">/</span>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D]">
                REF #{booking._id?.toString().slice(-6).toUpperCase()}
              </span>
            </div>
            <h2
              id="manifest-modal-title"
              className="text-lg md:text-xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight mt-0.5"
            >
              {tour.name || 'Expedition Details'}
            </h2>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] hover:bg-[#F2F2EE] dark:hover:bg-[#272C28] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status bar */}
        <div className="px-6 py-2.5 bg-[#F2F2EE] dark:bg-[#1B201D] border-b border-[#DEDED8] dark:border-[#3A413B] flex items-center justify-between text-xs font-mono">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                status === 'paid'
                  ? 'bg-[#63F76B] shadow-[0_0_8px_#63F76B]'
                  : status === 'pending' || status === 'refund_pending'
                    ? 'bg-amber-400 shadow-[0_0_8px_#F59E0B]'
                    : status === 'refunded'
                      ? 'bg-[#6B6B67]'
                      : 'bg-red-500 shadow-[0_0_8px_#EF4444]'
              }`}
            />
            <span className="font-bold uppercase text-[#121212] dark:text-[#F3F4F0]">
              STATUS: {statusLabelMap[status] || status.toUpperCase()}
            </span>
          </div>

          <span className="text-[11px] text-[#6B6B67] dark:text-[#8C938D] flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-[#63F76B]" />
            DEP: {formattedDepDate}
          </span>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* SPOC Contact Card */}
          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-[#ECECE6] dark:border-[#2D332E]">
              <UserCheck className="w-4 h-4 text-[#63F76B]" />
              <span className="font-mono text-xs uppercase tracking-wider font-bold text-[#121212] dark:text-[#F3F4F0]">
                Single Point of Contact (SPOC)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
              <div>
                <span className="block text-[10px] uppercase text-[#8C938D]">NAME</span>
                <span className="font-bold text-[#121212] dark:text-[#F3F4F0]">
                  {spoc.name || 'N/A'}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-[#8C938D]">EMAIL</span>
                <span className="font-medium text-[#121212] dark:text-[#F3F4F0] break-all">
                  {spoc.email || 'N/A'}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-[#8C938D]">PHONE</span>
                <span className="font-medium text-[#121212] dark:text-[#F3F4F0]">
                  {spoc.phone || 'Not provided'}
                </span>
              </div>
            </div>
          </div>

          {/* Traveler Roster */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#63F76B]" />
                <h3 className="font-mono text-xs uppercase tracking-wider font-bold text-[#121212] dark:text-[#F3F4F0]">
                  Registered Traveler Roster ({travelerCount}{' '}
                  {travelerCount === 1 ? 'Traveler' : 'Travelers'})
                </h3>
              </div>
              <span className="font-mono text-[10px] text-[#6B6B67] dark:text-[#8C938D] uppercase">
                Per-Booking Manifest
              </span>
            </div>

            <div className="border border-[#DEDED8] dark:border-[#3A413B] overflow-hidden">
              <table className="w-full text-left font-mono text-xs">
                <thead className="bg-[#F2F2EE] dark:bg-[#1B201D] border-b border-[#DEDED8] dark:border-[#3A413B] text-[10px] uppercase text-[#6B6B67] dark:text-[#8C938D]">
                  <tr>
                    <th className="py-2.5 px-4 w-14">#</th>
                    <th className="py-2.5 px-4">Traveler Full Name</th>
                    <th className="py-2.5 px-4 w-24 text-right">Age</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECE6] dark:divide-[#2D332E] bg-white dark:bg-[#202421]">
                  {travelers.map((t, idx) => (
                    <tr
                      key={idx}
                      className="hover:bg-[#FAFAF8] dark:hover:bg-[#272C28] transition-colors"
                    >
                      <td className="py-3 px-4 font-bold text-[#63F76B]">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#121212] dark:text-[#F3F4F0]">
                        {t.name || `Traveler ${idx + 1}`}
                        {idx === 0 && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-[#121212] dark:bg-[#171A18] text-[#63F76B] font-normal border border-[#63F76B]/40">
                            LEAD
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-medium text-[#121212] dark:text-[#F3F4F0]">
                        {t.age !== undefined && t.age !== null ? `${t.age} yrs` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pricing Telemetry */}
          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5 font-mono">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-[#ECECE6] dark:border-[#2D332E]">
              <CreditCard className="w-4 h-4 text-[#63F76B]" />
              <span className="text-xs uppercase tracking-wider font-bold text-[#121212] dark:text-[#F3F4F0]">
                Financial Breakdown
              </span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between text-[#6B6B67] dark:text-[#8C938D]">
                <span>Price per traveler</span>
                <span>₹{pricePerPerson.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-[#6B6B67] dark:text-[#8C938D]">
                <span>Number of travelers</span>
                <span>× {travelerCount}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[#ECECE6] dark:border-[#2D332E] font-bold text-sm text-[#121212] dark:text-[#F3F4F0]">
                <span>
                  {status === 'refunded'
                    ? 'Total Amount Refunded'
                    : status === 'refund_pending'
                      ? 'Refund Amount Processing'
                      : `Total Amount ${status === 'paid' || status === 'refund_failed' ? 'Paid' : 'Due'}`}
                </span>
                <span className="text-[#63F76B] text-base">
                  ₹{Number(hasRefundDetails ? refundAmount : totalPrice).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Refund Telemetry Details */}
          {hasRefundDetails && (
            <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5 font-mono text-xs">
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#ECECE6] dark:border-[#2D332E]">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-[#63F76B]" />
                  <span className="uppercase tracking-wider font-bold text-[#121212] dark:text-[#F3F4F0]">
                    Stripe Refund Lifecycle Telemetry
                  </span>
                </div>
                <span
                  className={`text-[10px] px-2 py-0.5 font-bold uppercase ${
                    status === 'refunded'
                      ? 'bg-[#63F76B] text-[#121212]'
                      : status === 'refund_pending'
                        ? 'bg-amber-400 text-[#121212]'
                        : 'bg-red-500 text-white'
                  }`}
                >
                  {status.replace('_', ' ')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                <div>
                  <span className="block text-[9px] uppercase text-[#8C938D]">
                    STRIPE REFUND ID
                  </span>
                  <span className="font-bold text-[#121212] dark:text-[#F3F4F0] break-all">
                    {booking.stripeRefundId || 'Pending Stripe assignment'}
                  </span>
                </div>
                <div>
                  <span className="block text-[9px] uppercase text-[#8C938D]">REFUND AMOUNT</span>
                  <span className="font-bold text-[#121212] dark:text-[#F3F4F0]">
                    ₹{Number(refundAmount).toLocaleString('en-IN')}{' '}
                    {(booking.refundCurrency || booking.currency || 'INR').toUpperCase()}
                  </span>
                </div>
                <div>
                  <span className="block text-[9px] uppercase text-[#8C938D]">INITIATED AT</span>
                  <span className="text-[#121212] dark:text-[#F3F4F0]">
                    {formatTimestamp(booking.refundInitiatedAt)}
                  </span>
                </div>
                <div>
                  <span className="block text-[9px] uppercase text-[#8C938D]">
                    {status === 'refund_failed' ? 'FAILED AT' : 'SETTLED AT'}
                  </span>
                  <span className="text-[#121212] dark:text-[#F3F4F0]">
                    {status === 'refund_failed'
                      ? formatTimestamp(booking.refundFailedAt)
                      : formatTimestamp(booking.refundedAt)}
                  </span>
                </div>
              </div>

              {booking.refundFailureReason && (
                <div className="mt-3 p-2.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-[11px]">
                  <strong>Failure Reason:</strong> {booking.refundFailureReason}
                </div>
              )}
            </div>
          )}

          {/* Customer / Admin Cancellation & Full Refund Action */}
          {canRequestRefund && (
            <div className="bg-[#FAFAF8] dark:bg-[#1B201D] border border-[#DEDED8] dark:border-[#3A413B] p-4 font-mono">
              {!showRefundConfirm ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="block text-[10px] uppercase tracking-wider font-bold text-[#121212] dark:text-[#F3F4F0]">
                      {status === 'refund_failed'
                        ? 'RETRY CANCELLATION & STRIPE REFUND'
                        : 'CANCELLATION POLICY & FULL REFUND'}
                    </span>
                    <span className="text-[11px] text-[#6B6B67] dark:text-[#8C938D] font-sans">
                      Cancels reservation upon Stripe refund completion (₹
                      {Number(totalPrice).toLocaleString('en-IN')}).
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isRefunding}
                    onClick={() => setShowRefundConfirm(true)}
                    className="px-4 py-2 border border-red-500 text-red-600 dark:text-red-400 hover:bg-red-500 hover:text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {status === 'refund_failed' ? 'RETRY REFUND' : 'CANCEL & REFUND'}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 text-amber-700 dark:text-amber-400 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="font-sans">
                      Confirm cancelling this departure and issuing a full Stripe refund of{' '}
                      <strong>₹{Number(totalPrice).toLocaleString('en-IN')}</strong>?
                    </span>
                  </div>

                  <input
                    type="text"
                    value={refundReasonInput}
                    onChange={e => setRefundReasonInput(e.target.value)}
                    placeholder="Optional cancellation reason..."
                    maxLength={250}
                    disabled={isRefunding}
                    className="w-full px-3 py-2 bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] text-xs text-[#121212] dark:text-[#F3F4F0] font-sans focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B]"
                  />

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isRefunding}
                      onClick={() => setShowRefundConfirm(false)}
                      className="px-3 py-1.5 border border-[#DEDED8] dark:border-[#3A413B] text-[11px] font-bold uppercase text-[#6B6B67] dark:text-[#B3B8B2] hover:bg-white dark:hover:bg-[#202421] disabled:opacity-50 cursor-pointer"
                    >
                      KEEP BOOKING
                    </button>
                    <button
                      type="button"
                      disabled={isRefunding}
                      onClick={() =>
                        onRequestRefund(
                          booking._id || booking.id,
                          refundReasonInput.trim() || undefined
                        )
                      }
                      className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isRefunding ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>PROCESSING STRIPE REFUND...</span>
                        </>
                      ) : (
                        <span>CONFIRM FULL REFUND</span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-[#F2F2EE] dark:bg-[#1B201D] border-t border-[#DEDED8] dark:border-[#3A413B] flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#6B6B67] dark:text-[#8C938D]">
            <ShieldCheck className="w-4 h-4 text-[#63F76B]" />
            <span>256-Bit Encrypted Departure Record</span>
          </div>

          <div className="flex items-center gap-3">
            {tour.slug && (
              <Link
                to={`/tour/${tour.slug}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-transparent hover:bg-white dark:hover:bg-[#202421] text-[#121212] dark:text-[#F3F4F0] border border-[#DEDED8] dark:border-[#3A413B] font-mono text-xs uppercase tracking-wider font-semibold transition-colors"
              >
                <span>EXPEDITION PAGE</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] font-mono text-xs uppercase tracking-wider font-bold transition-colors cursor-pointer"
            >
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
