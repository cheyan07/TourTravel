const StripeEvent = require('../../models/stripeEventModel');
const { getStripeInstance, getWebhookSecret } = require('../../utils/stripe');
const { fulfillBooking, transitionPendingSessionState } = require('./fulfillmentService');
const { handleRefundWebhookEvent } = require('./refundService');
const { PAYMENT_STATUSES } = require('./paymentStateService');

const EVENT_LEASE_MS = 60 * 1000;

async function claimStripeEvent(event) {
  const now = new Date();
  const leaseExpiresAt = new Date(now.getTime() + EVENT_LEASE_MS);
  const sessionId = event?.data?.object?.id || undefined;

  // Attempt fresh insert first
  try {
    const created = await StripeEvent.create({
      eventId: event.id,
      type: event.type,
      sessionId,
      status: 'processing',
      attempts: 1,
      receivedAt: now,
      processingStartedAt: now,
      leaseExpiresAt,
    });
    return { claimed: true, eventDoc: created };
  } catch (err) {
    if (!err || err.code !== 11000) {
      throw err;
    }
  }

  // Event already exists: atomically reclaim if `received`, `failed`, or expired `processing` lease
  const reclaimed = await StripeEvent.findOneAndUpdate(
    {
      eventId: event.id,
      $or: [
        { status: { $in: ['received', 'failed'] } },
        { status: 'processing', leaseExpiresAt: { $lte: now } },
      ],
    },
    {
      $set: {
        status: 'processing',
        sessionId,
        processingStartedAt: now,
        leaseExpiresAt,
        lastError: null,
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after' }
  );

  if (reclaimed) {
    return { claimed: true, eventDoc: reclaimed };
  }

  const existing = await StripeEvent.findOne({ eventId: event.id });
  if (existing && existing.status === 'completed') {
    return { claimed: false, duplicateCompleted: true, eventDoc: existing };
  }

  // Another worker currently holds an active lease; wait briefly to see if it finishes
  await new Promise(resolve => setTimeout(resolve, 600));
  const afterWait = await StripeEvent.findOne({ eventId: event.id });
  if (afterWait && afterWait.status === 'completed') {
    return { claimed: false, duplicateCompleted: true, eventDoc: afterWait };
  }

  return { claimed: false, inFlight: true, eventDoc: afterWait };
}

/**
 * Verifies Stripe webhook signature from raw request body and processes supported
 * checkout events through a durable, crash-recoverable state machine.
 */
async function processWebhookEvent({ rawBody, signature }) {
  if (!signature) {
    return {
      statusCode: 400,
      body: { status: 'fail', message: 'Missing stripe-signature header.' },
    };
  }

  const webhookSecret = getWebhookSecret();
  if (!webhookSecret) {
    return {
      statusCode: 400,
      body: { status: 'fail', message: 'STRIPE_WEBHOOK_SECRET is not configured.' },
    };
  }

  let event;
  const stripe = getStripeInstance();
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    return {
      statusCode: 400,
      body: { status: 'fail', message: `Webhook signature verification failed: ${err.message}` },
    };
  }

  let claim;
  try {
    claim = await claimStripeEvent(event);
  } catch (dbErr) {
    return {
      statusCode: 500,
      body: { status: 'error', message: 'Transient database error claiming webhook event.' },
    };
  }

  if (claim.duplicateCompleted) {
    return { statusCode: 200, body: { received: true, duplicate: true } };
  }

  if (!claim.claimed && claim.inFlight) {
    return {
      statusCode: 503,
      headers: { 'Retry-After': '5' },
      body: { status: 'error', message: 'Event is currently being processed. Please retry.' },
    };
  }

  const startTime = Date.now();
  let outcome = 'ignored';
  let bookingId = null;
  const session = event.data?.object;

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        if (session?.mode === 'payment') {
          if (session.payment_status === 'paid') {
            const res = await fulfillBooking(session, { eventId: event.id });
            outcome = res.status;
            bookingId = res.booking?._id || null;
          } else {
            outcome = 'awaiting_async_payment';
          }
        }
        break;
      }

      case 'checkout.session.async_payment_succeeded': {
        if (session?.mode === 'payment') {
          const res = await fulfillBooking(session, { eventId: event.id });
          outcome = res.status;
          bookingId = res.booking?._id || null;
        }
        break;
      }

      case 'checkout.session.async_payment_failed': {
        if (session) {
          const res = await transitionPendingSessionState(session, PAYMENT_STATUSES.FAILED);
          outcome = res.status;
          bookingId = res.booking?._id || null;
        }
        break;
      }

      case 'checkout.session.expired': {
        if (session) {
          const res = await transitionPendingSessionState(session, PAYMENT_STATUSES.EXPIRED);
          outcome = res.status;
          bookingId = res.booking?._id || null;
        }
        break;
      }

      case 'refund.created':
      case 'refund.updated':
      case 'charge.refund.updated':
      case 'charge.refunded': {
        const res = await handleRefundWebhookEvent({
          eventType: event.type,
          payloadObject: session,
          eventId: event.id,
        });
        outcome = res.status;
        bookingId = res.booking?._id || null;
        break;
      }

      default:
        outcome = 'unhandled_event_type';
        break;
    }

    const completedAt = new Date();
    await StripeEvent.findByIdAndUpdate(claim.eventDoc._id, {
      $set: {
        status: 'completed',
        completedAt,
        processedAt: completedAt,
        leaseExpiresAt: null,
        outcome,
        bookingId,
        lastError: null,
      },
    });

    const duration = Date.now() - startTime;
    console.log(
      `[Stripe Webhook] Processed ${event.id} (${event.type} -> ${outcome}) in ${duration}ms`
    );
    return { statusCode: 200, body: { received: true, outcome } };
  } catch (err) {
    console.error(`[Stripe Webhook Error] Event ${event.id} failed: ${err.message}`);
    await StripeEvent.findByIdAndUpdate(claim.eventDoc._id, {
      $set: {
        status: 'failed',
        leaseExpiresAt: null,
        lastError: err.message,
      },
    }).catch(() => {});

    return {
      statusCode: 500,
      body: { status: 'error', message: 'Internal server error while processing webhook.' },
    };
  }
}

module.exports = {
  claimStripeEvent,
  processWebhookEvent,
};
