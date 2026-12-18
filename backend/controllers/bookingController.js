const mongoose = require('mongoose');
const Booking = require('../models/bookingModel');
const Tour = require('../models/tourModel');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');
const factory = require('./handlerFactory');
const { createCheckoutSession } = require('../services/booking/checkoutService');
const { fulfillBooking } = require('../services/booking/fulfillmentService');
const { processWebhookEvent } = require('../services/booking/webhookService');
const {
  requestBookingRefund,
  cancelAndRefundBooking,
} = require('../services/booking/refundService');
const {
  verifyCheckoutSession,
  reconcileBookingById,
  getSessionStatusReadOnly,
  getUserBookings,
  updateBookingMetadataSafe,
  deleteUnpaidBookingSafe,
  listPaymentDiscrepancies,
  resolveDiscrepancy,
} = require('../services/booking/reconciliationService');

exports.getCheckoutSession = catchAsync(async (req, res, next) => {
  const protocol =
    (typeof req.headers['x-forwarded-proto'] === 'string' &&
      req.headers['x-forwarded-proto'].split(',')[0].trim()) ||
    req.protocol;

  const result = await createCheckoutSession({
    tourId: req.params.tourId,
    user: req.user,
    body: req.body,
    rawHeaderKey: req.headers['idempotency-key'],
    protocol,
    host: req.get('host'),
  });

  res.status(200).json(result);
});

exports.fulfillBooking = fulfillBooking;

exports.webhookCheckout = async (req, res) => {
  const result = await processWebhookEvent({
    rawBody: req.body,
    signature: req.headers['stripe-signature'],
  });

  if (result.headers) {
    for (const [key, val] of Object.entries(result.headers)) {
      res.setHeader(key, val);
    }
  }

  return res.status(result.statusCode).json(result.body);
};

exports.verifySession = catchAsync(async (req, res) => {
  const { statusCode, payload } = await verifyCheckoutSession({
    sessionId: req.body?.sessionId,
    user: req.user,
  });
  res.status(statusCode).json(payload);
});

exports.reconcileBooking = catchAsync(async (req, res) => {
  const { statusCode, payload } = await reconcileBookingById({
    bookingId: req.params.bookingId,
    user: req.user,
  });
  res.status(statusCode).json(payload);
});

exports.getSessionStatus = catchAsync(async (req, res) => {
  const data = await getSessionStatusReadOnly({
    sessionId: req.params.sessionId,
    user: req.user,
  });
  res.status(200).json({ status: 'success', data });
});

exports.getMyBookings = catchAsync(async (req, res) => {
  const bookings = await getUserBookings(req.user.id);
  res.status(200).json({
    status: 'success',
    results: bookings.length,
    data: { data: bookings },
  });
});

exports.getMyTours = exports.getMyBookings;

/**
 * Protected admin booking creation: derives authoritative price from Tour and enforces
 * initial pending/unpaid state so financial records cannot be forged via generic CRUD.
 */
exports.createBooking = catchAsync(async (req, res, next) => {
  if (req.body?.paid !== undefined || req.body?.paymentStatus !== undefined) {
    return next(
      new AppError(
        'Cannot set paid or paymentStatus directly on booking creation. Payments must be verified via Stripe.',
        400
      )
    );
  }

  const tourId = req.body?.tour;
  const userId = req.body?.user || req.user.id;
  if (!mongoose.Types.ObjectId.isValid(tourId) || !mongoose.Types.ObjectId.isValid(userId)) {
    return next(new AppError('Valid tour and user IDs are required.', 400));
  }

  const tour = await Tour.findById(tourId);
  if (!tour) {
    return next(new AppError('No tour found with that ID.', 404));
  }

  const travelers = Array.isArray(req.body?.travelers) ? req.body.travelers : [];
  const count =
    travelers.length > 0 ? travelers.length : parseInt(req.body?.numberOfTravelers || 1, 10);
  if (!Number.isInteger(count) || count < 1 || count > (tour.maxGroupSize || 12)) {
    return next(new AppError('Invalid traveler count for this tour.', 400));
  }

  const unitPrice =
    tour.priceDiscount && tour.priceDiscount > 0 && tour.priceDiscount < tour.price
      ? tour.priceDiscount
      : tour.price;
  const total = unitPrice * count;

  const doc = await Booking.create({
    tour: tour._id,
    user: userId,
    spoc: req.body?.spoc,
    travelers,
    numberOfTravelers: count,
    pricePerPerson: unitPrice,
    totalPrice: total,
    price: total,
    currency: 'inr',
    paid: false,
    paymentStatus: 'pending',
  });

  res.status(201).json({
    status: 'success',
    data: { data: doc },
  });
});

exports.getBooking = factory.getOne(Booking);
exports.getAllBookings = factory.getAll(Booking);

exports.updateBooking = catchAsync(async (req, res) => {
  const doc = await updateBookingMetadataSafe({
    bookingId: req.params.id,
    body: req.body,
  });
  res.status(200).json({
    status: 'success',
    data: { data: doc },
  });
});

exports.deleteBooking = catchAsync(async (req, res) => {
  await deleteUnpaidBookingSafe(req.params.id);
  res.status(204).json({ status: 'success', data: null });
});

exports.refundBooking = catchAsync(async (req, res) => {
  const { statusCode, payload } = await requestBookingRefund({
    bookingId: req.params.id,
    actor: req.user,
    reason: req.body?.reason,
  });
  res.status(statusCode).json(payload);
});

exports.cancelAndRefundBooking = catchAsync(async (req, res) => {
  const { statusCode, payload } = await cancelAndRefundBooking({
    bookingId: req.params.id,
    actor: req.user,
    reason: req.body?.reason,
  });
  res.status(statusCode).json(payload);
});

exports.getPaymentDiscrepancies = catchAsync(async (req, res) => {
  const discrepancies = await listPaymentDiscrepancies(req.query?.status || 'open');
  res.status(200).json({
    status: 'success',
    results: discrepancies.length,
    data: { data: discrepancies },
  });
});

exports.resolvePaymentDiscrepancy = catchAsync(async (req, res) => {
  const updated = await resolveDiscrepancy({
    discrepancyId: req.params.discrepancyId,
    adminUser: req.user,
    status: req.body?.status || 'resolved',
    resolutionNote: req.body?.resolutionNote,
  });
  res.status(200).json({
    status: 'success',
    data: { data: updated },
  });
});
