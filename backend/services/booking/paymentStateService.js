const mongoose = require('mongoose');
const Booking = require('../../models/bookingModel');
const PaymentDiscrepancy = require('../../models/paymentDiscrepancyModel');
const { rupeesToPaise } = require('../../utils/stripe');

const PAYMENT_STATUSES = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
  FAILED: 'failed',
  EXPIRED: 'expired',
  REFUND_PENDING: 'refund_pending',
  REFUNDED: 'refunded',
  REFUND_FAILED: 'refund_failed',
});

/**
 * Explicit allowed state transitions.
 * - `paid` transitions through `refund_pending` -> `refunded` | `refund_failed` (never back to `pending`/`failed`/`expired`).
 * - `refund_failed` can retry refund via `refund_pending` or reconcile directly to `refunded`.
 * - `refunded` is strictly terminal (stale checkout or stale refund events cannot overwrite or restore it).
 * - `failed` / `expired` may only transition to `paid` when a verified Stripe paid
 *   session matching the immutable booking snapshot arrives (e.g. out-of-order / race).
 */
const ALLOWED_TRANSITIONS = Object.freeze({
  [PAYMENT_STATUSES.PENDING]: [
    PAYMENT_STATUSES.PAID,
    PAYMENT_STATUSES.FAILED,
    PAYMENT_STATUSES.EXPIRED,
  ],
  [PAYMENT_STATUSES.FAILED]: [PAYMENT_STATUSES.PAID],
  [PAYMENT_STATUSES.EXPIRED]: [PAYMENT_STATUSES.PAID],
  [PAYMENT_STATUSES.PAID]: [PAYMENT_STATUSES.REFUND_PENDING, PAYMENT_STATUSES.REFUNDED],
  [PAYMENT_STATUSES.REFUND_PENDING]: [PAYMENT_STATUSES.REFUNDED, PAYMENT_STATUSES.REFUND_FAILED],
  [PAYMENT_STATUSES.REFUND_FAILED]: [PAYMENT_STATUSES.REFUND_PENDING, PAYMENT_STATUSES.REFUNDED],
  [PAYMENT_STATUSES.REFUNDED]: [],
});

const extractId = val => {
  if (!val) return null;
  if (val._id) return val._id.toString();
  return val.toString();
};

function canTransition(fromStatus, toStatus) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

/**
 * Validates all financial, identity, and immutable checkout-attempt invariants
 * before a booking can transition to `paid`.
 */
function verifyPaymentIntegrity({ booking, session }) {
  if (!booking || !session) {
    return {
      valid: false,
      reason: 'session_mismatch',
      details: 'Booking or Stripe session is missing.',
    };
  }

  if (session.mode && session.mode !== 'payment') {
    return {
      valid: false,
      reason: 'session_mismatch',
      details: `Unexpected Stripe session mode: ${session.mode}.`,
    };
  }

  if (session.payment_status !== 'paid') {
    return {
      valid: false,
      reason: 'session_mismatch',
      details: `Stripe session payment_status is "${session.payment_status}", not "paid".`,
    };
  }

  const bookingId = booking._id.toString();
  const bookingUserId = extractId(booking.user);
  const bookingTourId = extractId(booking.tour);

  // Verify session identity matches the booking's persisted session ID
  if (booking.stripeCheckoutSessionId && booking.stripeCheckoutSessionId !== session.id) {
    return {
      valid: false,
      reason: 'session_mismatch',
      details: `Stripe session ${session.id} does not match booking session ${booking.stripeCheckoutSessionId}.`,
    };
  }

  // Verify booking identity from Stripe metadata / client_reference_id
  const metaBookingId = session.metadata?.bookingId;
  if (metaBookingId && metaBookingId !== bookingId) {
    return {
      valid: false,
      reason: 'identity_mismatch',
      details: `Session metadata bookingId (${metaBookingId}) does not match booking (${bookingId}).`,
    };
  }

  if (
    session.client_reference_id &&
    mongoose.Types.ObjectId.isValid(session.client_reference_id) &&
    session.client_reference_id !== bookingId
  ) {
    return {
      valid: false,
      reason: 'identity_mismatch',
      details: `Session client_reference_id (${session.client_reference_id}) does not match booking (${bookingId}).`,
    };
  }

  // Verify user ownership and tour identity
  if (session.metadata?.userId && bookingUserId && session.metadata.userId !== bookingUserId) {
    return {
      valid: false,
      reason: 'identity_mismatch',
      details: `Session userId (${session.metadata.userId}) does not match booking owner (${bookingUserId}).`,
    };
  }

  if (session.metadata?.tourId && bookingTourId && session.metadata.tourId !== bookingTourId) {
    return {
      valid: false,
      reason: 'identity_mismatch',
      details: `Session tourId (${session.metadata.tourId}) does not match booking tour (${bookingTourId}).`,
    };
  }

  // Verify immutable checkout attempt metadata when present
  if (session.metadata?.numberOfTravelers !== undefined) {
    const metaTravelers = parseInt(session.metadata.numberOfTravelers, 10);
    if (Number.isNaN(metaTravelers) || metaTravelers !== booking.numberOfTravelers) {
      return {
        valid: false,
        reason: 'identity_mismatch',
        details: `Session traveler count (${session.metadata.numberOfTravelers}) differs from booking (${booking.numberOfTravelers}).`,
      };
    }
  }

  if (
    session.metadata?.idempotencyKey &&
    booking.idempotencyKey &&
    session.metadata.idempotencyKey !== booking.idempotencyKey
  ) {
    return {
      valid: false,
      reason: 'identity_mismatch',
      details: 'Session idempotencyKey metadata does not match the booking attempt.',
    };
  }

  // Verify expected currency
  const expectedCurrency = (booking.currency || 'inr').toLowerCase().trim();
  const actualCurrency = (session.currency || '').toLowerCase().trim();
  if (!actualCurrency || actualCurrency !== expectedCurrency) {
    return {
      valid: false,
      reason: 'currency_mismatch',
      expectedCurrency,
      actualCurrency: actualCurrency || 'unknown',
      details: `Expected currency "${expectedCurrency}", received "${actualCurrency || 'unknown'}".`,
    };
  }

  // Verify expected amount in integer minor currency units (paise)
  const expectedAmountMinor = computeExpectedAmountMinor({ booking });
  if (!expectedAmountMinor.valid) {
    return expectedAmountMinor;
  }

  const actualAmountMinor = session.amount_total;
  if (!Number.isInteger(actualAmountMinor) || actualAmountMinor !== expectedAmountMinor.minor) {
    return {
      valid: false,
      reason: 'amount_mismatch',
      expectedAmountMinor: expectedAmountMinor.minor,
      actualAmountMinor,
      expectedCurrency,
      actualCurrency,
      details: `Expected ${expectedAmountMinor.minor} ${expectedCurrency} minor units, received ${actualAmountMinor} ${actualCurrency}.`,
    };
  }

  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || null;

  return {
    valid: true,
    expectedAmountMinor: expectedAmountMinor.minor,
    expectedCurrency,
    paymentIntentId,
  };
}

/**
 * Derives authoritative expected booking total in integer minor currency units (paise).
 */
function computeExpectedAmountMinor({ booking }) {
  const expectedTotalRupees = booking?.totalPrice ?? booking?.price;
  if (
    booking?.pricePerPerson &&
    booking?.numberOfTravelers &&
    booking?.totalPrice &&
    booking.pricePerPerson * booking.numberOfTravelers !== booking.totalPrice
  ) {
    return {
      valid: false,
      reason: 'amount_mismatch',
      details: 'Stored booking totalPrice does not equal pricePerPerson * numberOfTravelers.',
    };
  }

  try {
    const minor = rupeesToPaise(expectedTotalRupees);
    return { valid: true, minor, rupees: Number(expectedTotalRupees) };
  } catch (err) {
    return {
      valid: false,
      reason: 'amount_mismatch',
      details: `Invalid stored booking amount: ${err.message}`,
    };
  }
}

/**
 * Validates Stripe refund payload currency, identity, and amount bounds against
 * the booking's authoritative server-stored total.
 */
function verifyRefundIntegrity({ booking, refund }) {
  if (!booking || !refund) {
    return {
      valid: false,
      reason: 'refund_state_conflict',
      details: 'Booking or Stripe refund object is missing.',
    };
  }

  const bookingId = booking._id.toString();
  const metaBookingId = refund.metadata?.bookingId;
  if (metaBookingId && metaBookingId !== bookingId) {
    return {
      valid: false,
      reason: 'refund_state_conflict',
      details: `Refund metadata bookingId (${metaBookingId}) does not match booking (${bookingId}).`,
    };
  }

  const expectedCurrency = (booking.currency || 'inr').toLowerCase().trim();
  const actualCurrency = (refund.currency || '').toLowerCase().trim();
  if (!actualCurrency || actualCurrency !== expectedCurrency) {
    return {
      valid: false,
      reason: 'refund_currency_mismatch',
      expectedCurrency,
      actualCurrency: actualCurrency || 'unknown',
      details: `Expected refund currency "${expectedCurrency}", received "${actualCurrency || 'unknown'}".`,
    };
  }

  const expectedAmount = computeExpectedAmountMinor({ booking });
  if (!expectedAmount.valid) {
    return expectedAmount;
  }

  const actualRefundMinor = refund.amount;
  if (
    !Number.isInteger(actualRefundMinor) ||
    actualRefundMinor <= 0 ||
    actualRefundMinor !== expectedAmount.minor
  ) {
    return {
      valid: false,
      reason: 'refund_amount_mismatch',
      expectedAmountMinor: expectedAmount.minor,
      actualAmountMinor: actualRefundMinor,
      expectedCurrency,
      actualCurrency,
      details: `Expected full refund of ${expectedAmount.minor} ${expectedCurrency} minor units, received ${actualRefundMinor} ${actualCurrency}.`,
    };
  }

  return {
    valid: true,
    expectedAmountMinor: expectedAmount.minor,
    expectedAmountRupees: expectedAmount.rupees,
    expectedCurrency,
  };
}

/**
 * Safely persists a payment discrepancy record without altering booking prices or status.
 */
async function recordPaymentDiscrepancy({
  booking = null,
  session = null,
  eventId = null,
  reason,
  expectedAmountMinor = undefined,
  actualAmountMinor = undefined,
  expectedCurrency = undefined,
  actualCurrency = undefined,
  details,
}) {
  const sessionId = session?.id || booking?.stripeCheckoutSessionId || null;
  const paymentIntentId =
    typeof session?.payment_intent === 'string'
      ? session.payment_intent
      : session?.payment_intent?.id || null;

  const docData = {
    booking: booking?._id || undefined,
    user: extractId(booking?.user) || session?.metadata?.userId || undefined,
    tour: extractId(booking?.tour) || session?.metadata?.tourId || undefined,
    stripeCheckoutSessionId: sessionId || undefined,
    stripePaymentIntentId: paymentIntentId || undefined,
    stripeEventId: eventId || undefined,
    reason,
    expectedAmountMinor:
      expectedAmountMinor !== undefined
        ? expectedAmountMinor
        : booking?.totalPrice
          ? Math.round(booking.totalPrice * 100)
          : undefined,
    actualAmountMinor: actualAmountMinor !== undefined ? actualAmountMinor : session?.amount_total,
    expectedCurrency: expectedCurrency || booking?.currency || 'inr',
    actualCurrency: actualCurrency || session?.currency || undefined,
    details,
  };

  let discrepancy;
  if (sessionId) {
    try {
      discrepancy = await PaymentDiscrepancy.findOneAndUpdate(
        { stripeCheckoutSessionId: sessionId, reason },
        {
          $setOnInsert: {
            ...docData,
            status: 'open',
            createdAt: new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (err) {
      if (err && err.code === 11000) {
        discrepancy = await PaymentDiscrepancy.findOne({
          stripeCheckoutSessionId: sessionId,
          reason,
        });
      } else {
        throw err;
      }
    }
  } else {
    discrepancy = await PaymentDiscrepancy.create(docData);
  }

  if (booking?._id) {
    await Booking.updateOne(
      { _id: booking._id },
      {
        $set: {
          hasPaymentDiscrepancy: true,
          lastPaymentError: details,
        },
      }
    );
  }

  return discrepancy;
}

module.exports = {
  PAYMENT_STATUSES,
  ALLOWED_TRANSITIONS,
  extractId,
  canTransition,
  computeExpectedAmountMinor,
  verifyPaymentIntegrity,
  verifyRefundIntegrity,
  recordPaymentDiscrepancy,
};
