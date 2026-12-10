import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  UserCheck,
  Phone,
  Mail,
  User,
  CreditCard,
  AlertCircle,
  ShieldCheck,
  Plus,
  Minus,
  Check,
} from 'lucide-react';
import { bookingService } from '../../services/api';
import { formatAuthErrorMessage } from '../../utils/rateLimitHelper';
import LoadingSpinner from '../ui/LoadingSpinner';
import { showToast } from '../ui/Toast';

function generateClientIdempotencyKey() {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `grp_${window.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `grp_${Date.now().toString(36)}_${rand}`;
}

export default function GroupBookingModal({ isOpen, onClose, tour, user, initialCount = 1 }) {
  const navigate = useNavigate();
  const maxAllowed = tour?.maxGroupSize || 12;
  const unitPrice =
    tour?.priceDiscount && tour.priceDiscount > 0 && tour.priceDiscount < tour.price
      ? tour.priceDiscount
      : tour?.price || 0;

  const [travelerCount, setTravelerCount] = useState(
    Math.min(Math.max(1, initialCount), maxAllowed)
  );
  const [spocName, setSpocName] = useState(user?.name || '');
  const [spocPhone, setSpocPhone] = useState(user?.phone || '');
  const [travelers, setTravelers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState(null);
  // Persists the same idempotency key across retries for an identical immutable checkout payload
  const attemptRef = useRef({ fingerprint: null, idempotencyKey: null });

  // Sync travelers array whenever count changes
  useEffect(() => {
    setTravelers(prev => {
      const next = [];
      for (let i = 0; i < travelerCount; i++) {
        if (prev[i]) {
          next.push(prev[i]);
        } else {
          next.push({ name: '', age: '' });
        }
      }
      return next;
    });
  }, [travelerCount]);

  // Sync initial state when modal opens
  useEffect(() => {
    if (isOpen) {
      const count = Math.min(Math.max(1, initialCount), maxAllowed);
      setTravelerCount(count);
      setSpocName(user?.name || '');
      setSpocPhone(user?.phone || '');
      setFormError(null);
      setLoading(false);
      attemptRef.current = { fingerprint: null, idempotencyKey: null };

      // Pre-seed travelers
      setTravelers(() => {
        const arr = [];
        for (let i = 0; i < count; i++) {
          arr.push({ name: '', age: '' });
        }
        return arr;
      });
    }
  }, [isOpen, initialCount, maxAllowed, user?.name, user?.phone]);

  // Escape key handler
  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape' && isOpen && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen || !tour) return null;

  const handleCountChange = newCount => {
    const parsed = parseInt(newCount, 10);
    if (isNaN(parsed)) return;
    const clamped = Math.max(1, Math.min(parsed, maxAllowed));
    setTravelerCount(clamped);
  };

  const handleTravelerChange = (index, field, value) => {
    setTravelers(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const handleAutofillSpocAsTraveler1 = () => {
    setTravelers(prev => {
      const copy = [...prev];
      copy[0] = {
        name: user?.name || spocName || '',
        age: copy[0]?.age || '',
      };
      return copy;
    });
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setFormError(null);

    // 1) Validate traveler count
    if (travelerCount < 1 || travelerCount > maxAllowed) {
      setFormError(`Traveler count must be between 1 and ${maxAllowed}.`);
      return;
    }

    // 2) Validate SPOC details
    const cleanSpocName = spocName.trim();
    if (!cleanSpocName) {
      setFormError('SPOC primary contact name is required.');
      return;
    }

    const cleanSpocPhone = spocPhone.trim();
    if (cleanSpocPhone) {
      // Basic phone format check: allows digits, +, spaces, dashes, parentheses (at least 7 chars)
      const phoneDigits = cleanSpocPhone.replace(/\D/g, '');
      if (phoneDigits.length < 7 || phoneDigits.length > 15) {
        setFormError('Please enter a valid phone number with 7 to 15 digits.');
        return;
      }
    }

    // 3) Validate each traveler's details
    for (let i = 0; i < travelerCount; i++) {
      const t = travelers[i];
      const name = (t?.name || '').trim();
      const ageNum = parseInt(t?.age, 10);

      if (!name) {
        setFormError(`Please enter a full name for Traveler #${i + 1}.`);
        return;
      }
      if (isNaN(ageNum) || ageNum < 1 || ageNum > 120) {
        setFormError(`Please enter a valid age (1-120) for Traveler #${i + 1}.`);
        return;
      }
    }

    // 4) Build verified immutable payload & reuse idempotency key on retries of same attempt
    setLoading(true);
    try {
      const normalizedTravelers = travelers.slice(0, travelerCount).map(t => ({
        name: t.name.trim(),
        age: parseInt(t.age, 10),
      }));
      const tourId = tour._id || tour.id;
      const fingerprint = JSON.stringify({
        tourId,
        numberOfTravelers: travelerCount,
        spocName: cleanSpocName,
        spocEmail: user.email,
        spocPhone: cleanSpocPhone,
        travelers: normalizedTravelers,
      });

      if (attemptRef.current.fingerprint !== fingerprint || !attemptRef.current.idempotencyKey) {
        attemptRef.current = {
          fingerprint,
          idempotencyKey: generateClientIdempotencyKey(),
        };
      }

      const payload = {
        numberOfTravelers: travelerCount,
        spoc: {
          name: cleanSpocName,
          email: user.email,
          phone: cleanSpocPhone,
        },
        travelers: normalizedTravelers,
        idempotencyKey: attemptRef.current.idempotencyKey,
      };

      const res = await bookingService.getCheckoutSession(tourId, payload);
      const session = res.session;

      if (res.alreadyPaid) {
        attemptRef.current = { fingerprint: null, idempotencyKey: null };
        showToast('success', 'This booking attempt is already paid and confirmed.');
        onClose();
        navigate(session?.id ? `/my-tours?session_id=${session.id}` : '/my-tours');
        return;
      }

      if (session?.url) {
        window.location.assign(session.url);
      } else {
        throw new Error('Failed to retrieve Stripe checkout URL.');
      }
    } catch (err) {
      // Conflict (expired attempt or mismatched key reuse) requires a fresh idempotency key next try;
      // network/timeout/5xx errors intentionally keep attemptRef intact so retry recovers the same session.
      if (err?.status === 409) {
        attemptRef.current = { fingerprint: null, idempotencyKey: null };
      }
      const msg = formatAuthErrorMessage(err, 'Failed to initialize booking session.');
      setFormError(msg);
      showToast('error', msg);
      setLoading(false);
    }
  };

  const totalPrice = unitPrice * travelerCount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-booking-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="relative w-full max-w-3xl bg-[#FAFAF8] dark:bg-[#171A18] border border-[#121212] dark:border-[#3A413B] shadow-2xl my-8 transition-colors">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DEDED8] dark:border-[#3A413B] bg-white dark:bg-[#202421]">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-widest text-[#63F76B] font-bold">
                GROUP RESERVATION ENGINE
              </span>
              <span className="text-[#9E9E98] dark:text-[#8C938D] text-xs">/</span>
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D]">
                MAX {maxAllowed} TRAVELERS PER BOOKING
              </span>
            </div>
            <h2
              id="group-booking-title"
              className="text-lg md:text-xl font-extrabold text-[#121212] dark:text-[#F3F4F0] tracking-tight mt-0.5"
            >
              {tour.name}
            </h2>
          </div>

          <button
            onClick={onClose}
            disabled={loading}
            className="p-1.5 text-[#6B6B67] dark:text-[#8C938D] hover:text-[#121212] dark:hover:text-[#F3F4F0] hover:bg-[#F2F2EE] dark:hover:bg-[#272C28] transition-colors disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Pricing Banner */}
        <div className="px-6 py-3 bg-[#F2F2EE] dark:bg-[#1B201D] border-b border-[#DEDED8] dark:border-[#3A413B] flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          <div className="flex items-center gap-3">
            <span className="text-[#6B6B67] dark:text-[#8C938D] uppercase">PRICE PER PERSON:</span>
            <span className="font-bold text-base text-[#121212] dark:text-[#F3F4F0]">
              ₹{unitPrice.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[#6B6B67] dark:text-[#8C938D] uppercase">ESTIMATED TOTAL:</span>
            <span className="font-extrabold text-base text-[#121212] dark:text-[#63F76B]">
              ₹{totalPrice.toLocaleString('en-IN')}
            </span>
            <span className="text-[10px] text-[#8C938D]">
              ({travelerCount} {travelerCount === 1 ? 'PAX' : 'PAX'})
            </span>
          </div>
        </div>

        {/* Error notification */}
        {formError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-800 font-mono text-xs text-red-700 dark:text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
          {/* SECTION 1: TRAVELER COUNT SELECTOR */}
          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block font-bold">
                  STEP 01 · GROUP HEADCOUNT
                </span>
                <h3 className="font-mono text-sm font-bold text-[#121212] dark:text-[#F3F4F0] mt-0.5">
                  How many travelers in your party?
                </h3>
                <p className="font-sans text-xs text-[#6B6B67] dark:text-[#8C938D] mt-0.5">
                  You can book between 1 and {maxAllowed} travelers in this single transaction.
                </p>
              </div>

              {/* Number Selector */}
              <div className="flex items-center gap-2 font-mono self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => handleCountChange(travelerCount - 1)}
                  disabled={travelerCount <= 1 || loading}
                  className="w-10 h-10 flex items-center justify-center bg-[#FAFAF8] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F2F2EE] dark:hover:bg-[#272C28] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="w-14 h-10 flex items-center justify-center bg-white dark:bg-[#202421] border border-[#121212] dark:border-[#63F76B] text-lg font-bold text-[#121212] dark:text-[#F3F4F0]">
                  {travelerCount}
                </div>
                <button
                  type="button"
                  onClick={() => handleCountChange(travelerCount + 1)}
                  disabled={travelerCount >= maxAllowed || loading}
                  className="w-10 h-10 flex items-center justify-center bg-[#FAFAF8] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] hover:bg-[#F2F2EE] dark:hover:bg-[#272C28] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* SECTION 2: SPOC DETAILS */}
          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5">
            <div className="flex items-center gap-2 pb-3 mb-4 border-b border-[#ECECE6] dark:border-[#2D332E]">
              <UserCheck className="w-4 h-4 text-[#63F76B]" />
              <div className="flex-1">
                <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block font-bold">
                  STEP 02 · SINGLE POINT OF CONTACT (SPOC)
                </span>
                <h3 className="font-mono text-sm font-bold text-[#121212] dark:text-[#F3F4F0]">
                  Primary Booking Contact Details
                </h3>
              </div>
              <span className="font-mono text-[10px] bg-[#121212] dark:bg-[#171A18] text-[#63F76B] px-2 py-0.5 border border-[#63F76B]/40">
                AUTH OWNER
              </span>
            </div>

            <p className="font-sans text-xs text-[#6B6B67] dark:text-[#8C938D] mb-4">
              All expedition itinerary updates, booking confirmations, and guide instructions will
              be dispatched to this contact.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8C938D] mb-1 font-bold">
                  SPOC Full Name *
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 absolute left-3 top-3 text-[#8C938D]" />
                  <input
                    type="text"
                    value={spocName}
                    onChange={e => setSpocName(e.target.value)}
                    required
                    placeholder="Full Name"
                    className="w-full pl-9 pr-3 py-2 bg-[#FAFAF8] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] focus:border-[#63F76B] focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8C938D] mb-1 font-bold">
                  SPOC Email (Locked)
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 absolute left-3 top-3 text-[#8C938D]" />
                  <input
                    type="email"
                    value={user?.email || ''}
                    readOnly
                    className="w-full pl-9 pr-3 py-2 bg-[#F2F2EE] dark:bg-[#1A1D1A] border border-[#DEDED8] dark:border-[#3A413B] text-[#6B6B67] dark:text-[#8C938D] cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#8C938D] mb-1 font-bold">
                  Contact Phone Number
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 absolute left-3 top-3 text-[#8C938D]" />
                  <input
                    type="tel"
                    value={spocPhone}
                    onChange={e => setSpocPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full pl-9 pr-3 py-2 bg-[#FAFAF8] dark:bg-[#171A18] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] focus:border-[#63F76B] focus:outline-hidden"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 3: TRAVELER ROSTER */}
          <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-4 border-b border-[#ECECE6] dark:border-[#2D332E] gap-2">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D] block font-bold">
                  STEP 03 · TRAVELER ROSTER
                </span>
                <h3 className="font-mono text-sm font-bold text-[#121212] dark:text-[#F3F4F0]">
                  Enter details for all {travelerCount}{' '}
                  {travelerCount === 1 ? 'traveler' : 'travelers'}
                </h3>
              </div>

              <button
                type="button"
                onClick={handleAutofillSpocAsTraveler1}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F2F2EE] dark:bg-[#171A18] hover:bg-[#E5E5E0] dark:hover:bg-[#252A26] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#63F76B] font-mono text-xs font-semibold uppercase tracking-wider transition-colors self-start sm:self-auto cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>I am Traveler 1</span>
              </button>
            </div>

            <p className="font-sans text-xs text-[#6B6B67] dark:text-[#8C938D] mb-4">
              Required by wilderness safety authorities for permits, altitude insurance, and
              mountain rescue registries.
            </p>

            <div className="space-y-3">
              {travelers.slice(0, travelerCount).map((t, index) => (
                <div
                  key={index}
                  className="p-3.5 bg-[#FAFAF8] dark:bg-[#171A18] border border-[#ECECE6] dark:border-[#2D332E] flex flex-col sm:flex-row sm:items-center gap-3 font-mono text-xs"
                >
                  <div className="flex items-center gap-2 sm:w-28 shrink-0">
                    <span className="w-6 h-6 flex items-center justify-center bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] font-bold text-[11px]">
                      {index + 1}
                    </span>
                    <span className="font-bold text-[#121212] dark:text-[#F3F4F0] uppercase text-[11px]">
                      {index === 0 ? 'Traveler 1' : `Traveler ${index + 1}`}
                    </span>
                  </div>

                  <div className="flex-1">
                    <input
                      type="text"
                      value={t.name || ''}
                      onChange={e => handleTravelerChange(index, 'name', e.target.value)}
                      placeholder={`Full Name of Traveler ${index + 1}`}
                      required
                      className="w-full px-3 py-1.5 bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] focus:border-[#63F76B] focus:outline-hidden"
                    />
                  </div>

                  <div className="w-full sm:w-28 shrink-0">
                    <input
                      type="number"
                      min="1"
                      max="120"
                      value={t.age || ''}
                      onChange={e => handleTravelerChange(index, 'age', e.target.value)}
                      placeholder="Age (1-120)"
                      required
                      className="w-full px-3 py-1.5 bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] focus:border-[#63F76B] focus:outline-hidden"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Pricing Confirmation Bar */}
          <div className="bg-[#121212] dark:bg-[#171A18] text-white p-5 border border-white/20 font-mono">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#8C938D] block">
                  PAYMENT CALCULATION
                </span>
                <span className="text-sm font-bold text-white">
                  ₹{unitPrice.toLocaleString('en-IN')} × {travelerCount}{' '}
                  {travelerCount === 1 ? 'Traveler' : 'Travelers'}
                </span>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-[10px] uppercase tracking-widest text-[#8C938D] block">
                  TOTAL AMOUNT CHARGED
                </span>
                <span className="text-2xl font-black text-[#63F76B]">
                  ₹{totalPrice.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 text-[11px] text-[#8C938D]">
              <ShieldCheck className="w-4 h-4 text-[#63F76B]" />
              <span>
                Stripe Hosted Checkout · Official 256-Bit SSL Encryption · Immediate Confirmation
              </span>
            </div>
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-5 py-2.5 bg-transparent hover:bg-[#F2F2EE] dark:hover:bg-[#202421] text-[#121212] dark:text-[#F3F4F0] border border-[#DEDED8] dark:border-[#3A413B] font-mono text-xs uppercase tracking-wider font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              CANCEL
            </button>

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] text-white dark:text-[#17251A] font-mono text-xs uppercase tracking-wider font-bold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer shadow-md"
            >
              {loading ? (
                <>
                  <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
                  <span>INITIALIZING STRIPE...</span>
                </>
              ) : (
                <>
                  <CreditCard className="w-4 h-4 text-[#63F76B] dark:text-[#17251A]" />
                  <span>PROCEED TO STRIPE CHECKOUT (₹{totalPrice.toLocaleString('en-IN')})</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
