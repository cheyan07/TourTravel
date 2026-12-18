const EmailDelivery = require('../../models/emailDeliveryModel');
const User = require('../../models/userModel');
const Tour = require('../../models/tourModel');
const { sendEmail } = require('./email.service');
const config = require('./email.config');

const RETRY_BACKOFF_MS = [15 * 1000, 60 * 1000, 3 * 60 * 1000, 10 * 60 * 1000];
const PROCESSING_STALE_MS = 2 * 60 * 1000;

let workerTimer = null;
let isWorkerTickRunning = false;

const extractId = val => {
  if (!val) return null;
  if (val._id) return val._id.toString();
  return val.toString();
};

function computeNextRetryAt(attempts) {
  const idx = Math.min(Math.max(0, attempts - 1), RETRY_BACKOFF_MS.length - 1);
  return new Date(Date.now() + RETRY_BACKOFF_MS[idx]);
}

/**
 * Atomically claims and dispatches one email delivery job.
 * Bounded by `maxAttempts` so permanent errors stop retrying cleanly.
 */
async function deliverEmailJob(jobId) {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - PROCESSING_STALE_MS);

  const claimed = await EmailDelivery.findOneAndUpdate(
    {
      _id: jobId,
      $expr: { $lt: ['$attempts', '$maxAttempts'] },
      $or: [
        { status: 'pending' },
        { status: 'failed', nextRetryAt: { $lte: now } },
        { status: 'processing', processingStartedAt: { $lte: staleBefore } },
      ],
    },
    {
      $set: {
        status: 'processing',
        processingStartedAt: now,
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    return null;
  }

  try {
    await sendEmail({
      to: claimed.to,
      subject: claimed.subject,
      template: claimed.template,
      data: claimed.data || {},
    });

    return await EmailDelivery.findByIdAndUpdate(
      claimed._id,
      {
        $set: {
          status: 'sent',
          sentAt: new Date(),
          lastError: null,
          nextRetryAt: null,
        },
      },
      { returnDocument: 'after' }
    );
  } catch (err) {
    const exhausted = claimed.attempts >= claimed.maxAttempts;
    const nextRetryAt = exhausted ? null : computeNextRetryAt(claimed.attempts);

    console.warn(
      `[Email Outbox] Delivery attempt ${claimed.attempts}/${claimed.maxAttempts} failed for ${claimed.dedupeKey}: ${err.message}`
    );

    return await EmailDelivery.findByIdAndUpdate(
      claimed._id,
      {
        $set: {
          status: 'failed',
          lastError: err.message,
          nextRetryAt,
        },
      },
      { returnDocument: 'after' }
    );
  }
}

/**
 * Enqueues a confirmation email idempotently per booking (`dedupeKey`) and triggers
 * a non-blocking immediate dispatch attempt. Email errors never invalidate paid bookings.
 */
async function enqueueBookingConfirmationEmail(booking, { triggerImmediate = true } = {}) {
  if (!booking || !booking._id) return null;

  const dedupeKey = `booking_confirmation:${booking._id.toString()}`;
  const existing = await EmailDelivery.findOne({ dedupeKey });
  if (existing && existing.status === 'sent') {
    return existing;
  }

  const bookingUserId = extractId(booking.user);
  const bookingTourId = extractId(booking.tour);

  const [userDoc, tourDoc] = await Promise.all([
    booking.user && booking.user.email ? booking.user : User.findById(bookingUserId),
    booking.tour && booking.tour.name ? booking.tour : Tour.findById(bookingTourId),
  ]);

  if (!userDoc || !tourDoc) {
    return null;
  }

  const spocName = booking.spoc?.name || userDoc.name || 'Traveler';
  const spocEmail = (booking.spoc?.email || userDoc.email || '').trim().toLowerCase();
  if (!spocEmail) return null;

  const departureDate = tourDoc.startDates?.[0]
    ? new Date(tourDoc.startDates[0]).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      })
    : 'TBA';

  const numberOfTravelers =
    booking.numberOfTravelers || (booking.travelers ? booking.travelers.length : 1);
  const totalAmount = booking.totalPrice ?? booking.price ?? tourDoc.price;
  const pricePerPerson =
    booking.pricePerPerson || Math.round(totalAmount / Math.max(1, numberOfTravelers));
  const travelerRoster =
    booking.travelers && booking.travelers.length > 0
      ? booking.travelers.map(t => ({ name: t.name, age: t.age }))
      : [{ name: spocName }];

  const bookingRef = booking._id.toString().slice(-6).toUpperCase();
  const payload = {
    dedupeKey,
    booking: booking._id,
    to: spocEmail,
    subject: `Confirmed Departure — ${tourDoc.name} [#${bookingRef}]`,
    template: 'bookingConfirmation',
    data: {
      firstName: spocName.split(' ')[0] || 'Traveler',
      tourName: tourDoc.name,
      bookingRef,
      departureDate,
      duration: tourDoc.duration || 6,
      amount: Number(totalAmount).toLocaleString('en-IN'),
      currency: (booking.currency || 'INR').toUpperCase(),
      bookingUrl: `${config.frontendUrl}/my-tours`,
      spocName,
      numberOfTravelers,
      pricePerPerson: Number(pricePerPerson).toLocaleString('en-IN'),
      travelers: travelerRoster,
    },
  };

  let job;
  try {
    job = await EmailDelivery.findOneAndUpdate(
      { dedupeKey },
      {
        $setOnInsert: {
          ...payload,
          status: 'pending',
          attempts: 0,
          maxAttempts: 5,
          nextRetryAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (err) {
    if (err && err.code === 11000) {
      job = await EmailDelivery.findOne({ dedupeKey });
    } else {
      throw err;
    }
  }

  if (triggerImmediate && job && job.status === 'pending') {
    setImmediate(() => {
      deliverEmailJob(job._id).catch(err => {
        console.warn('[Email Outbox] Async dispatch notice:', err.message);
      });
    });
  }

  return job;
}

/**
 * Enqueues a booking refund confirmation email idempotently per booking (`dedupeKey`)
 * so concurrent webhook + API completions never send duplicate refund notices.
 */
async function enqueueBookingRefundEmail(booking, { triggerImmediate = true } = {}) {
  if (!booking || !booking._id) return null;

  const dedupeKey = `booking_refund:${booking._id.toString()}`;
  const existing = await EmailDelivery.findOne({ dedupeKey });
  if (existing && existing.status === 'sent') {
    return existing;
  }

  const bookingUserId = extractId(booking.user);
  const bookingTourId = extractId(booking.tour);

  const [userDoc, tourDoc] = await Promise.all([
    booking.user && booking.user.email ? booking.user : User.findById(bookingUserId),
    booking.tour && booking.tour.name ? booking.tour : Tour.findById(bookingTourId),
  ]);

  if (!userDoc || !tourDoc) {
    return null;
  }

  const recipientEmail = (booking.spoc?.email || userDoc.email || '').trim().toLowerCase();
  if (!recipientEmail) return null;

  const recipientName = booking.spoc?.name || userDoc.name || 'Traveler';
  const refundAmount = booking.refundAmount ?? booking.totalPrice ?? booking.price ?? 0;
  const bookingRef = booking._id.toString().slice(-6).toUpperCase();
  const refundRef = booking.stripeRefundId || 'N/A';
  const refundedAtStr = booking.refundedAt
    ? new Date(booking.refundedAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });

  const payload = {
    dedupeKey,
    booking: booking._id,
    to: recipientEmail,
    subject: `Refund Confirmed — ${tourDoc.name} [#${bookingRef}]`,
    template: 'refundConfirmation',
    data: {
      firstName: recipientName.split(' ')[0] || 'Traveler',
      tourName: tourDoc.name,
      bookingRef,
      refundRef,
      refundAmount: Number(refundAmount).toLocaleString('en-IN'),
      currency: (booking.refundCurrency || booking.currency || 'INR').toUpperCase(),
      refundReason:
        booking.refundReason || booking.cancellationReason || 'Booking cancellation processed',
      refundedAt: refundedAtStr,
      bookingUrl: `${config.frontendUrl}/my-tours`,
    },
  };

  let job;
  try {
    job = await EmailDelivery.findOneAndUpdate(
      { dedupeKey },
      {
        $setOnInsert: {
          ...payload,
          status: 'pending',
          attempts: 0,
          maxAttempts: 5,
          nextRetryAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (err) {
    if (err && err.code === 11000) {
      job = await EmailDelivery.findOne({ dedupeKey });
    } else {
      throw err;
    }
  }

  if (triggerImmediate && job && job.status === 'pending') {
    setImmediate(() => {
      deliverEmailJob(job._id).catch(err => {
        console.warn('[Email Outbox] Async refund dispatch notice:', err.message);
      });
    });
  }

  return job;
}

/**
 * Processes due pending or failed email jobs (called periodically by background worker).
 */
async function processDueEmailDeliveries(limit = 5) {
  const now = new Date();
  const staleBefore = new Date(now.getTime() - PROCESSING_STALE_MS);

  const dueJobs = await EmailDelivery.find({
    $expr: { $lt: ['$attempts', '$maxAttempts'] },
    $or: [
      { status: 'pending', nextRetryAt: { $lte: now } },
      { status: 'failed', nextRetryAt: { $lte: now } },
      { status: 'processing', processingStartedAt: { $lte: staleBefore } },
    ],
  })
    .sort({ nextRetryAt: 1, createdAt: 1 })
    .limit(limit)
    .select('_id');

  const results = [];
  for (const job of dueJobs) {
    const res = await deliverEmailJob(job._id);
    if (res) results.push(res);
  }
  return results;
}

function startEmailRetryWorker({ intervalMs = 30000 } = {}) {
  if (workerTimer) return workerTimer;

  workerTimer = setInterval(async () => {
    if (isWorkerTickRunning) return;
    isWorkerTickRunning = true;
    try {
      await processDueEmailDeliveries(5);
    } catch (err) {
      console.warn('[Email Outbox Worker] Tick warning:', err.message);
    } finally {
      isWorkerTickRunning = false;
    }
  }, intervalMs);

  if (typeof workerTimer.unref === 'function') {
    workerTimer.unref();
  }
  return workerTimer;
}

function stopEmailRetryWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

module.exports = {
  deliverEmailJob,
  enqueueBookingConfirmationEmail,
  enqueueBookingRefundEmail,
  processDueEmailDeliveries,
  startEmailRetryWorker,
  stopEmailRetryWorker,
};
