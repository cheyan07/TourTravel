/**
 * Extracts backend-provided retry wait time (in seconds) from an API error response.
 * Returns 0 when not rate-limited or when no positive wait duration is present.
 *
 * @param {any} err
 * @returns {number}
 */
export function extractRetryAfterSeconds(err) {
  const raw = err?.retryAfter ?? err?.data?.retryAfter;
  const parsed = typeof raw === 'number' ? raw : parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.ceil(parsed) : 0;
}

/**
 * Formats seconds into a concise human-readable duration (e.g. "45s" or "14m 30s").
 *
 * @param {number} totalSeconds
 * @returns {string}
 */
export function formatRetryDuration(totalSeconds) {
  const secs = Math.max(0, Math.ceil(totalSeconds || 0));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

/**
 * Formats an API error message with accurate backend retry timing on HTTP 429.
 *
 * @param {any} err
 * @param {string} fallbackMessage
 * @returns {string}
 */
export function formatAuthErrorMessage(err, fallbackMessage) {
  const baseMessage = err?.message || fallbackMessage;
  if (err?.status !== 429) return baseMessage;

  const retryAfter = extractRetryAfterSeconds(err);
  if (retryAfter <= 0) return baseMessage;

  // Avoid duplicating wait seconds if backend message already contains them cleanly
  if (/\d+\s*(second|sec|s\b|minute|min)/i.test(baseMessage)) {
    return baseMessage;
  }

  return `${baseMessage} Try again in ${formatRetryDuration(retryAfter)}.`;
}

export const formatRateLimitErrorMessage = formatAuthErrorMessage;

export function isDuplicateUserError(err) {
  const rawMsg = err?.message || '';
  return (
    /duplicate/i.test(rawMsg) ||
    /11000/i.test(rawMsg) ||
    /already exists/i.test(rawMsg) ||
    /user exists/i.test(rawMsg)
  );
}
