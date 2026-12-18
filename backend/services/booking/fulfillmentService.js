const mongoose = require('mongoose');
const Booking = require('../../models/bookingModel');
const { enqueueBookingConfirmationEmail } = require('../email/emailOutbox.service');
const {
  PAYMENT_STATUSES,
  extractId,
  verifyPaymentIntegrity,
  recordPaymentDiscrepancy,
} = require('./paymentStateService');

async function locateBookingForSession(session) {
  const bookingId = session.metadata?.bookingId;
  if (bookingId && mongoose.Types.ObjectId.isValid(bookingId)) {
    const byMeta = await Booking.findById(bookingId);
    if (byMeta) return byMeta;
  }

  if (session.client_reference_id && mongoose.Types.ObjectId.isValid(session.client_reference_id)) {
    const byRef = await Booking.findById(session.client_reference_id);
    if (byRef) return byRef;
  }

  return await Booking.findOne({ stripeCheckoutSessionId: session.id });
}

/**
 * Atomically and idempotently fulfills a verified Stripe Checkout Session.
 * - Never overwrites expected booking amounts with Stripe amounts.
 * - Never restores a refunded booking.
 * - Never lets a second distinct Stripe session overwrite an already paid booking.
 * - Records PaymentDiscrepancy on any amount, currency, session, or identity mismatch.
 */
async function fulfillBooking(session, { eventId = null, expectedUserId = null } = {}) {
  const sessionId = session?.id;
  if (!sessionId) {
    return { booking: null, status: 'invalid_session' };
  }

  let booking = await locateBookingForSession(session);

  if (!booking) {
    let discrepancy = null;
    if (session.payment_status === 'paid') {
      discrepancy = await recordPaymentDiscrepancy({
        session,
        eventId,
        reason: 'unmapped_paid_session',
        details: `Paid Stripe session ${sessionId} has no matching persisted Booking record.`,
      });
    }
    return { booking: null, status: 'unrecoverable', discrepancy };
  }

  const bookingUserId = extractId(booking.user);
  if (expectedUserId && bookingUserId !== expectedUserId) {
    return { booking, status: 'forbidden_owner' };
  }

  // Refunded bookings are strictly terminal; stale paid events must never restore them
  if (booking.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
    const discrepancy = await recordPaymentDiscrepancy({
      booking,
      session,
      eventId,
      reason: 'refunded_booking_conflict',
      details: `Received paid Stripe session ${sessionId} for already refunded booking ${booking._id}.`,
    });
    return { booking, status: 'refunded_conflict', discrepancy };
  }

  // Already paid (including active/failed refund workflows): avoid regressing refund state or double-fulfilling
  if (
    [
      PAYMENT_STATUSES.PAID,
      PAYMENT_STATUSES.REFUND_PENDING,
      PAYMENT_STATUSES.REFUND_FAILED,
    ].includes(booking.paymentStatus)
  ) {
    if (!booking.stripeCheckoutSessionId || booking.stripeCheckoutSessionId === sessionId) {
      if (booking.paymentStatus === PAYMENT_STATUSES.PAID) {
        enqueueBookingConfirmationEmail(booking).catch(() => {});
      }
      return { booking, status: 'already_paid' };
    }

    const discrepancy = await recordPaymentDiscrepancy({
      booking,
      session,
      eventId,
      reason: 'duplicate_payment_conflict',
      details: `Booking ${booking._id} was already paid by session ${booking.stripeCheckoutSessionId}, but another paid session ${sessionId} referenced it.`,
    });
    return { booking, status: 'duplicate_payment_conflict', discrepancy };
  }

  // Run complete payment integrity verification BEFORE state mutation
  const integrity = verifyPaymentIntegrity({ booking, session });
  if (!integrity.valid) {
    const discrepancy = await recordPaymentDiscrepancy({
      booking,
      session,
      eventId,
      reason: integrity.reason,
      expectedAmountMinor: integrity.expectedAmountMinor,
      actualAmountMinor: integrity.actualAmountMinor,
      expectedCurrency: integrity.expectedCurrency,
      actualCurrency: integrity.actualCurrency,
      details: integrity.details,
    });
    return { booking, status: 'discrepancy', discrepancy };
  }

  // Atomic conditional transition: pending | failed | expired -> paid
  const updateSet = {
    paid: true,
    paymentStatus: PAYMENT_STATUSES.PAID,
    bookingStatus: 'confirmed',
    paidAt: new Date(),
    stripeCheckoutSessionId: sessionId,
    lastPaymentError: null,
  };
  if (integrity.paymentIntentId) {
    updateSet.stripePaymentIntentId = integrity.paymentIntentId;
  }

  const updatedBooking = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      paymentStatus: {
        $in: [PAYMENT_STATUSES.PENDING, PAYMENT_STATUSES.FAILED, PAYMENT_STATUSES.EXPIRED],
      },
      $or: [
        { stripeCheckoutSessionId: sessionId },
        { stripeCheckoutSessionId: { $in: [null, ''] } },
        { stripeCheckoutSessionId: { $exists: false } },
      ],
    },
    { $set: updateSet },
    { returnDocument: 'after' }
  );

  if (!updatedBooking) {
    const latestBooking = await Booking.findById(booking._id);
    if (!latestBooking) {
      return { booking: null, status: 'unrecoverable' };
    }
    if (latestBooking.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
      const discrepancy = await recordPaymentDiscrepancy({
        booking: latestBooking,
        session,
        eventId,
        reason: 'refunded_booking_conflict',
        details: `Concurrent payment arrived for refunded booking ${latestBooking._id}.`,
      });
      return { booking: latestBooking, status: 'refunded_conflict', discrepancy };
    }
    if (
      latestBooking.paymentStatus === PAYMENT_STATUSES.PAID &&
      latestBooking.stripeCheckoutSessionId &&
      latestBooking.stripeCheckoutSessionId !== sessionId
    ) {
      const discrepancy = await recordPaymentDiscrepancy({
        booking: latestBooking,
        session,
        eventId,
        reason: 'duplicate_payment_conflict',
        details: `Concurrent paid session ${sessionId} conflicted with ${latestBooking.stripeCheckoutSessionId}.`,
      });
      return { booking: latestBooking, status: 'duplicate_payment_conflict', discrepancy };
    }
    enqueueBookingConfirmationEmail(latestBooking).catch(() => {});
    return { booking: latestBooking, status: 'already_paid' };
  }

  console.log(
    `[Stripe Fulfillment] Booking ${updatedBooking._id} confirmed PAID for user ${bookingUserId}.`
  );

  // Enqueue confirmation email durably; failure here never invalidates the confirmed payment
  enqueueBookingConfirmationEmail(updatedBooking).catch(err => {
    console.warn('[Stripe Fulfillment] Confirmation email enqueue notice:', err.message);
  });

  return { booking: updatedBooking, status: 'paid' };
}

/**
 * Marks a pending booking as `failed` or `expired` strictly when it is still `pending`
 * and belongs to the matching `session.id`. Never overwrites `paid` or `refunded`.
 */
async function transitionPendingSessionState(session, targetStatus) {
  if (!session?.id) return { booking: null, status: 'invalid_session' };
  if (![PAYMENT_STATUSES.FAILED, PAYMENT_STATUSES.EXPIRED].includes(targetStatus)) {
    throw new Error(`Unsupported pending transition target status: ${targetStatus}`);
  }

  const bookingId = session.metadata?.bookingId;
  const filter = {
    paymentStatus: PAYMENT_STATUSES.PENDING,
    stripeCheckoutSessionId: session.id,
  };
  if (bookingId && mongoose.Types.ObjectId.isValid(bookingId)) {
    filter._id = bookingId;
  }

  const updated = await Booking.findOneAndUpdate(
    filter,
    {
      $set: {
        paid: false,
        paymentStatus: targetStatus,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    const existing = await locateBookingForSession(session);
    return { booking: existing, status: 'ignored_stale' };
  }

  return { booking: updated, status: targetStatus };
}

module.exports = {
  locateBookingForSession,
  fulfillBooking,
  transitionPendingSessionState,
};
