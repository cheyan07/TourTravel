const mongoose = require('mongoose');
const Booking = require('../../models/bookingModel');
const PaymentDiscrepancy = require('../../models/paymentDiscrepancyModel');
const { rupeesToPaise } = require('../../utils/stripe');

const PAYMENT_STATUSES = Object.freeze({
  PENDING: 'pending',
  PAID: 'paid',
  FAILED: 'failed',
  EXPIRED: 'expired',
  REFUNDED: 'refunded',
});

/**
 * Explicit allowed state transitions.
 * - `paid` can never transition back to `pending`, `failed`, or `expired`.
 * - `refunded` is strictly terminal (stale paid events cannot restore it).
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
  [PAYMENT_STATUSES.PAID]: [PAYMENT_STATUSES.REFUNDED],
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
  const expectedTotalRupees = booking.totalPrice ?? booking.price;
  if (
    booking.pricePerPerson &&
    booking.numberOfTravelers &&
    booking.totalPrice &&
    booking.pricePerPerson * booking.numberOfTravelers !== booking.totalPrice
  ) {
    return {
      valid: false,
      reason: 'amount_mismatch',
      details: 'Stored booking totalPrice does not equal pricePerPerson * numberOfTravelers.',
    };
  }

  let expectedAmountMinor;
  try {
    expectedAmountMinor = rupeesToPaise(expectedTotalRupees);
  } catch (err) {
    return {
      valid: false,
      reason: 'amount_mismatch',
      details: `Invalid stored booking amount: ${err.message}`,
    };
  }

  const actualAmountMinor = session.amount_total;
  if (!Number.isInteger(actualAmountMinor) || actualAmountMinor !== expectedAmountMinor) {
    return {
      valid: false,
      reason: 'amount_mismatch',
      expectedAmountMinor,
      actualAmountMinor,
      expectedCurrency,
      actualCurrency,
      details: `Expected ${expectedAmountMinor} ${expectedCurrency} minor units, received ${actualAmountMinor} ${actualCurrency}.`,
    };
  }

  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || null;

  return {
    valid: true,
    expectedAmountMinor,
    expectedCurrency,
    paymentIntentId,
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
  verifyPaymentIntegrity,
  recordPaymentDiscrepancy,
};
