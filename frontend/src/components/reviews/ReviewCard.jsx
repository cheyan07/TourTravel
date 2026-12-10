import { useState, useEffect } from 'react';
import { Star, Pencil, Trash2, ShieldAlert, Check, X, AlertCircle } from 'lucide-react';
import { reviewService } from '../../services/api';
import { formatRateLimitErrorMessage } from '../../utils/rateLimitHelper';
import { showToast } from '../ui/Toast';
import LoadingSpinner from '../ui/LoadingSpinner';
import { getUserImageUrl, handleImageError } from '../../utils/imageHelper';

export default function ReviewCard({ review, currentUser, onReviewChanged }) {
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [editRating, setEditRating] = useState(Number(review?.rating) || 5);
  const [hoverRating, setHoverRating] = useState(0);
  const [editReviewText, setEditReviewText] = useState(review?.review || '');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setEditRating(Number(review?.rating) || 5);
    setEditReviewText(review?.review || '');
  }, [review?.rating, review?.review]);

  if (!review) return null;

  const reviewId = review._id || review.id;
  const user = typeof review.user === 'object' && review.user !== null ? review.user : {};
  const userName = user.name || 'Anonymous Traveler';
  const userPhoto = user.photo || 'default.jpg';
  const rating = Number(review.rating) || 5;

  const currentUserId = currentUser?._id || currentUser?.id;
  const reviewAuthorId =
    user._id || user.id || (typeof review.user === 'string' ? review.user : null);

  const isOwner = Boolean(
    currentUserId && reviewAuthorId && String(currentUserId) === String(reviewAuthorId)
  );
  const isAdmin = currentUser?.role === 'admin';
  const isAdminModeration = isAdmin && !isOwner;
  const canManageReview = isOwner || isAdmin;

  const handleApiError = (err, fallbackMsg) => {
    let message = formatRateLimitErrorMessage(err, fallbackMsg);
    if (err?.status === 403) {
      message = err.message || 'Permission denied (403): You cannot modify this review.';
    } else if (err?.status === 404) {
      message = 'Review not found (404): It may have already been deleted.';
      if (onReviewChanged) onReviewChanged();
    }
    setActionError(message);
    showToast('error', message);
  };

  const handleSaveEdit = async e => {
    e.preventDefault();
    setActionError('');

    const trimmed = editReviewText.trim();
    if (!trimmed || editRating < 1 || editRating > 5) {
      setActionError('Please enter valid review text and select a rating (1 to 5 stars).');
      return;
    }

    setSubmitting(true);
    try {
      await reviewService.update(reviewId, trimmed, editRating);
      setIsEditing(false);
      showToast(
        'success',
        isAdminModeration ? 'Review updated via admin moderation.' : 'Your review has been updated.'
      );
      if (onReviewChanged) await onReviewChanged();
    } catch (err) {
      handleApiError(err, 'Failed to update review.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    setActionError('');
    setSubmitting(true);
    try {
      await reviewService.delete(reviewId);
      setConfirmingDelete(false);
      showToast(
        'success',
        isAdminModeration ? 'Review removed via admin moderation.' : 'Your review has been deleted.'
      );
      if (onReviewChanged) await onReviewChanged();
    } catch (err) {
      handleApiError(err, 'Failed to delete review.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#202421] border border-[#DEDED8] dark:border-[#3A413B] p-5 flex flex-col justify-between transition-colors">
      <div className="space-y-3">
        {/* Header Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={getUserImageUrl(userPhoto, { width: 120, height: 120 })}
              alt={userName}
              className="w-9 h-9 object-cover border border-[#DEDED8] dark:border-[#3A413B] shrink-0"
              onError={e => handleImageError(e, 'avatar')}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#121212] dark:text-[#F3F4F0] truncate">
                  {userName}
                </p>
                {isOwner && (
                  <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.2 bg-[#63F76B] text-[#121212]">
                    YOU
                  </span>
                )}
              </div>
              <span className="text-[10px] font-mono text-[#6B6B67] dark:text-[#8C938D] block">
                VERIFIED EXPEDITION
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
            {[1, 2, 3, 4, 5].map(star => (
              <Star
                key={star}
                className={`w-3.5 h-3.5 ${
                  star <= rating
                    ? 'text-[#121212] fill-[#121212] dark:text-[#63F76B] dark:fill-[#63F76B]'
                    : 'text-[#DEDED8] dark:text-[#3A413B]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Inline Error Alert */}
        {actionError && (
          <div className="p-2.5 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 font-mono text-[11px] flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Body or Inline Edit Mode */}
        {isEditing ? (
          <form onSubmit={handleSaveEdit} className="space-y-3 pt-1">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setEditRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="p-0.5 focus:outline-none cursor-pointer"
                  aria-label={`Set rating ${star} star${star > 1 ? 's' : ''}`}
                >
                  <Star
                    className={`w-4 h-4 transition-colors ${
                      star <= (hoverRating || editRating)
                        ? 'text-[#121212] fill-[#121212] dark:text-[#63F76B] dark:fill-[#63F76B]'
                        : 'text-[#DEDED8] dark:text-[#3A413B]'
                    }`}
                  />
                </button>
              ))}
              <span className="text-[10px] font-mono font-bold text-[#6B6B67] dark:text-[#8C938D] ml-1.5">
                {editRating} / 5
              </span>
            </div>

            <textarea
              value={editReviewText}
              onChange={e => setEditReviewText(e.target.value)}
              rows={3}
              required
              className="w-full px-2.5 py-2 text-xs font-sans border border-[#DEDED8] dark:border-[#3A413B] bg-[#FAFAF8] dark:bg-[#171A18] text-[#121212] dark:text-[#F3F4F0] focus:outline-none focus:border-[#121212] dark:focus:border-[#63F76B] resize-none"
            />

            <div className="flex items-center justify-end gap-2 font-mono text-[10px]">
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setActionError('');
                  setEditRating(rating);
                  setEditReviewText(review.review || '');
                }}
                disabled={submitting}
                className="px-2.5 py-1 border border-[#DEDED8] dark:border-[#3A413B] text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-white uppercase font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <X className="w-3 h-3" />
                CANCEL
              </button>
              <button
                type="submit"
                disabled={submitting || !editReviewText.trim()}
                className="px-3 py-1 bg-[#121212] dark:bg-[#63F76B] text-white dark:text-[#17251A] hover:bg-[#262626] dark:hover:bg-[#4EE056] uppercase font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <LoadingSpinner size="sm" className="text-white dark:text-[#17251A]" />
                ) : (
                  <Check className="w-3 h-3" />
                )}
                SAVE
              </button>
            </div>
          </form>
        ) : (
          <p className="text-xs text-[#6B6B67] dark:text-[#B3B8B2] leading-relaxed font-sans pt-1">
            {review.review || ''}
          </p>
        )}
      </div>

      {/* Footer Actions (Strictly visible only to Review Owner or Admin Moderator) */}
      {canManageReview && !isEditing && (
        <div className="mt-4 pt-3 border-t border-[#ECECE6] dark:border-[#2D332E] font-mono">
          {confirmingDelete ? (
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-red-600 dark:text-red-400 font-bold uppercase">
                Delete permanently?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={submitting}
                  className="px-2 py-1 border border-[#DEDED8] dark:border-[#3A413B] text-[#6B6B67] dark:text-[#B3B8B2] hover:text-[#121212] dark:hover:text-white uppercase cursor-pointer"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={submitting}
                  className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white uppercase font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'DELETING...' : 'CONFIRM'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 text-[10px]">
              {isAdminModeration ? (
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-bold uppercase tracking-wider">
                  <ShieldAlert className="w-3 h-3" />
                  ADMIN MODERATION
                </span>
              ) : (
                <span className="text-[#8C938D] uppercase tracking-wider">OWNER CONTROLS</span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActionError('');
                    setConfirmingDelete(false);
                    setIsEditing(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-[#DEDED8] dark:border-[#3A413B] text-[#121212] dark:text-[#F3F4F0] hover:border-[#121212] dark:hover:border-[#63F76B] uppercase font-semibold transition-colors cursor-pointer"
                  title={isAdminModeration ? 'Moderate review content' : 'Edit your review'}
                >
                  <Pencil className="w-3 h-3" />
                  <span>{isAdminModeration ? 'MODERATE' : 'EDIT'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActionError('');
                    setConfirmingDelete(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 uppercase font-semibold transition-colors cursor-pointer"
                  title={isAdminModeration ? 'Remove review as admin' : 'Delete your review'}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{isAdminModeration ? 'REMOVE' : 'DELETE'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
