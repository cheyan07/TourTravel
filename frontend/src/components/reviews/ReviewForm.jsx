import { useState } from 'react';
import { Star, Send, AlertCircle } from 'lucide-react';
import { reviewService } from '../../services/api';
import { formatRateLimitErrorMessage } from '../../utils/rateLimitHelper';
import { showToast } from '../ui/Toast';
import LoadingSpinner from '../ui/LoadingSpinner';

export default function ReviewForm({ tourId, onReviewAdded }) {
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [review, setReview] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async e => {
    e.preventDefault();
    setErrorMsg('');

    if (!rating || !review.trim()) {
      const msg = 'Please provide both a star rating and written review.';
      setErrorMsg(msg);
      showToast('error', msg);
      return;
    }

    setLoading(true);
    try {
      await reviewService.create(tourId, review.trim(), rating);
      showToast('success', 'Your review has been verified and posted.');
      setRating(0);
      setReview('');
      setErrorMsg('');
      if (onReviewAdded) await onReviewAdded();
    } catch (err) {
      let friendlyMsg = formatRateLimitErrorMessage(err, 'Failed to submit review.');
      if (err?.status === 403) {
        friendlyMsg =
          err.message ||
          'Verified booking required: Only travelers with a confirmed paid booking for this tour can submit a review.';
      } else if (err?.status === 404) {
        friendlyMsg = 'This tour could not be found (404).';
      }
      setErrorMsg(friendlyMsg);
      showToast('error', friendlyMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-6 shadow-xs font-mono transition-colors"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <span className="text-[10px] uppercase tracking-widest text-[#6B6B67] dark:text-[#8C938D]">
          POST EXPEDITION FEEDBACK
        </span>
        <span className="text-[9px] uppercase tracking-wider text-[#6B6B67] dark:text-[#8C938D]">
          PAID BOOKING REQUIRED
        </span>
      </div>
      <h4 className="text-sm font-bold text-[#121212] dark:text-[#F3F4F0] mb-4 uppercase">
        Write a Verified Traveler Review
      </h4>

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex items-center gap-1.5 mb-4">
        {[1, 2, 3, 4, 5].map(star => (
          <button
            key={star}
            type="button"
            onClick={() => {
              setRating(star);
              if (errorMsg) setErrorMsg('');
            }}
            onMouseEnter={() => setHoverRating(star)}
            onMouseLeave={() => setHoverRating(0)}
            className="p-1 focus:outline-none focus:ring-1 focus:ring-[#63F76B] cursor-pointer"
            aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
          >
            <Star
              className={`w-5 h-5 transition-colors ${
                star <= (hoverRating || rating)
                  ? 'text-[#121212] fill-[#121212] dark:text-[#63F76B] dark:fill-[#63F76B]'
                  : 'text-[#DEDED8] dark:text-[#3A413B]'
              }`}
            />
          </button>
        ))}
        {rating > 0 && (
          <span className="text-xs text-[#121212] dark:text-[#F3F4F0] font-bold ml-2">
            {rating} / 5 STARS
          </span>
        )}
      </div>

      <textarea
        value={review}
        onChange={e => {
          setReview(e.target.value);
          if (errorMsg) setErrorMsg('');
        }}
        placeholder="Share your trail experience, guide leadership, and campsite conditions..."
        rows={3}
        className="w-full px-3 py-2 text-xs font-sans border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] placeholder-[#8C938D] focus:bg-white dark:focus:bg-[#171A18] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] resize-none transition-colors"
      />

      <div className="flex justify-end mt-4">
        <button
          type="submit"
          disabled={loading || !rating || !review.trim()}
          className="flex items-center gap-2 px-5 py-2.5 text-xs font-mono font-bold uppercase tracking-wider text-white dark:text-[#17251A] bg-[#121212] dark:bg-[#63F76B] hover:bg-[#262626] dark:hover:bg-[#4EE056] transition-colors disabled:opacity-40 cursor-pointer"
        >
          {loading ? (
            <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
          ) : (
            <Send className="w-3.5 h-3.5 text-[#63F76B] dark:text-[#17251A]" />
          )}
          SUBMIT REVIEW
        </button>
      </div>
    </form>
  );
}
