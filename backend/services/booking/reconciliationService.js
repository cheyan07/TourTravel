const mongoose = require('mongoose');
const Booking = require('../../models/bookingModel');
const PaymentDiscrepancy = require('../../models/paymentDiscrepancyModel');
const AppError = require('../../utils/appError');
const { getStripeInstance } = require('../../utils/stripe');
const {
  fulfillBooking,
  locateBookingForSession,
  transitionPendingSessionState,
} = require('./fulfillmentService');
const { PAYMENT_STATUSES, extractId } = require('./paymentStateService');
const { reconcileRefundState, requestBookingRefund } = require('./refundService');

const PROTECTED_BOOKING_FIELDS = [
  'price',
  'pricePerPerson',
  'totalPrice',
  'currency',
  'paid',
  'paymentStatus',
  'paidAt',
  'refundedAt',
  'refundInitiatedAt',
  'refundFailedAt',
  'refundReason',
  'refundFailureReason',
  'stripeRefundId',
  'refundStatus',
  'refundAmount',
  'refundAmountMinor',
  'refundCurrency',
  'refundIdempotencyKey',
  'refundAttemptCount',
  'refundInitiatedBy',
  'bookingStatus',
  'cancelledAt',
  'cancellationReason',
  'capacityRestored',
  'capacityRestoredAt',
  'supersededAt',
  'stripeCheckoutSessionId',
  'stripePaymentIntentId',
  'idempotencyKey',
  'requestHash',
  'stripeIdempotencyKey',
  'hasPaymentDiscrepancy',
  'lastPaymentError',
  'user',
  'tour',
  'numberOfTravelers',
];

function isValidObjectId(id) {
  return Boolean(id && /^[a-f\d]{24}$/i.test(String(id)) && mongoose.Types.ObjectId.isValid(id));
}

function isSessionOwner({ booking, session, user }) {
  if (user.role === 'admin') return true;
  if (booking) {
    return extractId(booking.user) === user.id;
  }
  const metaUserId = session?.metadata?.userId;
  const sessionEmail = session?.customer_email;
  return Boolean(
    (metaUserId && metaUserId === user.id) ||
    (sessionEmail && user.email && sessionEmail.toLowerCase() === user.email.toLowerCase())
  );
}

/**
 * POST /api/v1/bookings/verify-session
 * Verifies a Stripe checkout session directly with Stripe and fulfills if valid.
 */
async function verifyCheckoutSession({ sessionId, user }) {
  if (!sessionId || typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
    throw new AppError('Please provide a valid Stripe checkout session ID.', 400);
  }

  const stripe = getStripeInstance();
  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    throw new AppError(`Stripe session retrieval error: ${err.message}`, 404);
  }

  const booking = await locateBookingForSession(session);
  if (!isSessionOwner({ booking, session, user })) {
    throw new AppError('You do not have permission to verify this checkout session.', 403);
  }

  if (session.payment_status === 'paid') {
    const result = await fulfillBooking(session, {
      expectedUserId: user.role === 'admin' ? null : user.id,
    });

    if (
      ['discrepancy', 'duplicate_payment_conflict', 'refunded_conflict', 'unrecoverable'].includes(
        result.status
      )
    ) {
      return {
        statusCode: 409,
        payload: {
          status: 'fail',
          message:
            result.discrepancy?.details ||
            'Payment discrepancy detected during verification. Please contact support for reconciliation.',
          data: {
            status: result.status,
            paid: false,
            discrepancy: result.discrepancy || null,
            booking: result.booking || null,
          },
        },
      };
    }

    const populatedBooking = result.booking ? await Booking.findById(result.booking._id) : null;
    return {
      statusCode: 200,
      payload: {
        status: 'success',
        data: {
          status: 'paid',
          paid: true,
          booking: populatedBooking,
        },
      },
    };
  }

  if (session.status === 'expired') {
    await transitionPendingSessionState(session, PAYMENT_STATUSES.EXPIRED);
    return {
      statusCode: 200,
      payload: {
        status: 'success',
        data: { status: 'expired', paid: false, booking: null },
      },
    };
  }

  return {
    statusCode: 200,
    payload: {
      status: 'success',
      data: { status: 'pending', paid: false, booking: null },
    },
  };
}

/**
 * POST /api/v1/bookings/:bookingId/reconcile
 * Explicit reconciliation endpoint for pending or discrepancy-flagged bookings.
 */
async function reconcileBookingById({ bookingId, user }) {
  if (!isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking identifier.', 400);
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('No booking found with that ID.', 404);
  }

  const bookingUserId = extractId(booking.user);
  if (bookingUserId !== user.id && user.role !== 'admin') {
    throw new AppError('You do not have permission to reconcile this booking.', 403);
  }

  const openDiscrepancies = await PaymentDiscrepancy.find({
    booking: booking._id,
    status: 'open',
  }).sort({ createdAt: -1 });

  if (
    [PAYMENT_STATUSES.REFUND_PENDING, PAYMENT_STATUSES.REFUND_FAILED].includes(
      booking.paymentStatus
    )
  ) {
    const stripe = getStripeInstance();
    const synced = await reconcileRefundState({ booking, stripe, actorId: user.id });
    const latestBooking = synced.booking || booking;
    return {
      statusCode: 200,
      payload: {
        status: 'success',
        data: {
          status: latestBooking.paymentStatus,
          paid: latestBooking.paid,
          refundStatus: latestBooking.refundStatus,
          stripeRefundId: latestBooking.stripeRefundId || null,
          hasDiscrepancy: openDiscrepancies.length > 0,
          discrepancies: openDiscrepancies,
          booking: latestBooking,
        },
      },
    };
  }

  if (
    booking.paymentStatus === PAYMENT_STATUSES.PAID ||
    booking.paymentStatus === PAYMENT_STATUSES.REFUNDED
  ) {
    return {
      statusCode: 200,
      payload: {
        status: 'success',
        data: {
          status: booking.paymentStatus,
          paid: booking.paymentStatus === PAYMENT_STATUSES.PAID,
          hasDiscrepancy: openDiscrepancies.length > 0,
          discrepancies: openDiscrepancies,
          booking,
        },
      },
    };
  }

  if (!booking.stripeCheckoutSessionId) {
    return {
      statusCode: 200,
      payload: {
        status: 'success',
        data: {
          status: booking.paymentStatus,
          paid: booking.paid,
          hasDiscrepancy: openDiscrepancies.length > 0,
          discrepancies: openDiscrepancies,
          booking,
        },
      },
    };
  }

  const stripe = getStripeInstance();
  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(booking.stripeCheckoutSessionId);
  } catch (err) {
    throw new AppError(`Unable to retrieve Stripe session: ${err.message}`, 404);
  }

  if (session.payment_status === 'paid') {
    const result = await fulfillBooking(session, {
      expectedUserId: user.role === 'admin' ? null : user.id,
    });

    if (
      ['discrepancy', 'duplicate_payment_conflict', 'refunded_conflict'].includes(result.status)
    ) {
      const updatedDiscrepancies = await PaymentDiscrepancy.find({
        booking: booking._id,
        status: 'open',
      }).sort({ createdAt: -1 });
      return {
        statusCode: 409,
        payload: {
          status: 'fail',
          message:
            result.discrepancy?.details ||
            'Payment discrepancy detected. Booking was not marked paid.',
          data: {
            status: result.status,
            paid: false,
            hasDiscrepancy: true,
            discrepancies: updatedDiscrepancies,
            booking: result.booking || booking,
          },
        },
      };
    }

    const updated = await Booking.findById(result.booking._id);
    return {
      statusCode: 200,
      payload: {
        status: 'success',
        data: {
          status: 'paid',
          paid: true,
          hasDiscrepancy: openDiscrepancies.length > 0,
          discrepancies: openDiscrepancies,
          booking: updated,
        },
      },
    };
  }

  if (session.status === 'expired') {
    const expiredRes = await transitionPendingSessionState(session, PAYMENT_STATUSES.EXPIRED);
    const refreshed = expiredRes.booking ? await Booking.findById(expiredRes.booking._id) : booking;
    return {
      statusCode: 200,
      payload: {
        status: 'success',
        data: {
          status: refreshed.paymentStatus,
          paid: refreshed.paid,
          hasDiscrepancy: openDiscrepancies.length > 0,
          discrepancies: openDiscrepancies,
          booking: refreshed,
        },
      },
    };
  }

  return {
    statusCode: 200,
    payload: {
      status: 'success',
      data: {
        status: booking.paymentStatus,
        paid: booking.paid,
        hasDiscrepancy: openDiscrepancies.length > 0,
        discrepancies: openDiscrepancies,
        booking,
      },
    },
  };
}

/**
 * GET /api/v1/bookings/session-status/:sessionId
 * Strictly READ-ONLY status check; never mutates booking state.
 */
async function getSessionStatusReadOnly({ sessionId, user }) {
  if (!sessionId || typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) {
    throw new AppError('Please provide a valid Stripe checkout session ID.', 400);
  }

  const booking = await Booking.findOne({ stripeCheckoutSessionId: sessionId });
  if (booking) {
    if (extractId(booking.user) !== user.id && user.role !== 'admin') {
      throw new AppError('You do not have permission to inspect this checkout session.', 403);
    }

    if (booking.paymentStatus === PAYMENT_STATUSES.PAID) {
      return {
        status: 'confirmed',
        paid: true,
        paymentStatus: 'paid',
        booking,
      };
    }

    if (
      [PAYMENT_STATUSES.REFUND_PENDING, PAYMENT_STATUSES.REFUND_FAILED].includes(
        booking.paymentStatus
      )
    ) {
      return {
        status: booking.paymentStatus,
        paid: true,
        paymentStatus: booking.paymentStatus,
        refundStatus: booking.refundStatus,
        stripeRefundId: booking.stripeRefundId || null,
        booking,
      };
    }

    if (
      [PAYMENT_STATUSES.FAILED, PAYMENT_STATUSES.EXPIRED, PAYMENT_STATUSES.REFUNDED].includes(
        booking.paymentStatus
      )
    ) {
      return {
        status: booking.paymentStatus,
        paid: false,
        paymentStatus: booking.paymentStatus,
        refundStatus: booking.refundStatus,
        stripeRefundId: booking.stripeRefundId || null,
        booking,
      };
    }
  }

  // Read-only Stripe session inspection without performing DB writes or fulfillment
  const stripe = getStripeInstance();
  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (booking) {
      return {
        status: booking.paymentStatus,
        paid: booking.paid,
        paymentStatus: booking.paymentStatus,
        booking,
      };
    }
    throw new AppError(`Unable to retrieve checkout session: ${err.message}`, 404);
  }

  if (!isSessionOwner({ booking, session, user })) {
    throw new AppError('You do not have permission to inspect this checkout session.', 403);
  }

  if (session.payment_status === 'paid') {
    return {
      status: 'payment_detected',
      stripePaid: true,
      paid: false,
      paymentStatus: booking?.paymentStatus || 'pending',
      booking: booking || null,
    };
  }

  const clientStatus =
    session.status === 'expired'
      ? 'expired'
      : session.payment_status === 'unpaid'
        ? 'unpaid'
        : 'pending';

  return {
    status: clientStatus,
    stripePaid: false,
    paid: false,
    paymentStatus: booking?.paymentStatus || clientStatus,
    booking: booking || null,
  };
}

/**
 * Returns user bookings and cleanly expires only abandoned >30m pending rows without sessions.
 */
async function getUserBookings(userId) {
  await Booking.updateMany(
    {
      user: userId,
      paymentStatus: PAYMENT_STATUSES.PENDING,
      $or: [
        { stripeCheckoutSessionId: { $in: [null, ''] } },
        { stripeCheckoutSessionId: { $exists: false } },
      ],
      createdAt: { $lt: new Date(Date.now() - 30 * 60 * 1000) },
    },
    {
      $set: {
        paid: false,
        paymentStatus: PAYMENT_STATUSES.EXPIRED,
      },
    }
  );

  return await Booking.find({ user: userId }).sort({ createdAt: -1 });
}

/**
 * Generic admin/lead-guide update handler that strictly protects financial & lifecycle fields.
 */
async function updateBookingMetadataSafe({ bookingId, body }) {
  if (!isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking identifier.', 400);
  }

  const bodyKeys = Object.keys(body || {});
  const forbidden = bodyKeys.filter(key => PROTECTED_BOOKING_FIELDS.includes(key));
  if (forbidden.length > 0) {
    throw new AppError(
      `Financial and payment lifecycle fields (${forbidden.join(', ')}) cannot be modified through generic booking updates.`,
      400
    );
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('No booking found with that ID.', 404);
  }

  const safeUpdate = {};
  if (body?.spoc && typeof body.spoc === 'object') {
    safeUpdate.spoc = {
      name: body.spoc.name !== undefined ? String(body.spoc.name).trim() : booking.spoc?.name || '',
      email: booking.spoc?.email || '',
      phone:
        body.spoc.phone !== undefined ? String(body.spoc.phone).trim() : booking.spoc?.phone || '',
    };
  }

  if (body?.travelers !== undefined) {
    if (!Array.isArray(body.travelers) || body.travelers.length !== booking.numberOfTravelers) {
      throw new AppError(
        `Traveler manifest must preserve the exact count (${booking.numberOfTravelers}) for this booking.`,
        400
      );
    }
    safeUpdate.travelers = body.travelers.map((t, idx) => {
      const name = (t?.name && String(t.name).trim()) || '';
      const age = parseInt(t?.age, 10);
      if (!name || Number.isNaN(age) || age < 1 || age > 120) {
        throw new AppError(`Invalid traveler details at entry #${idx + 1}.`, 400);
      }
      return { name, age };
    });
  }

  if (Object.keys(safeUpdate).length === 0) {
    throw new AppError('No permitted non-financial booking fields provided for update.', 400);
  }

  return await Booking.findByIdAndUpdate(
    bookingId,
    { $set: safeUpdate },
    { returnDocument: 'after', runValidators: true }
  );
}

/**
 * Protects paid and refunded financial records from accidental deletion.
 */
async function deleteUnpaidBookingSafe(bookingId) {
  if (!isValidObjectId(bookingId)) {
    throw new AppError('Invalid booking identifier.', 400);
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    throw new AppError('No document found with that ID', 404);
  }

  if (
    [
      PAYMENT_STATUSES.PAID,
      PAYMENT_STATUSES.REFUND_PENDING,
      PAYMENT_STATUSES.REFUND_FAILED,
      PAYMENT_STATUSES.REFUNDED,
    ].includes(booking.paymentStatus)
  ) {
    throw new AppError(
      'Paid, refund-in-progress, or refunded financial booking records cannot be deleted directly. Use refund or reconciliation workflows instead.',
      400
    );
  }

  await Booking.findByIdAndDelete(bookingId);
}

/**
 * Initiates or reconciles a Stripe refund for a paid booking (`paid` -> `refund_pending` -> `refunded`).
 */
async function markBookingRefunded({ bookingId, adminUser, reason }) {
  const result = await requestBookingRefund({
    bookingId,
    actor: adminUser,
    reason,
  });
  return result.payload?.data?.data || null;
}

async function listPaymentDiscrepancies(status = 'open') {
  const filter = status && status !== 'all' ? { status } : {};
  return await PaymentDiscrepancy.find(filter)
    .populate({
      path: 'booking',
      select: 'paymentStatus totalPrice currency stripeCheckoutSessionId',
    })
    .populate({ path: 'user', select: 'name email' })
    .populate({ path: 'tour', select: 'name slug' })
    .sort({ createdAt: -1 });
}

async function resolveDiscrepancy({
  discrepancyId,
  adminUser,
  status = 'resolved',
  resolutionNote,
}) {
  if (!isValidObjectId(discrepancyId)) {
    throw new AppError('Invalid discrepancy identifier.', 400);
  }
  if (!['resolved', 'ignored'].includes(status)) {
    throw new AppError('Discrepancy status must be "resolved" or "ignored".', 400);
  }

  const updated = await PaymentDiscrepancy.findByIdAndUpdate(
    discrepancyId,
    {
      $set: {
        status,
        resolvedAt: new Date(),
        resolvedBy: adminUser.id,
        resolutionNote: resolutionNote ? String(resolutionNote).trim() : '',
      },
    },
    { returnDocument: 'after' }
  );

  if (!updated) {
    throw new AppError('No payment discrepancy found with that ID.', 404);
  }

  const remainingOpen = await PaymentDiscrepancy.countDocuments({
    booking: updated.booking,
    status: 'open',
  });
  if (updated.booking && remainingOpen === 0) {
    await Booking.updateOne({ _id: updated.booking }, { $set: { hasPaymentDiscrepancy: false } });
  }

  return updated;
}

module.exports = {
  PROTECTED_BOOKING_FIELDS,
  verifyCheckoutSession,
  reconcileBookingById,
  getSessionStatusReadOnly,
  getUserBookings,
  updateBookingMetadataSafe,
  deleteUnpaidBookingSafe,
  markBookingRefunded,
  listPaymentDiscrepancies,
  resolveDiscrepancy,
};
