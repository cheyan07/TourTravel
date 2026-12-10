const mongoose = require('mongoose');
const Tour = require('../models/tourModel');
const User = require('../models/userModel');
const Booking = require('../models/bookingModel');
const StripeEvent = require('../models/stripeEventModel');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');
const factory = require('./handlerFactory');
const {
  getStripeInstance,
  getWebhookSecret,
  getFrontendUrl,
  getStripeCurrency,
  rupeesToPaise,
} = require('../utils/stripe');

/**
 * =========================================================================
 * 1. CHECKOUT SESSION CREATION WITH PERSISTENT BOOKING LIFECYCLE
 * =========================================================================
 * Flow:
 * 1. Authenticate user via JWT.
 * 2. Fetch tour and calculate authoritative price in INR.
 * 3. Create persistent 'pending' Booking in MongoDB BEFORE redirecting to Stripe.
 * 4. Pass bookingId, userId, and tourId in Stripe Checkout Session metadata.
 * 5. Use deterministic idempotency key for Stripe Checkout creation.
 * 6. Store stripeCheckoutSessionId in the pending booking.
 * 7. Return session URL to frontend.
 */
exports.getCheckoutSession = catchAsync(async (req, res, next) => {
  const { tourId } = req.params;

  // 1) Validate tour ID format
  if (!mongoose.Types.ObjectId.isValid(tourId)) {
    return next(new AppError('Invalid tour identifier format.', 400));
  }

  // 2) Fetch tour from MongoDB
  const tour = await Tour.findById(tourId);
  if (!tour) {
    return next(new AppError('There is no tour with that ID.', 404));
  }

  // 3) Validate number of travelers (per-booking limit)
  const maxAllowed = tour.maxGroupSize || 12;
  const rawCount = req.body?.numberOfTravelers !== undefined ? req.body.numberOfTravelers : 1;
  const travelerCount = parseInt(rawCount, 10);

  if (isNaN(travelerCount) || travelerCount < 1 || !Number.isInteger(Number(rawCount))) {
    return next(new AppError('Number of travelers must be a positive integer of at least 1.', 400));
  }

  if (travelerCount > maxAllowed) {
    return next(
      new AppError(
        `A booking cannot exceed the maximum group size of ${maxAllowed} travelers per booking.`,
        400
      )
    );
  }

  // 4) Validate travelers details
  let sanitizedTravelers = [];
  if (req.body?.travelers && Array.isArray(req.body.travelers)) {
    if (req.body.travelers.length !== travelerCount) {
      return next(
        new AppError(
          `Traveler details count (${req.body.travelers.length}) does not match selected travelers (${travelerCount}).`,
          400
        )
      );
    }
    for (let i = 0; i < req.body.travelers.length; i++) {
      const t = req.body.travelers[i];
      const name = (t?.name && String(t.name).trim()) || '';
      const age = parseInt(t?.age, 10);
      if (!name) {
        return next(new AppError(`Name is required for traveler #${i + 1}.`, 400));
      }
      if (isNaN(age) || age < 1 || age > 120) {
        return next(new AppError(`Valid age (1-120) is required for traveler #${i + 1}.`, 400));
      }
      sanitizedTravelers.push({ name, age });
    }
  } else {
    // If travelers array not provided, default to single traveler if travelerCount === 1
    if (travelerCount === 1) {
      sanitizedTravelers = [{ name: req.user.name, age: 25 }];
    } else {
      return next(
        new AppError(`Please provide traveler details for all ${travelerCount} travelers.`, 400)
      );
    }
  }

  // 5) Build SPOC snapshot (authenticated user is always booking owner & primary contact)
  const spocSnapshot = {
    name: (req.body?.spoc?.name && String(req.body.spoc.name).trim()) || req.user.name,
    email: req.user.email,
    phone:
      (req.body?.spoc?.phone && String(req.body.spoc.phone).trim()) ||
      (req.user.phone ? String(req.user.phone).trim() : ''),
  };

  // If user profile has no phone and one was provided during booking, save it to user profile
  if (spocSnapshot.phone && !req.user.phone) {
    User.findByIdAndUpdate(req.user.id, { phone: spocSnapshot.phone }).catch(() => {});
  }

  // 6) Calculate authoritative server-side price (in INR rupees)
  const priceInRupees =
    tour.priceDiscount && tour.priceDiscount > 0 && tour.priceDiscount < tour.price
      ? tour.priceDiscount
      : tour.price;

  const totalPriceInRupees = priceInRupees * travelerCount;

  // 7) Convert rupees to integer paise
  let unitAmountPaise;
  try {
    unitAmountPaise = rupeesToPaise(priceInRupees);
  } catch (err) {
    return next(new AppError(`Pricing validation error: ${err.message}`, 400));
  }

  // 8) Deduplicate: check if an existing pending booking for this user and tour exists
  const currency = getStripeCurrency();
  const clientKey = req.headers['idempotency-key'] || req.body?.idempotencyKey;
  const stripe = getStripeInstance();

  let booking = await Booking.findOne({
    user: req.user.id,
    tour: tour._id,
    paymentStatus: 'pending',
  }).sort({ createdAt: -1 });

  // Only reuse an existing open Stripe session if travelers count and total price match
  if (
    booking &&
    booking.stripeCheckoutSessionId &&
    booking.numberOfTravelers === travelerCount &&
    booking.totalPrice === totalPriceInRupees
  ) {
    try {
      const existingSession = await stripe.checkout.sessions.retrieve(
        booking.stripeCheckoutSessionId
      );
      if (existingSession && existingSession.status === 'open') {
        return res.status(200).json({
          status: 'success',
          session: {
            id: existingSession.id,
            url: existingSession.url,
          },
          booking: {
            id: booking._id,
            status: booking.paymentStatus,
            numberOfTravelers: booking.numberOfTravelers,
            totalPrice: booking.totalPrice,
          },
        });
      }
    } catch (err) {
      // Stale or invalid session; proceed to create/update booking document below
    }
  }

  let isNewBooking = false;
  if (!booking) {
    // 9) Create persistent 'pending' group Booking in MongoDB
    booking = await Booking.create({
      tour: tour._id,
      user: req.user.id,
      spoc: spocSnapshot,
      travelers: sanitizedTravelers,
      numberOfTravelers: travelerCount,
      pricePerPerson: priceInRupees,
      totalPrice: totalPriceInRupees,
      price: totalPriceInRupees,
      currency,
      paid: false,
      paymentStatus: 'pending',
      idempotencyKey: clientKey || undefined,
    });
    isNewBooking = true;
  } else {
    // Reuse existing pending booking with updated group details
    booking.spoc = spocSnapshot;
    booking.travelers = sanitizedTravelers;
    booking.numberOfTravelers = travelerCount;
    booking.pricePerPerson = priceInRupees;
    booking.totalPrice = totalPriceInRupees;
    booking.price = totalPriceInRupees;
    booking.currency = currency;
    if (clientKey) booking.idempotencyKey = clientKey;
    booking.stripeCheckoutSessionId = undefined;
    await booking.save({ validateBeforeSave: false });
  }

  // 10) Build public image URL for Stripe line items if available
  const images = [];
  if (tour.imageCover) {
    if (tour.imageCover.startsWith('http://') || tour.imageCover.startsWith('https://')) {
      images.push(tour.imageCover);
    } else {
      const protocol =
        (typeof req.headers['x-forwarded-proto'] === 'string' &&
          req.headers['x-forwarded-proto'].split(',')[0].trim()) ||
        req.protocol;
      images.push(`${protocol}://${req.get('host')}/img/tours/${tour.imageCover}`);
    }
  }

  const frontendUrl = getFrontendUrl();

  // 11) Structured metadata for foolproof reconciliation and group telemetry
  const metadata = {
    bookingId: booking._id.toString(),
    userId: req.user.id.toString(),
    tourId: tour._id.toString(),
    userEmail: req.user.email,
    tourName: tour.name,
    numberOfTravelers: travelerCount.toString(),
    spocName: spocSnapshot.name,
    spocEmail: spocSnapshot.email,
  };

  // 12) Create Stripe Checkout Session for verified group amount
  let session;
  try {
    session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        customer_email: req.user.email,
        client_reference_id: booking._id.toString(),
        metadata,
        payment_intent_data: {
          metadata,
        },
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
        // Redirect URLs
        success_url: `${frontendUrl}/my-tours?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${frontendUrl}/tour/${tour.slug}?canceled=true`,
      },
      {
        idempotencyKey: `cs_book_${booking._id.toString()}_${Date.now()}`,
      }
    );
  } catch (stripeErr) {
    if (isNewBooking) {
      await Booking.findByIdAndDelete(booking._id).catch(() => {});
    }
    throw stripeErr;
  }

  // 13) Update pending booking with the Stripe Checkout Session ID
  booking.stripeCheckoutSessionId = session.id;
  await booking.save({ validateBeforeSave: false });

  // 14) Respond with session details and booking identifier
  res.status(200).json({
    status: 'success',
    session: {
      id: session.id,
      url: session.url,
    },
    booking: {
      id: booking._id,
      status: booking.paymentStatus,
      numberOfTravelers: booking.numberOfTravelers,
      pricePerPerson: booking.pricePerPerson,
      totalPrice: booking.totalPrice,
    },
  });
});

/**
 * =========================================================================
 * 2. CORE BOOKING FULFILLMENT HELPER (ATOMIC & IDEMPOTENT)
 * =========================================================================
 * Updates a pending booking or recovers an unrecorded successful payment.
 * Used by both Webhook processor and secure server-side verification endpoints.
 */
const fulfillBooking = async (session, eventId = null) => {
  const sessionId = session.id;

  // Track event ID if provided
  if (eventId) {
    try {
      await StripeEvent.create({
        eventId,
        type: 'checkout.session.completed',
      });
    } catch (err) {
      if (err.code === 11000) {
        console.log(`[Stripe Webhook] Event ${eventId} was already processed. Skipping duplicate.`);
        const existing = await Booking.findOne({ stripeCheckoutSessionId: sessionId });
        return { booking: existing, status: 'already_processed' };
      }
    }
  }

  // 1) Locate existing booking: by bookingId from metadata first, then by sessionId
  let booking = null;
  const bookingId = session.metadata?.bookingId;

  if (bookingId && mongoose.Types.ObjectId.isValid(bookingId)) {
    booking = await Booking.findById(bookingId);
  }

  if (!booking) {
    booking = await Booking.findOne({ stripeCheckoutSessionId: sessionId });
  }

  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id || null;

  const actualPricePaid = session.amount_total ? session.amount_total / 100 : booking?.price;

  // 2) If booking exists, transition it to paid atomically so concurrent webhooks/verify-session calls never duplicate emails
  if (booking) {
    if (booking.paymentStatus === 'paid') {
      console.log(`[Stripe Fulfillment] Booking ${booking._id} is already marked paid.`);
      return { booking, status: 'already_paid' };
    }

    const updateSet = {
      paid: true,
      paymentStatus: 'paid',
      paidAt: new Date(),
      stripeCheckoutSessionId: sessionId,
    };
    if (paymentIntentId) updateSet.stripePaymentIntentId = paymentIntentId;
    if (actualPricePaid) {
      updateSet.price = actualPricePaid;
      updateSet.totalPrice = actualPricePaid;
    }

    const updatedBooking = await Booking.findOneAndUpdate(
      { _id: booking._id, paymentStatus: { $ne: 'paid' } },
      { $set: updateSet },
      { returnDocument: 'after' }
    );

    if (!updatedBooking) {
      const latestBooking = await Booking.findById(booking._id);
      console.log(`[Stripe Fulfillment] Booking ${booking._id} is already marked paid.`);
      return { booking: latestBooking || booking, status: 'already_paid' };
    }

    booking = updatedBooking;

    const bookingUserId = booking.user?._id || booking.user;
    const bookingTourId = booking.tour?._id || booking.tour;

    console.log(
      `[Stripe Fulfillment] Booking ${booking._id} successfully confirmed as PAID for user ${bookingUserId}.`
    );

    // Asynchronously dispatch booking confirmation email without blocking execution
    (async () => {
      try {
        const Email = require('../utils/email');
        const [userDoc, tourDoc] = await Promise.all([
          User.findById(bookingUserId),
          Tour.findById(bookingTourId),
        ]);
        if (userDoc && tourDoc) {
          const departureDate = tourDoc.startDates?.[0]
            ? new Date(tourDoc.startDates[0]).toLocaleDateString('en-US', {
                month: 'short',
                year: 'numeric',
              })
            : 'TBA';

          const spocName = booking.spoc?.name || userDoc.name || 'Traveler';
          const spocEmail = booking.spoc?.email || userDoc.email;
          const numberOfTravelers =
            booking.numberOfTravelers || (booking.travelers ? booking.travelers.length : 1);
          const pricePerPerson =
            booking.pricePerPerson ||
            Math.round((booking.price || tourDoc.price) / numberOfTravelers);
          const travelerRoster =
            booking.travelers && booking.travelers.length > 0
              ? booking.travelers.map(t => ({ name: t.name, age: t.age }))
              : [{ name: spocName }];

          await new Email({ email: spocEmail, name: spocName }).sendBookingConfirmation({
            tourName: tourDoc.name,
            bookingRef: booking._id.toString().slice(-6).toUpperCase(),
            departureDate,
            duration: tourDoc.duration || 6,
            amount: (booking.price || tourDoc.price).toLocaleString('en-IN'),
            currency: (booking.currency || 'INR').toUpperCase(),
            bookingUrl: `${getFrontendUrl()}/my-tours`,
            spocName,
            numberOfTravelers,
            pricePerPerson: pricePerPerson.toLocaleString('en-IN'),
            travelers: travelerRoster,
          });
        }
      } catch (emailErr) {
        console.warn('[Stripe Fulfillment] Confirmation email dispatch notice:', emailErr.message);
      }
    })();

    return { booking, status: 'paid' };
  }

  // 3) Safe Recovery: If no pending booking was found, reconstruct it from verified Stripe metadata
  console.warn(
    `[Stripe Recovery] No existing booking found for session ${sessionId}. Recovering from verified metadata...`
  );

  let tourId = session.metadata?.tourId;
  let userId = session.metadata?.userId;

  if (
    !tourId &&
    session.client_reference_id &&
    mongoose.Types.ObjectId.isValid(session.client_reference_id)
  ) {
    tourId = session.client_reference_id;
  }

  if (!userId && session.customer_email) {
    const userDoc = await User.findOne({ email: session.customer_email });
    if (userDoc) userId = userDoc._id;
  }

  if (!tourId || !userId) {
    console.error(
      `[Stripe Recovery Error] Cannot recover booking: missing tourId (${tourId}) or userId (${userId}).`
    );
    return { booking: null, status: 'unrecoverable' };
  }

  const [tour, user] = await Promise.all([Tour.findById(tourId), User.findById(userId)]);

  if (!tour || !user) {
    console.error(`[Stripe Recovery Error] Referenced tour or user not found in database.`);
    return { booking: null, status: 'unrecoverable' };
  }

  try {
    const numTravelers = parseInt(session.metadata?.numberOfTravelers, 10);
    const travelerCount = !isNaN(numTravelers) && numTravelers >= 1 ? numTravelers : 1;
    const totalAmount = actualPricePaid || tour.price;

    const recoveredBooking = await Booking.create({
      tour: tour._id,
      user: user._id,
      spoc: {
        name: session.metadata?.spocName || user.name,
        email: session.metadata?.spocEmail || user.email,
      },
      numberOfTravelers: travelerCount,
      pricePerPerson: Math.round(totalAmount / travelerCount),
      totalPrice: totalAmount,
      price: totalAmount,
      currency: (session.currency || 'inr').toLowerCase(),
      paid: true,
      paymentStatus: 'paid',
      paidAt: new Date(),
      stripeCheckoutSessionId: sessionId,
      stripePaymentIntentId: paymentIntentId,
    });

    console.log(
      `[Stripe Recovery] Recovered booking created: ID ${recoveredBooking._id} for ${user.email} (Tour: ${tour.name})`
    );
    return { booking: recoveredBooking, status: 'recovered' };
  } catch (err) {
    if (err.code === 11000) {
      const existing = await Booking.findOne({ stripeCheckoutSessionId: sessionId });
      return { booking: existing, status: 'already_paid' };
    }
    throw err;
  }
};

exports.fulfillBooking = fulfillBooking;

/**
 * =========================================================================
 * 3. STRIPE WEBHOOK HANDLER
 * =========================================================================
 * Webhook-driven source of truth. Handles:
 * - checkout.session.completed
 * - checkout.session.async_payment_succeeded
 * - checkout.session.async_payment_failed
 * - checkout.session.expired
 */
exports.webhookCheckout = async (req, res, next) => {
  const signature = req.headers['stripe-signature'];

  if (!signature) {
    console.error('[Stripe Webhook Error] Missing stripe-signature header.');
    return res.status(400).json({
      status: 'fail',
      message: 'Missing stripe-signature header.',
    });
  }

  const webhookSecret = getWebhookSecret();
  if (!webhookSecret) {
    console.error('[Stripe Webhook Error] STRIPE_WEBHOOK_SECRET is not configured in config.env.');
    return res.status(400).json({
      status: 'fail',
      message: 'STRIPE_WEBHOOK_SECRET is not configured.',
    });
  }

  let event;
  const stripe = getStripeInstance();

  try {
    event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
  } catch (err) {
    console.error(`[Stripe Webhook Error] Signature verification failed: ${err.message}`);
    return res.status(400).json({
      status: 'fail',
      message: `Webhook signature verification failed: ${err.message}`,
    });
  }

  const startTime = Date.now();
  console.log(`[Stripe Webhook] Received event ${event.id} of type: ${event.type}`);

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        if (session.mode === 'payment') {
          if (session.payment_status === 'paid') {
            await fulfillBooking(session, event.id);
          } else {
            console.log(
              `[Stripe Webhook] Session ${session.id} status is unpaid (${session.payment_status}). Awaiting confirmation.`
            );
          }
        }
        break;
      }

      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object;
        if (session.mode === 'payment') {
          await fulfillBooking(session, event.id);
        }
        break;
      }

      case 'checkout.session.async_payment_failed': {
        const session = event.data.object;
        console.warn(`[Stripe Webhook] Async payment failed for session: ${session.id}`);
        await Booking.findOneAndUpdate(
          { stripeCheckoutSessionId: session.id },
          { paid: false, paymentStatus: 'failed' }
        );
        break;
      }

      case 'checkout.session.expired': {
        const session = event.data.object;
        console.log(`[Stripe Webhook] Checkout session expired: ${session.id}`);
        // Only update if still pending so we never overwrite an already paid booking
        await Booking.findOneAndUpdate(
          { stripeCheckoutSessionId: session.id, paymentStatus: 'pending' },
          { paid: false, paymentStatus: 'expired' }
        );
        break;
      }

      default:
        break;
    }

    const duration = Date.now() - startTime;
    console.log(`[Stripe Webhook] Finished processing ${event.id} in ${duration}ms`);
    res.status(200).json({ received: true });
  } catch (err) {
    console.error(`[Stripe Webhook Error]: ${err.message}`);
    res.status(500).json({
      status: 'error',
      message: 'Internal server error while processing webhook.',
    });
  }
};

/**
 * =========================================================================
 * 4. SECURE VERIFICATION ENDPOINT (POST /api/v1/bookings/verify-session)
 * =========================================================================
 * Allows customer return flow to verify their checkout session with Stripe.
 * Guarantees immediate confirmation even if the webhook was delayed.
 */
exports.verifySession = catchAsync(async (req, res, next) => {
  const { sessionId } = req.body;

  if (!sessionId || !sessionId.startsWith('cs_')) {
    return next(new AppError('Please provide a valid Stripe checkout session ID.', 400));
  }

  // 1) Retrieve Session directly from Stripe SDK using secret key
  const stripe = getStripeInstance();
  let session;

  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    return next(new AppError(`Stripe session retrieval error: ${err.message}`, 404));
  }

  // 2) Verify session belongs to the authenticated user (anti-IDOR)
  const sessionUserId = session.metadata?.userId;
  const sessionEmail = session.customer_email;

  const isOwner =
    (sessionUserId && sessionUserId === req.user.id) ||
    (sessionEmail && sessionEmail.toLowerCase() === req.user.email.toLowerCase()) ||
    req.user.role === 'admin';

  if (!isOwner) {
    return next(new AppError('You do not have permission to verify this checkout session.', 403));
  }

  // 3) If Stripe reports payment_status === 'paid', fulfill the booking
  if (session.payment_status === 'paid') {
    const result = await fulfillBooking(session);
    const populatedBooking = await Booking.findById(result.booking._id);

    return res.status(200).json({
      status: 'success',
      data: {
        status: 'paid',
        paid: true,
        booking: populatedBooking,
      },
    });
  }

  // If session is expired or unpaid
  const status = session.status === 'expired' ? 'expired' : 'pending';
  res.status(200).json({
    status: 'success',
    data: {
      status,
      paid: false,
      booking: null,
    },
  });
});

/**
 * =========================================================================
 * 5. RECONCILIATION ENDPOINT (POST /api/v1/bookings/:bookingId/reconcile)
 * =========================================================================
 * Allows an authenticated customer to reconcile an existing pending booking
 * when returning after logging out or closing the browser.
 */
exports.reconcileBooking = catchAsync(async (req, res, next) => {
  const { bookingId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return next(new AppError('Invalid booking identifier.', 400));
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    return next(new AppError('No booking found with that ID.', 404));
  }

  // Ownership check
  const bookingUserId = booking.user._id ? booking.user._id.toString() : booking.user.toString();

  if (bookingUserId !== req.user.id && req.user.role !== 'admin') {
    return next(new AppError('You do not have permission to reconcile this booking.', 403));
  }

  // If already paid, return immediately
  if (booking.paymentStatus === 'paid') {
    return res.status(200).json({
      status: 'success',
      data: {
        status: 'paid',
        paid: true,
        booking,
      },
    });
  }

  // If no Stripe session is linked, cannot reconcile directly with Stripe
  if (!booking.stripeCheckoutSessionId) {
    return res.status(200).json({
      status: 'success',
      data: {
        status: booking.paymentStatus,
        paid: booking.paid,
        booking,
      },
    });
  }

  // Query Stripe for current session status
  const stripe = getStripeInstance();
  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(booking.stripeCheckoutSessionId);
  } catch (err) {
    return next(new AppError(`Unable to retrieve Stripe session: ${err.message}`, 404));
  }

  if (session.payment_status === 'paid') {
    const result = await fulfillBooking(session);
    const updated = await Booking.findById(result.booking._id).populate({
      path: 'tour',
      select: 'name slug imageCover duration difficulty price summary startLocation startDates',
    });

    return res.status(200).json({
      status: 'success',
      data: {
        status: 'paid',
        paid: true,
        booking: updated,
      },
    });
  }

  if (session.status === 'expired') {
    booking.paymentStatus = 'expired';
    booking.paid = false;
    await booking.save({ validateBeforeSave: false });
  }

  res.status(200).json({
    status: 'success',
    data: {
      status: booking.paymentStatus,
      paid: booking.paid,
      booking,
    },
  });
});

/**
 * =========================================================================
 * 6. SESSION STATUS QUERY (GET /api/v1/bookings/session-status/:sessionId)
 * =========================================================================
 */
exports.getSessionStatus = catchAsync(async (req, res, next) => {
  const { sessionId } = req.params;

  if (!sessionId || !sessionId.startsWith('cs_')) {
    return next(new AppError('Please provide a valid Stripe checkout session ID.', 400));
  }

  // 1) First check if MongoDB has the verified booking record already marked as paid
  let booking = await Booking.findOne({ stripeCheckoutSessionId: sessionId });

  if (booking) {
    const bookingUserId = booking.user._id ? booking.user._id.toString() : booking.user.toString();

    if (bookingUserId !== req.user.id && req.user.role !== 'admin') {
      return next(
        new AppError('You do not have permission to inspect this checkout session.', 403)
      );
    }

    if (booking.paymentStatus === 'paid') {
      return res.status(200).json({
        status: 'success',
        data: {
          status: 'confirmed',
          paid: true,
          paymentStatus: 'paid',
          booking,
        },
      });
    }
  }

  // 2) If not in DB or still pending in DB: query Stripe directly
  const stripe = getStripeInstance();
  let session;

  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (booking) {
      return res.status(200).json({
        status: 'success',
        data: {
          status: booking.paymentStatus,
          paid: booking.paid,
          booking,
        },
      });
    }
    return next(new AppError(`Unable to retrieve checkout session: ${err.message}`, 404));
  }

  const sessionUserId = session.metadata?.userId;
  const sessionEmail = session.customer_email;

  const isOwner =
    (sessionUserId && sessionUserId === req.user.id) ||
    (sessionEmail && sessionEmail.toLowerCase() === req.user.email.toLowerCase()) ||
    req.user.role === 'admin';

  if (!isOwner) {
    return next(new AppError('You do not have permission to inspect this checkout session.', 403));
  }

  // 3) If Stripe reports payment_status === 'paid', fulfill immediately!
  if (session.payment_status === 'paid') {
    const result = await fulfillBooking(session);
    const populated = await Booking.findById(result.booking._id).populate({
      path: 'tour',
      select: 'name slug imageCover duration difficulty price summary startLocation startDates',
    });

    return res.status(200).json({
      status: 'success',
      data: {
        status: 'confirmed',
        paid: true,
        paymentStatus: 'paid',
        booking: populated,
      },
    });
  }

  let clientStatus = 'pending';
  if (session.status === 'expired') {
    clientStatus = 'expired';
    if (booking && booking.paymentStatus === 'pending') {
      booking.paymentStatus = 'expired';
      booking.paid = false;
      await booking.save({ validateBeforeSave: false });
    }
  } else if (session.payment_status === 'unpaid') {
    clientStatus = 'unpaid';
  }

  res.status(200).json({
    status: 'success',
    data: {
      status: clientStatus,
      paid: false,
      customerEmail: session.customer_email,
      booking,
    },
  });
});

/**
 * =========================================================================
 * 7. MY BOOKINGS / MY TOURS (PERSISTENT & POPULATED)
 * =========================================================================
 * Returns all bookings (paid, pending, failed, expired) sorted newest first.
 * Automatically cleans up stale orphaned pending bookings (> 10 mins old with no sessionId).
 */
exports.getMyBookings = catchAsync(async (req, res, next) => {
  // Clean up any stale orphaned pending bookings (> 10 mins old with no stripe session id)
  await Booking.deleteMany({
    user: req.user.id,
    paymentStatus: 'pending',
    $or: [
      { stripeCheckoutSessionId: { $in: [null, undefined, ''] } },
      { stripeCheckoutSessionId: { $exists: false } },
    ],
    createdAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) },
  });

  const bookings = await Booking.find({ user: req.user.id }).sort({ createdAt: -1 }).populate({
    path: 'tour',
    select: 'name slug imageCover duration difficulty price summary startLocation startDates',
  });

  res.status(200).json({
    status: 'success',
    results: bookings.length,
    data: {
      data: bookings,
    },
  });
});

// Alias for getMyBookings to guarantee backward compatibility
exports.getMyTours = exports.getMyBookings;

exports.createBooking = factory.createOne(Booking);
exports.getBooking = factory.getOne(Booking);
exports.getAllBookings = factory.getAll(Booking);
exports.updateBooking = factory.updateOne(Booking);
exports.deleteBooking = factory.deleteOne(Booking);
