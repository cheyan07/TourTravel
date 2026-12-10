const crypto = require('crypto');
const mongoose = require('mongoose');
const Tour = require('../../models/tourModel');
const User = require('../../models/userModel');
const Booking = require('../../models/bookingModel');
const AppError = require('../../utils/appError');
const {
  getStripeInstance,
  getFrontendUrl,
  getStripeCurrency,
  rupeesToPaise,
} = require('../../utils/stripe');
const { fulfillBooking, transitionPendingSessionState } = require('./fulfillmentService');
const { PAYMENT_STATUSES } = require('./paymentStateService');

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{8,128}$/;

function parseAndValidateIdempotencyKey(rawHeaderKey, rawBodyKey) {
  const hasHeader = rawHeaderKey !== undefined;
  const hasBody = rawBodyKey !== undefined;

  const headerKey = hasHeader ? String(rawHeaderKey).trim() : undefined;
  const bodyKey = hasBody ? String(rawBodyKey).trim() : undefined;

  if ((hasHeader && !headerKey) || (hasBody && !bodyKey)) {
    throw new AppError('Idempotency key cannot be empty.', 400);
  }

  if (headerKey && bodyKey && headerKey !== bodyKey) {
    throw new AppError('Conflicting idempotency keys in request header and body.', 400);
  }

  const clientKey = headerKey || bodyKey;
  if (clientKey !== undefined) {
    if (!IDEMPOTENCY_KEY_REGEX.test(clientKey)) {
      throw new AppError(
        'Invalid idempotency key format. Expected 8-128 characters using letters, numbers, or _ . : -.',
        400
      );
    }
    return { idempotencyKey: clientKey, isClientProvided: true };
  }

  return { idempotencyKey: `auto_${crypto.randomUUID()}`, isClientProvided: false };
}

function buildRequestHash({
  tourId,
  userId,
  numberOfTravelers,
  pricePerPerson,
  totalPrice,
  currency,
  spoc,
  travelers,
}) {
  const canonical = {
    tourId: String(tourId),
    userId: String(userId),
    numberOfTravelers,
    pricePerPerson,
    totalPrice,
    currency,
    spoc: {
      name: spoc.name,
      email: spoc.email.toLowerCase(),
      phone: spoc.phone || '',
    },
    travelers: travelers.map(t => ({ name: t.name, age: t.age })),
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function formatCheckoutResponse({ booking, session, alreadyPaid = false, replayed = false }) {
  return {
    status: 'success',
    replayed,
    alreadyPaid,
    session: session
      ? {
          id: session.id,
          url: session.url || null,
          status: session.status,
        }
      : {
          id: booking.stripeCheckoutSessionId || null,
          url: null,
        },
    booking: {
      id: booking._id,
      status: booking.paymentStatus,
      numberOfTravelers: booking.numberOfTravelers,
      pricePerPerson: booking.pricePerPerson,
      totalPrice: booking.totalPrice,
      currency: booking.currency,
      idempotencyKey: booking.idempotencyKey,
    },
  };
}

function buildStripeSessionParams({
  tour,
  user,
  booking,
  spocSnapshot,
  travelerCount,
  unitAmountPaise,
  currency,
  images,
  frontendUrl,
}) {
  const metadata = {
    bookingId: booking._id.toString(),
    userId: user.id.toString(),
    tourId: tour._id.toString(),
    userEmail: user.email,
    tourName: tour.name,
    numberOfTravelers: travelerCount.toString(),
    spocName: spocSnapshot.name,
    spocEmail: spocSnapshot.email,
    idempotencyKey: booking.idempotencyKey,
  };

  return {
    mode: 'payment',
    customer_email: user.email,
    client_reference_id: booking._id.toString(),
    metadata,
    payment_intent_data: { metadata },
    line_items: [
      {
        price_data: {
          currency,
          unit_amount: unitAmountPaise,
          product_data: {
            name: `${tour.name} Expedition (${travelerCount} Traveler${travelerCount > 1 ? 's' : ''})`,
            description: `Group reservation for ${travelerCount} traveler${travelerCount > 1 ? 's' : ''} — SPOC: ${spocSnapshot.name}`,
            images: images.length > 0 ? images : undefined,
          },
        },
        quantity: travelerCount,
      },
    ],
    success_url: `${frontendUrl}/my-tours?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${frontendUrl}/tour/${tour.slug}?canceled=true`,
  };
}

async function createOrRecoverStripeSession({ stripe, stripeParams, booking }) {
  const stripeIdemKey = booking.stripeIdempotencyKey || `chk_${booking._id.toString()}`;

  try {
    const session = await stripe.checkout.sessions.create(stripeParams, {
      idempotencyKey: stripeIdemKey,
    });

    await Booking.findOneAndUpdate(
      {
        _id: booking._id,
        $or: [
          { stripeCheckoutSessionId: { $in: [null, ''] } },
          { stripeCheckoutSessionId: { $exists: false } },
        ],
      },
      { $set: { stripeCheckoutSessionId: session.id } }
    );

    booking.stripeCheckoutSessionId = session.id;
    return session;
  } catch (err) {
    // Handle concurrent request holding the same Stripe idempotency key
    if (err && err.type === 'StripeIdempotencyError') {
      await new Promise(resolve => setTimeout(resolve, 400));
      const refreshed = await Booking.findById(booking._id);
      if (refreshed?.stripeCheckoutSessionId) {
        return await stripe.checkout.sessions.retrieve(refreshed.stripeCheckoutSessionId);
      }
      const retried = await stripe.checkout.sessions.create(stripeParams, {
        idempotencyKey: stripeIdemKey,
      });
      await Booking.findOneAndUpdate(
        {
          _id: booking._id,
          $or: [
            { stripeCheckoutSessionId: { $in: [null, ''] } },
            { stripeCheckoutSessionId: { $exists: false } },
          ],
        },
        { $set: { stripeCheckoutSessionId: retried.id } }
      );
      return retried;
    }
    throw err;
  }
}

/**
 * Safely expires any older pending Stripe checkout session for the same (user, tour)
 * when a genuinely new checkout attempt begins. Handles races where the older session
 * completed payment right before expiration so no completed payment is ever discarded.
 */
async function supersedeOlderPendingSessions({ stripe, userId, tourId, excludeBookingId }) {
  const olderPending = await Booking.find({
    user: userId,
    tour: tourId,
    paymentStatus: PAYMENT_STATUSES.PENDING,
    _id: { $ne: excludeBookingId },
  })
    .setOptions({ skipPopulate: true })
    .sort({ createdAt: -1 });

  for (const oldBooking of olderPending) {
    if (!oldBooking.stripeCheckoutSessionId) {
      continue;
    }

    try {
      const oldSession = await stripe.checkout.sessions.retrieve(
        oldBooking.stripeCheckoutSessionId
      );

      if (oldSession.payment_status === 'paid') {
        await fulfillBooking(oldSession);
        continue;
      }

      if (oldSession.status === 'open') {
        try {
          await stripe.checkout.sessions.expire(oldBooking.stripeCheckoutSessionId);
          await Booking.findOneAndUpdate(
            { _id: oldBooking._id, paymentStatus: PAYMENT_STATUSES.PENDING },
            {
              $set: {
                paid: false,
                paymentStatus: PAYMENT_STATUSES.EXPIRED,
                supersededAt: new Date(),
              },
            }
          );
        } catch (expireErr) {
          // Race condition: session may have completed payment just before expire() executed
          const rechecked = await stripe.checkout.sessions.retrieve(
            oldBooking.stripeCheckoutSessionId
          );
          if (rechecked.payment_status === 'paid') {
            await fulfillBooking(rechecked);
          } else if (rechecked.status === 'expired') {
            await transitionPendingSessionState(rechecked, PAYMENT_STATUSES.EXPIRED);
          } else {
            console.warn(
              `[Stripe Supersede] Could not expire session ${oldBooking.stripeCheckoutSessionId}: ${expireErr.message}`
            );
          }
        }
      } else if (oldSession.status === 'expired') {
        await transitionPendingSessionState(oldSession, PAYMENT_STATUSES.EXPIRED);
      }
    } catch (retrieveErr) {
      console.warn(
        `[Stripe Supersede] Session lookup failed for booking ${oldBooking._id}: ${retrieveErr.message}`
      );
    }
  }
}

async function resolveExistingIdempotentAttempt({
  existingBooking,
  requestHash,
  stripe,
  stripeParams,
}) {
  if (existingBooking.requestHash && existingBooking.requestHash !== requestHash) {
    throw new AppError(
      'This idempotency key was already used with different booking details or pricing.',
      409
    );
  }

  if (existingBooking.paymentStatus === PAYMENT_STATUSES.PAID) {
    return formatCheckoutResponse({
      booking: existingBooking,
      session: {
        id: existingBooking.stripeCheckoutSessionId,
        url: null,
        status: 'complete',
      },
      alreadyPaid: true,
      replayed: true,
    });
  }

  if (existingBooking.paymentStatus === PAYMENT_STATUSES.REFUNDED) {
    throw new AppError(
      'This booking attempt has been refunded. Please initiate a new checkout request.',
      409
    );
  }

  // Wait briefly if a concurrent in-flight request created the booking milliseconds ago
  let currentBooking = existingBooking;
  if (!currentBooking.stripeCheckoutSessionId && currentBooking.paymentStatus === 'pending') {
    for (let i = 0; i < 4; i++) {
      await new Promise(resolve => setTimeout(resolve, 250));
      currentBooking = await Booking.findById(existingBooking._id);
      if (!currentBooking || currentBooking.stripeCheckoutSessionId) break;
    }
  }

  if (currentBooking?.stripeCheckoutSessionId) {
    const existingSession = await stripe.checkout.sessions.retrieve(
      currentBooking.stripeCheckoutSessionId
    );

    if (existingSession.payment_status === 'paid') {
      const fulfilled = await fulfillBooking(existingSession);
      return formatCheckoutResponse({
        booking: fulfilled.booking || currentBooking,
        session: existingSession,
        alreadyPaid: true,
        replayed: true,
      });
    }

    if (existingSession.status === 'open') {
      return formatCheckoutResponse({
        booking: currentBooking,
        session: existingSession,
        replayed: true,
      });
    }

    if (existingSession.status === 'expired') {
      await transitionPendingSessionState(existingSession, PAYMENT_STATUSES.EXPIRED);
      throw new AppError(
        'This checkout session has expired. Please start a new reservation attempt.',
        409
      );
    }
  }

  if (
    currentBooking &&
    [PAYMENT_STATUSES.EXPIRED, PAYMENT_STATUSES.FAILED].includes(currentBooking.paymentStatus)
  ) {
    throw new AppError(
      'This checkout attempt has already expired or failed. Please start a new reservation attempt.',
      409
    );
  }

  // Recover Stripe session when the initial request timed out before persisting session.id
  const recoveredSession = await createOrRecoverStripeSession({
    stripe,
    stripeParams,
    booking: currentBooking,
  });

  if (recoveredSession.payment_status === 'paid') {
    const fulfilled = await fulfillBooking(recoveredSession);
    return formatCheckoutResponse({
      booking: fulfilled.booking || currentBooking,
      session: recoveredSession,
      alreadyPaid: true,
      replayed: true,
    });
  }

  return formatCheckoutResponse({
    booking: currentBooking,
    session: recoveredSession,
    replayed: true,
  });
}

function validateAndNormalizeInput({ tour, user, body }) {
  const maxAllowed = tour.maxGroupSize || 12;
  const rawCount = body?.numberOfTravelers !== undefined ? body.numberOfTravelers : 1;
  const travelerCount = parseInt(rawCount, 10);

  if (Number.isNaN(travelerCount) || travelerCount < 1 || !Number.isInteger(Number(rawCount))) {
    throw new AppError('Number of travelers must be a positive integer of at least 1.', 400);
  }

  if (travelerCount > maxAllowed) {
    throw new AppError(
      `A booking cannot exceed the maximum group size of ${maxAllowed} travelers per booking.`,
      400
    );
  }

  let sanitizedTravelers = [];
  if (body?.travelers && Array.isArray(body.travelers)) {
    if (body.travelers.length !== travelerCount) {
      throw new AppError(
        `Traveler details count (${body.travelers.length}) does not match selected travelers (${travelerCount}).`,
        400
      );
    }
    for (let i = 0; i < body.travelers.length; i++) {
      const t = body.travelers[i];
      const name = (t?.name && String(t.name).trim()) || '';
      const age = parseInt(t?.age, 10);
      if (!name) {
        throw new AppError(`Name is required for traveler #${i + 1}.`, 400);
      }
      if (Number.isNaN(age) || age < 1 || age > 120) {
        throw new AppError(`Valid age (1-120) is required for traveler #${i + 1}.`, 400);
      }
      sanitizedTravelers.push({ name, age });
    }
  } else if (travelerCount === 1) {
    sanitizedTravelers = [{ name: user.name, age: 25 }];
  } else {
    throw new AppError(`Please provide traveler details for all ${travelerCount} travelers.`, 400);
  }

  const spocSnapshot = {
    name: (body?.spoc?.name && String(body.spoc.name).trim()) || user.name,
    email: user.email,
    phone:
      (body?.spoc?.phone && String(body.spoc.phone).trim()) ||
      (user.phone ? String(user.phone).trim() : ''),
  };

  if (spocSnapshot.phone && !user.phone) {
    User.findByIdAndUpdate(user.id, { phone: spocSnapshot.phone }).catch(() => {});
  }

  const priceInRupees =
    tour.priceDiscount && tour.priceDiscount > 0 && tour.priceDiscount < tour.price
      ? tour.priceDiscount
      : tour.price;
  const totalPriceInRupees = priceInRupees * travelerCount;

  let unitAmountPaise;
  try {
    unitAmountPaise = rupeesToPaise(priceInRupees);
  } catch (err) {
    throw new AppError(`Pricing validation error: ${err.message}`, 400);
  }

  return {
    travelerCount,
    sanitizedTravelers,
    spocSnapshot,
    priceInRupees,
    totalPriceInRupees,
    unitAmountPaise,
  };
}

function buildTourImages({ tour, protocol, host }) {
  const images = [];
  if (tour.imageCover) {
    if (tour.imageCover.startsWith('http://') || tour.imageCover.startsWith('https://')) {
      images.push(tour.imageCover);
    } else if (host) {
      images.push(`${protocol}://${host}/img/tours/${tour.imageCover}`);
    }
  }
  return images;
}

async function createCheckoutSession({ tourId, user, body, rawHeaderKey, protocol, host }) {
  if (!mongoose.Types.ObjectId.isValid(tourId) || !/^[a-f\d]{24}$/i.test(String(tourId))) {
    throw new AppError('Invalid tour identifier format.', 400);
  }

  const { idempotencyKey } = parseAndValidateIdempotencyKey(rawHeaderKey, body?.idempotencyKey);

  const tour = await Tour.findById(tourId);
  if (!tour) {
    throw new AppError('There is no tour with that ID.', 404);
  }

  const {
    travelerCount,
    sanitizedTravelers,
    spocSnapshot,
    priceInRupees,
    totalPriceInRupees,
    unitAmountPaise,
  } = validateAndNormalizeInput({ tour, user, body });

  const currency = getStripeCurrency();
  const requestHash = buildRequestHash({
    tourId: tour._id,
    userId: user.id,
    numberOfTravelers: travelerCount,
    pricePerPerson: priceInRupees,
    totalPrice: totalPriceInRupees,
    currency,
    spoc: spocSnapshot,
    travelers: sanitizedTravelers,
  });

  const stripe = getStripeInstance();
  const images = buildTourImages({ tour, protocol, host });
  const frontendUrl = getFrontendUrl();

  // Check if this (user, idempotencyKey) attempt already exists before creating anything new
  const existingByKey = await Booking.findOne({
    user: user.id,
    idempotencyKey,
  });

  if (existingByKey) {
    const stripeParams = buildStripeSessionParams({
      tour,
      user,
      booking: existingByKey,
      spocSnapshot,
      travelerCount,
      unitAmountPaise,
      currency,
      images,
      frontendUrl,
    });
    return await resolveExistingIdempotentAttempt({
      existingBooking: existingByKey,
      requestHash,
      stripe,
      stripeParams,
    });
  }

  // New logical checkout attempt: allocate deterministic _id and Stripe idempotency key upfront
  const bookingId = new mongoose.Types.ObjectId();
  const stripeIdempotencyKey = `chk_${bookingId.toString()}`;

  let booking;
  try {
    booking = await Booking.create({
      _id: bookingId,
      tour: tour._id,
      user: user.id,
      spoc: spocSnapshot,
      travelers: sanitizedTravelers,
      numberOfTravelers: travelerCount,
      pricePerPerson: priceInRupees,
      totalPrice: totalPriceInRupees,
      price: totalPriceInRupees,
      currency,
      paid: false,
      paymentStatus: PAYMENT_STATUSES.PENDING,
      idempotencyKey,
      requestHash,
      stripeIdempotencyKey,
    });
  } catch (err) {
    // Handle concurrent race on unique { user, idempotencyKey } index
    if (err && err.code === 11000) {
      const winner = await Booking.findOne({ user: user.id, idempotencyKey });
      if (winner) {
        const winnerParams = buildStripeSessionParams({
          tour,
          user,
          booking: winner,
          spocSnapshot,
          travelerCount,
          unitAmountPaise,
          currency,
          images,
          frontendUrl,
        });
        return await resolveExistingIdempotentAttempt({
          existingBooking: winner,
          requestHash,
          stripe,
          stripeParams: winnerParams,
        });
      }
    }
    throw err;
  }

  // Safely expire any superseded open sessions for older attempts on this (user, tour)
  await supersedeOlderPendingSessions({
    stripe,
    userId: user.id,
    tourId: tour._id,
    excludeBookingId: booking._id,
  });

  const stripeParams = buildStripeSessionParams({
    tour,
    user,
    booking,
    spocSnapshot,
    travelerCount,
    unitAmountPaise,
    currency,
    images,
    frontendUrl,
  });

  let session;
  try {
    session = await createOrRecoverStripeSession({ stripe, stripeParams, booking });
  } catch (stripeErr) {
    // Delete only if Stripe explicitly rejected invalid params (not transient network/timeout errors)
    const isInvalidRequest = stripeErr && stripeErr.type === 'StripeInvalidRequestError';
    if (isInvalidRequest) {
      await Booking.findByIdAndDelete(booking._id).catch(() => {});
    }
    throw stripeErr;
  }

  return formatCheckoutResponse({ booking, session, replayed: false });
}

module.exports = {
  parseAndValidateIdempotencyKey,
  buildRequestHash,
  createCheckoutSession,
  supersedeOlderPendingSessions,
};
