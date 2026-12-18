const mongoose = require('mongoose');
const Booking = require('../../models/bookingModel');
const Tour = require('../../models/tourModel');
const PaymentDiscrepancy = require('../../models/paymentDiscrepancyModel');
const AppError = require('../../utils/appError');
const { getStripeInstance, paiseToRupees } = require('../../utils/stripe');
const { enqueueBookingRefundEmail } = require('../email/emailOutbox.service');
const {
  PAYMENT_STATUSES,
  extractId,
  computeExpectedAmountMinor,
  verifyRefundIntegrity,
  recordPaymentDiscrepancy,
} = require('./paymentStateService');

const TRANSIENT_NETWORK_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'ESOCKETTIMEDOUT',
  'EAI_AGAIN',
]);

function isValidObjectId(id) {
  return Boolean(id && /^[a-f\d]{24}$/i.test(String(id)) && mongoose.Types.ObjectId.isValid(id));
}

function isTransientStripeError(err) {
  if (!err) return false;
  if (TRANSIENT_NETWORK_CODES.has(err.code)) return true;
  if (err.type === 'StripeConnectionError' || err.type === 'StripeAPIError') return true;
  return typeof err.statusCode === 'number' && err.statusCode >= 500;
}

function sanitizeReason(rawReason, fallback = 'Booking cancellation and full refund') {
  if (typeof rawReason !== 'string') return fallback;
  const trimmed = rawReason.trim();
  return trimmed ? trimmed.slice(0, 450) : fallback;
}

function normalizeStripeRefundReason(reason) {
  const lower = String(reason || '').toLowerCase();
  if (lower.includes('duplicate')) return 'duplicate';
  if (lower.includes('fraud')) return 'fraudulent';
  return 'requested_by_customer';
}

function formatRefundPayload({ booking, status, message, recovered = false, replayed = false }) {
  return {
    statusCode: status === PAYMENT_STATUSES.REFUND_PENDING ? 202 : 200,
    payload: {
      status: 'success',
      message,
      recovered,
      replayed,
      data: {
        status,
        bookingStatus: booking.bookingStatus,
        refundStatus: booking.refundStatus,
        stripeRefundId: booking.stripeRefundId || null,
        refundAmount: booking.refundAmount ?? booking.totalPrice ?? booking.price,
        refundCurrency: booking.refundCurrency || booking.currency || 'inr',
        refundInitiatedAt: booking.refundInitiatedAt || null,
        refundedAt: booking.refundedAt || null,
        refundFailureReason: booking.refundFailureReason || null,
        capacityRestored: Boolean(booking.capacityRestored),
        data: booking,
      },
    },
  };
}

/**
 * Evaluates tour & ownership eligibility according to the private-group cancellation policy:
 * - Only booking owner or administrator may initiate cancellation/refund.
 * - Cannot self-cancel once all scheduled departure windows + tour duration have completed (unless admin).
 */
async function evaluateCancellationEligibility({ booking, actor }) {
  const ownerId = extractId(booking.user);
  const isOwner = Boolean(ownerId && actor?.id && ownerId === actor.id);
  const isAdmin = actor?.role === 'admin';

  if (!isOwner && !isAdmin) {
    throw new AppError('You do not have permission to cancel or refund this booking.', 403);
  }

  if (isAdmin) return { isOwner, isAdmin };

  const tourId = extractId(booking.tour);
  const tour =
    booking.tour && typeof booking.tour === 'object' && Array.isArray(booking.tour.startDates)
      ? booking.tour
      : tourId
        ? await Tour.findById(tourId).select('startDates duration maxGroupSize name')
        : null;

  if (tour && Array.isArray(tour.startDates) && tour.startDates.length > 0) {
    const durationMs = Math.max(1, Number(tour.duration || 1)) * 24 * 60 * 60 * 1000;
    const hasOpenOrFutureDeparture = tour.startDates.some(
      dateVal => new Date(dateVal).getTime() + durationMs > Date.now()
    );
    if (!hasOpenOrFutureDeparture) {
      throw new AppError(
        'Cancellation window has closed because this tour departure has already concluded.',
        400
      );
    }
  }

  return { isOwner, isAdmin };
}

/**
 * Resolves the authoritative Stripe PaymentIntent ID for a paid booking, recovering from the
 * Checkout Session when legacy or partial records omit `stripePaymentIntentId`.
 */
async function resolvePaymentIntentId({ stripe, booking }) {
  if (booking.stripePaymentIntentId) {
    return booking.stripePaymentIntentId;
  }

  if (!booking.stripeCheckoutSessionId) {
    return null;
  }

  const session = await stripe.checkout.sessions.retrieve(booking.stripeCheckoutSessionId);
  const piId =
    typeof session?.payment_intent === 'string'
      ? session.payment_intent
      : session?.payment_intent?.id || null;

  if (piId) {
    await Booking.updateOne(
      {
        _id: booking._id,
        $or: [
          { stripePaymentIntentId: { $in: [null, ''] } },
          { stripePaymentIntentId: { $exists: false } },
        ],
      },
      { $set: { stripePaymentIntentId: piId } }
    );
    booking.stripePaymentIntentId = piId;
  }

  return piId;
}

/**
 * Atomically finalizes booking cancellation / private-group reservation capacity release
 * strictly once upon confirmed Stripe refund completion.
 * Because TourTravel operates private group bookings (`maxGroupSize` per individual booking),
 * `capacityRestored` ensures reservation release and active booking revocation happen exactly once
 * and are never triggered during `refund_pending` or `refund_failed`.
 */
async function restoreBookingCapacityOnce(bookingId, cancelledAt = new Date()) {
  if (!bookingId) return null;
  return await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      paymentStatus: PAYMENT_STATUSES.REFUNDED,
      capacityRestored: { $ne: true },
    },
    {
      $set: {
        capacityRestored: true,
        capacityRestoredAt: new Date(),
        bookingStatus: 'cancelled',
        cancelledAt,
      },
    },
    { returnDocument: 'after' }
  );
}

/**
 * Atomically transitions an eligible booking (`paid` | `refund_pending` | `refund_failed`)
 * to terminal `refunded`, releases reservation capacity once, resolves open discrepancies,
 * and enqueues an idempotent refund confirmation email.
 */
async function completeBookingRefund({
  booking,
  refund,
  reason = null,
  actorId = null,
  eventId = null,
}) {
  if (!booking || !refund) {
    throw new Error('Booking and Stripe refund object are required to complete refund.');
  }

  if (booking.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
    const existingIsSyntheticChargeRef =
      booking.stripeRefundId && booking.stripeRefundId.startsWith('re_chg_');
    if (
      booking.stripeRefundId &&
      !existingIsSyntheticChargeRef &&
      booking.stripeRefundId !== refund.id
    ) {
      const discrepancy = await recordPaymentDiscrepancy({
        booking,
        eventId,
        reason: 'refund_state_conflict',
        expectedAmountMinor: booking.refundAmountMinor,
        actualAmountMinor: refund.amount,
        expectedCurrency: booking.refundCurrency || booking.currency,
        actualCurrency: refund.currency,
        details: `Booking ${booking._id} already settled refund ${booking.stripeRefundId}, received distinct Stripe refund ${refund.id}.`,
      });
      return { booking, status: 'refund_conflict', discrepancy };
    }
    if (existingIsSyntheticChargeRef && refund.id && !refund.id.startsWith('re_chg_')) {
      await Booking.updateOne({ _id: booking._id }, { $set: { stripeRefundId: refund.id } });
    }

    await restoreBookingCapacityOnce(booking._id, booking.cancelledAt || booking.refundedAt);
    const refreshed = await Booking.findById(booking._id);
    enqueueBookingRefundEmail(refreshed).catch(() => {});
    return { booking: refreshed || booking, status: 'already_refunded' };
  }

  const integrity = verifyRefundIntegrity({ booking, refund });
  if (!integrity.valid) {
    const discrepancy = await recordPaymentDiscrepancy({
      booking,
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

  const completedAt = refund.created ? new Date(refund.created * 1000) : new Date();
  const safeReason = sanitizeReason(
    reason || refund.metadata?.reason || booking.refundReason || booking.cancellationReason
  );

  const updated = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      paymentStatus: {
        $in: [
          PAYMENT_STATUSES.PAID,
          PAYMENT_STATUSES.REFUND_PENDING,
          PAYMENT_STATUSES.REFUND_FAILED,
        ],
      },
      $or: [
        { stripeRefundId: refund.id },
        { stripeRefundId: { $in: [null, ''] } },
        { stripeRefundId: { $exists: false } },
      ],
    },
    {
      $set: {
        paid: false,
        paymentStatus: PAYMENT_STATUSES.REFUNDED,
        bookingStatus: 'cancelled',
        refundStatus: 'succeeded',
        stripeRefundId: refund.id,
        refundAmount: paiseToRupees(refund.amount),
        refundAmountMinor: refund.amount,
        refundCurrency: (refund.currency || booking.currency || 'inr').toLowerCase(),
        refundReason: safeReason,
        cancellationReason: safeReason,
        refundInitiatedAt: booking.refundInitiatedAt || completedAt,
        refundedAt: completedAt,
        cancelledAt: booking.cancelledAt || completedAt,
        refundFailedAt: null,
        refundFailureReason: null,
        lastPaymentError: null,
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    const latest = await Booking.findById(booking._id);
    if (latest?.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
      await restoreBookingCapacityOnce(latest._id, latest.cancelledAt || latest.refundedAt);
      const populatedLatest = await Booking.findById(latest._id);
      enqueueBookingRefundEmail(populatedLatest).catch(() => {});
      return { booking: populatedLatest || latest, status: 'already_refunded' };
    }
    return { booking: latest || booking, status: 'ignored_stale' };
  }

  await restoreBookingCapacityOnce(updated._id, updated.cancelledAt || completedAt);

  await PaymentDiscrepancy.updateMany(
    { booking: updated._id, status: 'open' },
    {
      $set: {
        status: 'resolved',
        resolvedAt: new Date(),
        ...(actorId && isValidObjectId(actorId) ? { resolvedBy: actorId } : {}),
        resolutionNote: `Resolved upon confirmed Stripe refund ${refund.id}.`,
      },
    }
  );
  await Booking.updateOne({ _id: updated._id }, { $set: { hasPaymentDiscrepancy: false } });

  const populatedUpdated = await Booking.findById(updated._id);
  enqueueBookingRefundEmail(populatedUpdated).catch(err => {
    console.warn('[Stripe Refund] Confirmation email enqueue notice:', err.message);
  });

  return { booking: populatedUpdated || updated, status: 'refunded' };
}

/**
 * Transitions `paid` | `refund_pending` -> `refund_failed` WITHOUT corrupting `paid` or capacity.
 * Terminal `refunded` bookings are never overwritten.
 */
async function markBookingRefundFailed({ bookingId, refundId = null, reason }) {
  const safeReason = sanitizeReason(reason, 'Stripe refund failed');
  const updated = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      paymentStatus: { $in: [PAYMENT_STATUSES.PAID, PAYMENT_STATUSES.REFUND_PENDING] },
    },
    {
      $set: {
        paid: true,
        paymentStatus: PAYMENT_STATUSES.REFUND_FAILED,
        bookingStatus: 'confirmed',
        refundStatus: 'failed',
        ...(refundId ? { stripeRefundId: refundId } : {}),
        refundFailedAt: new Date(),
        refundFailureReason: safeReason,
        lastPaymentError: safeReason,
        capacityRestored: false,
      },
    },
    { returnDocument: 'after' }
  );

  return updated ? await Booking.findById(updated._id) : null;
}

/**
 * Synchronizes local `refund_pending` / `refund_failed` booking state against Stripe's authoritative refund objects.
 * Recovers bookings cleanly when Stripe created a refund before a database update failure.
 */
async function reconcileRefundState({ booking, stripe, actorId = null }) {
  if (!booking) return { booking: null, status: 'missing' };

  if (booking.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
    await restoreBookingCapacityOnce(booking._id, booking.cancelledAt || booking.refundedAt);
    const refreshed = await Booking.findById(booking._id);
    return { booking: refreshed || booking, status: 'already_refunded' };
  }

  let matchedRefund = null;

  if (booking.stripeRefundId) {
    try {
      matchedRefund = await stripe.refunds.retrieve(booking.stripeRefundId);
    } catch {
      matchedRefund = null;
    }
  }

  const paymentIntentId =
    booking.stripePaymentIntentId || (await resolvePaymentIntentId({ stripe, booking }));
  if (!matchedRefund && paymentIntentId && typeof stripe.refunds?.list === 'function') {
    const listed = await stripe.refunds.list({ payment_intent: paymentIntentId, limit: 10 });
    const items = Array.isArray(listed?.data) ? listed.data : [];
    const bookingIdStr = booking._id.toString();

    matchedRefund =
      items.find(
        r =>
          (booking.refundIdempotencyKey &&
            r.metadata?.refundIdempotencyKey === booking.refundIdempotencyKey) ||
          r.metadata?.bookingId === bookingIdStr
      ) ||
      items.find(r => r.status === 'succeeded') ||
      items[0] ||
      null;
  }

  if (!matchedRefund) {
    return { booking, status: booking.paymentStatus };
  }

  if (matchedRefund.status === 'succeeded') {
    return await completeBookingRefund({
      booking,
      refund: matchedRefund,
      actorId,
    });
  }

  if (matchedRefund.status === 'failed' || matchedRefund.status === 'canceled') {
    const failedBooking = await markBookingRefundFailed({
      bookingId: booking._id,
      refundId: matchedRefund.id,
      reason: matchedRefund.failure_reason || `Stripe refund ${matchedRefund.status}`,
    });
    return { booking: failedBooking || booking, status: PAYMENT_STATUSES.REFUND_FAILED };
  }

  // Still pending settlement on Stripe: ensure stripeRefundId is persisted cleanly
  const synced = await Booking.findOneAndUpdate(
    { _id: booking._id, paymentStatus: PAYMENT_STATUSES.REFUND_PENDING },
    {
      $set: {
        stripeRefundId: matchedRefund.id,
        refundStatus: matchedRefund.status || 'pending',
        refundAmount: paiseToRupees(matchedRefund.amount),
        refundAmountMinor: matchedRefund.amount,
        refundCurrency: (matchedRefund.currency || booking.currency || 'inr').toLowerCase(),
      },
    },
    { returnDocument: 'after' }
  );
  const latest = synced ? await Booking.findById(synced._id) : await Booking.findById(booking._id);
  return { booking: latest || booking, status: PAYMENT_STATUSES.REFUND_PENDING };
}

/**
 * Initiates a full Stripe refund atomically and idempotently for an eligible booking.
 * - Derives refund amount solely from trusted DB records.
 * - Prevents duplicate/concurrent refunds using atomic claim transitions + Stripe idempotency keys.
 * - Preserves `refund_pending` recovery state if Stripe succeeds and DB update is interrupted.
 */
async function requestBookingRefund({ bookingId, actor, reason }) {
  if (!isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking identifier.', 400);
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('No booking found with that ID.', 404);
  }

  await evaluateCancellationEligibility({ booking, actor });

  if (booking.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
    throw new AppError('This booking has already been refunded.', 409);
  }

  const stripe = getStripeInstance();

  if (booking.paymentStatus === PAYMENT_STATUSES.REFUND_PENDING) {
    const initiatedAgeMs = booking.refundInitiatedAt
      ? Date.now() - new Date(booking.refundInitiatedAt).getTime()
      : Infinity;
    if (!booking.stripeRefundId && initiatedAgeMs < 1500) {
      await new Promise(resolve => setTimeout(resolve, 400));
    }

    const freshPending = await Booking.findById(bookingId);
    if (freshPending?.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
      throw new AppError('This booking has already been refunded.', 409);
    }

    const recovered = await reconcileRefundState({
      booking: freshPending || booking,
      stripe,
      actorId: actor?.id,
    });
    if (recovered.status === 'refunded' || recovered.status === 'already_refunded') {
      return formatRefundPayload({
        booking: recovered.booking,
        status: PAYMENT_STATUSES.REFUNDED,
        message: 'Refund confirmed and finalized from Stripe.',
        recovered: true,
        replayed: true,
      });
    }
    if (recovered.status === PAYMENT_STATUSES.REFUND_PENDING) {
      return formatRefundPayload({
        booking: recovered.booking,
        status: PAYMENT_STATUSES.REFUND_PENDING,
        message: 'A refund for this booking is already in progress with Stripe.',
        replayed: true,
      });
    }
  } else if (
    ![PAYMENT_STATUSES.PAID, PAYMENT_STATUSES.REFUND_FAILED].includes(booking.paymentStatus)
  ) {
    throw new AppError(
      `Only paid or refund-failed bookings can be refunded (current status: ${booking.paymentStatus}).`,
      400
    );
  }

  // Validate trusted backend price & currency BEFORE mutating DB or calling Stripe
  const expectedAmount = computeExpectedAmountMinor({ booking });
  if (!expectedAmount.valid) {
    throw new AppError(expectedAmount.details, 400);
  }

  const paymentIntentId = await resolvePaymentIntentId({ stripe, booking });
  if (!paymentIntentId) {
    throw new AppError(
      'Cannot refund this booking because no verified Stripe PaymentIntent is associated with it.',
      400
    );
  }

  // Guard against exceeding original captured PaymentIntent amount when PaymentIntents API is active
  if (typeof stripe.paymentIntents?.retrieve === 'function') {
    let pi;
    try {
      pi = await stripe.paymentIntents.retrieve(paymentIntentId);
    } catch (piErr) {
      if (isTransientStripeError(piErr)) {
        throw new AppError(
          `Temporary payment gateway error while verifying PaymentIntent: ${piErr.message}`,
          504
        );
      }
      throw new AppError(`Unable to verify Stripe payment record: ${piErr.message}`, 400);
    }

    const capturedMinor =
      Number.isInteger(pi?.amount_received) && pi.amount_received > 0
        ? pi.amount_received
        : pi?.amount;
    if (Number.isInteger(capturedMinor) && expectedAmount.minor > capturedMinor) {
      await recordPaymentDiscrepancy({
        booking,
        reason: 'refund_amount_mismatch',
        expectedAmountMinor: capturedMinor,
        actualAmountMinor: expectedAmount.minor,
        expectedCurrency: booking.currency || 'inr',
        actualCurrency: pi?.currency || booking.currency,
        details: `Blocked refund: computed booking total (${expectedAmount.minor}) exceeds PaymentIntent captured amount (${capturedMinor}).`,
      });
      throw new AppError(
        'Refund blocked because booking amount exceeds original captured Stripe charge.',
        409
      );
    }
  }

  const safeReason = sanitizeReason(reason, 'Customer requested cancellation and refund');
  const nextAttempt = (booking.refundAttemptCount || 0) + 1;
  const deterministicIdemKey = `refund_${booking._id.toString()}_a${nextAttempt}`;
  const initiatedAt = new Date();

  // Atomically claim `paid` | `refund_failed` -> `refund_pending` BEFORE calling Stripe
  const claimed = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      paymentStatus: { $in: [PAYMENT_STATUSES.PAID, PAYMENT_STATUSES.REFUND_FAILED] },
    },
    {
      $set: {
        paymentStatus: PAYMENT_STATUSES.REFUND_PENDING,
        refundStatus: 'pending',
        refundIdempotencyKey: deterministicIdemKey,
        refundAttemptCount: nextAttempt,
        refundAmount: expectedAmount.rupees,
        refundAmountMinor: expectedAmount.minor,
        refundCurrency: (booking.currency || 'inr').toLowerCase(),
        refundReason: safeReason,
        cancellationReason: safeReason,
        refundInitiatedAt: initiatedAt,
        refundInitiatedBy: actor?.id,
        refundFailedAt: null,
        refundFailureReason: null,
        stripeRefundId: null,
      },
    },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    // Concurrent caller won the atomic claim milliseconds earlier: wait briefly for settlement
    for (let i = 0; i < 4; i += 1) {
      await new Promise(resolve => setTimeout(resolve, 200));
      const probe = await Booking.findById(booking._id)
        .setOptions({ skipPopulate: true })
        .select('paymentStatus');
      if (probe && probe.paymentStatus !== PAYMENT_STATUSES.REFUND_PENDING) break;
    }

    const latest = await Booking.findById(booking._id);
    if (!latest) throw new AppError('No booking found with that ID.', 404);

    if (latest.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
      throw new AppError('This booking has already been refunded.', 409);
    }
    if (latest.paymentStatus === PAYMENT_STATUSES.REFUND_PENDING) {
      const recovered = await reconcileRefundState({ booking: latest, stripe, actorId: actor?.id });
      if (recovered.status === 'refunded' || recovered.status === 'already_refunded') {
        throw new AppError('This booking has already been refunded.', 409);
      }
      return formatRefundPayload({
        booking: recovered.booking,
        status: PAYMENT_STATUSES.REFUND_PENDING,
        message: 'Refund request is already being processed with Stripe.',
        replayed: true,
      });
    }
    throw new AppError(
      `Booking payment state changed concurrently (${latest.paymentStatus}). Please retry.`,
      409
    );
  }

  let refund;
  try {
    refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        amount: expectedAmount.minor,
        reason: normalizeStripeRefundReason(safeReason),
        metadata: {
          bookingId: booking._id.toString(),
          userId: extractId(booking.user) || '',
          tourId: extractId(booking.tour) || '',
          refundIdempotencyKey: deterministicIdemKey,
          initiatedBy: actor?.id || '',
          reason: safeReason,
        },
      },
      { idempotencyKey: deterministicIdemKey }
    );
  } catch (stripeErr) {
    // Reconcile automatically if Stripe already refunded this PaymentIntent earlier
    if (stripeErr?.code === 'charge_already_refunded') {
      const recovered = await reconcileRefundState({
        booking: claimed,
        stripe,
        actorId: actor?.id,
      });
      if (recovered.status === 'refunded' || recovered.status === 'already_refunded') {
        return formatRefundPayload({
          booking: recovered.booking,
          status: PAYMENT_STATUSES.REFUNDED,
          message: 'Refund synchronized from existing completed Stripe refund.',
          recovered: true,
        });
      }
    }

    if (isTransientStripeError(stripeErr)) {
      // Preserve `refund_pending` + `refundIdempotencyKey` so webhook/reconcile/retry recovers safely
      await Booking.updateOne(
        { _id: booking._id, paymentStatus: PAYMENT_STATUSES.REFUND_PENDING },
        { $set: { lastPaymentError: stripeErr.message } }
      ).catch(() => {});
      throw new AppError(
        'Stripe timed out while creating the refund. The attempt is preserved in pending state and will automatically synchronize cleanly.',
        504
      );
    }

    // Definite Stripe rejection: mark `refund_failed` WITHOUT corrupting `paid` or capacity
    await markBookingRefundFailed({
      bookingId: booking._id,
      reason: stripeErr.message,
    });

    throw new AppError(`Stripe refund failed: ${stripeErr.message}`, 502);
  }

  if (refund.status === 'succeeded') {
    const completed = await completeBookingRefund({
      booking: claimed,
      refund,
      reason: safeReason,
      actorId: actor?.id,
    });

    if (['discrepancy', 'refund_conflict'].includes(completed.status)) {
      throw new AppError(
        completed.discrepancy?.details ||
          'Refund discrepancy detected. Flagged for administrative reconciliation.',
        409
      );
    }

    return formatRefundPayload({
      booking: completed.booking,
      status: PAYMENT_STATUSES.REFUNDED,
      message: 'Full Stripe refund confirmed and booking cancelled.',
    });
  }

  if (refund.status === 'failed' || refund.status === 'canceled') {
    await markBookingRefundFailed({
      bookingId: booking._id,
      refundId: refund.id,
      reason: refund.failure_reason || `Stripe refund returned status "${refund.status}".`,
    });
    throw new AppError(
      `Stripe refund did not succeed (${refund.failure_reason || refund.status}).`,
      502
    );
  }

  // Asynchronous Stripe refund (`pending` / `requires_action`): store refund ID, do NOT mark refunded yet
  await Booking.findOneAndUpdate(
    { _id: booking._id, paymentStatus: PAYMENT_STATUSES.REFUND_PENDING },
    {
      $set: {
        stripeRefundId: refund.id,
        refundStatus: refund.status || 'pending',
        refundAmount: paiseToRupees(refund.amount),
        refundAmountMinor: refund.amount,
        refundCurrency: (refund.currency || booking.currency || 'inr').toLowerCase(),
      },
    }
  );
  const pendingBooking = await Booking.findById(booking._id);

  return formatRefundPayload({
    booking: pendingBooking,
    status: PAYMENT_STATUSES.REFUND_PENDING,
    message:
      'Refund submitted to Stripe and awaiting final confirmation webhook. Your reservation remains protected until settled.',
  });
}

/**
 * Integrates refunds cleanly into booking cancellation:
 * - Unpaid pending bookings expire their open Stripe session and cancel without refund.
 * - Paid / refund-failed / refund-pending bookings run through the Stripe refund workflow.
 */
async function cancelAndRefundBooking({ bookingId, actor, reason }) {
  if (!isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking identifier.', 400);
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('No booking found with that ID.', 404);
  }

  await evaluateCancellationEligibility({ booking, actor });

  if (
    [
      PAYMENT_STATUSES.PAID,
      PAYMENT_STATUSES.REFUND_PENDING,
      PAYMENT_STATUSES.REFUND_FAILED,
      PAYMENT_STATUSES.REFUNDED,
    ].includes(booking.paymentStatus)
  ) {
    return await requestBookingRefund({ bookingId, actor, reason });
  }

  const safeReason = sanitizeReason(reason, 'Cancelled before payment completion');
  if (booking.stripeCheckoutSessionId && booking.paymentStatus === PAYMENT_STATUSES.PENDING) {
    try {
      const stripe = getStripeInstance();
      const session = await stripe.checkout.sessions.retrieve(booking.stripeCheckoutSessionId);
      if (session?.payment_status === 'paid') {
        throw new AppError(
          'Payment was just completed on Stripe. Please refresh and request a refund instead.',
          409
        );
      }
      if (session?.status === 'open') {
        await stripe.checkout.sessions.expire(booking.stripeCheckoutSessionId);
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  const updated = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      paymentStatus: {
        $in: [PAYMENT_STATUSES.PENDING, PAYMENT_STATUSES.FAILED, PAYMENT_STATUSES.EXPIRED],
      },
    },
    {
      $set: {
        paid: false,
        paymentStatus: PAYMENT_STATUSES.EXPIRED,
        bookingStatus: 'cancelled',
        cancelledAt: new Date(),
        cancellationReason: safeReason,
      },
    },
    { returnDocument: 'after' }
  );

  const finalDoc = updated
    ? await Booking.findById(updated._id)
    : await Booking.findById(booking._id);
  return {
    statusCode: 200,
    payload: {
      status: 'success',
      message: 'Pending unpaid booking cancelled.',
      data: {
        status: finalDoc.paymentStatus,
        bookingStatus: finalDoc.bookingStatus,
        data: finalDoc,
      },
    },
  };
}

/**
 * Resolves booking + normalized Stripe Refund object from webhook payloads:
 * - `refund.created`
 * - `refund.updated`
 * - `charge.refund.updated`
 * - `charge.refunded`
 */
async function handleRefundWebhookEvent({ eventType, payloadObject, eventId }) {
  if (!payloadObject) {
    return { booking: null, status: 'ignored' };
  }

  let refundObj = null;
  let paymentIntentId = null;

  if (eventType === 'charge.refunded') {
    paymentIntentId =
      typeof payloadObject.payment_intent === 'string'
        ? payloadObject.payment_intent
        : payloadObject.payment_intent?.id || null;

    const refundsData = Array.isArray(payloadObject.refunds?.data)
      ? payloadObject.refunds.data
      : [];
    refundObj =
      refundsData.find(r => r.status === 'succeeded') ||
      refundsData.find(r => r.status === 'pending') ||
      refundsData[0] ||
      null;

    if (!refundObj && paymentIntentId) {
      try {
        const stripe = getStripeInstance();
        if (typeof stripe.refunds?.list === 'function') {
          const listed = await stripe.refunds.list({ payment_intent: paymentIntentId, limit: 5 });
          const listedData = Array.isArray(listed?.data) ? listed.data : [];
          refundObj =
            listedData.find(r => r.status === 'succeeded') ||
            listedData.find(r => r.status === 'pending') ||
            listedData[0] ||
            null;
        }
      } catch {
        refundObj = null;
      }
    }

    if (!refundObj) {
      refundObj = {
        id: `re_chg_${payloadObject.id}`,
        amount: payloadObject.amount_refunded ?? payloadObject.amount,
        currency: payloadObject.currency,
        status: payloadObject.refunded ? 'succeeded' : 'pending',
        created: payloadObject.created,
        metadata: payloadObject.metadata || {},
      };
    }
  } else {
    refundObj = payloadObject;
    paymentIntentId =
      typeof payloadObject.payment_intent === 'string'
        ? payloadObject.payment_intent
        : payloadObject.payment_intent?.id || null;
  }

  const metaBookingId = refundObj?.metadata?.bookingId;
  let booking = null;

  if (metaBookingId && isValidObjectId(metaBookingId)) {
    booking = await Booking.findById(metaBookingId);
  }
  if (!booking && refundObj?.id) {
    booking = await Booking.findOne({ stripeRefundId: refundObj.id });
  }
  if (!booking && paymentIntentId) {
    booking = await Booking.findOne({ stripePaymentIntentId: paymentIntentId });
  }

  if (!booking) {
    await recordPaymentDiscrepancy({
      eventId,
      reason: 'unmapped_refund_event',
      actualAmountMinor: refundObj?.amount,
      actualCurrency: refundObj?.currency,
      details: `Received Stripe ${eventType} (${refundObj?.id || 'unknown'}) for unmapped PaymentIntent ${paymentIntentId || 'none'}.`,
    });
    return { booking: null, status: 'unmapped_refund' };
  }

  const refundStatus = String(refundObj?.status || '').toLowerCase();

  // Terminal guard: already refunded bookings ignore out-of-order pending or stale failure events
  if (booking.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
    if (refundStatus === 'succeeded') {
      return await completeBookingRefund({ booking, refund: refundObj, eventId });
    }
    return { booking, status: 'ignored_stale' };
  }

  if (refundStatus === 'succeeded') {
    return await completeBookingRefund({
      booking,
      refund: refundObj,
      eventId,
    });
  }

  if (refundStatus === 'failed' || refundStatus === 'canceled') {
    // Ignore failure webhooks belonging to superseded older failed refund IDs if booking moved on
    if (
      booking.stripeRefundId &&
      refundObj.id &&
      booking.stripeRefundId !== refundObj.id &&
      booking.paymentStatus === PAYMENT_STATUSES.REFUND_PENDING
    ) {
      return { booking, status: 'ignored_stale' };
    }

    const failedDoc = await markBookingRefundFailed({
      bookingId: booking._id,
      refundId: refundObj?.id,
      reason: refundObj?.failure_reason || `Stripe webhook reported refund ${refundStatus}`,
    });
    return { booking: failedDoc || booking, status: PAYMENT_STATUSES.REFUND_FAILED };
  }

  if (refundStatus === 'pending' || refundStatus === 'requires_action') {
    const synced = await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        paymentStatus: { $in: [PAYMENT_STATUSES.PAID, PAYMENT_STATUSES.REFUND_PENDING] },
      },
      {
        $set: {
          paymentStatus: PAYMENT_STATUSES.REFUND_PENDING,
          refundStatus: refundStatus,
          ...(refundObj.id ? { stripeRefundId: refundObj.id } : {}),
          refundInitiatedAt: booking.refundInitiatedAt || new Date(),
        },
      },
      { returnDocument: 'after' }
    );
    return {
      booking: synced || booking,
      status: synced ? PAYMENT_STATUSES.REFUND_PENDING : 'ignored_stale',
    };
  }

  return { booking, status: 'ignored' };
}

module.exports = {
  evaluateCancellationEligibility,
  resolvePaymentIntentId,
  restoreBookingCapacityOnce,
  completeBookingRefund,
  markBookingRefundFailed,
  reconcileRefundState,
  requestBookingRefund,
  cancelAndRefundBooking,
  handleRefundWebhookEvent,
};
