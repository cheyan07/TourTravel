const AppError = require('./../utils/appError');

const handleCastErrorDB = err => {
  const message = `Invalid ${err.path}: ${err.value}.`;
  return new AppError(message, 400);
};

const handleDuplicateFieldsDB = err => {
  let value = '';
  let field = '';
  if (err.keyValue) {
    field = Object.keys(err.keyValue)[0] || '';
    value = Object.values(err.keyValue).join(', ');
  } else {
    const rawMsg =
      err.errmsg || err.message || (err.errorResponse && err.errorResponse.errmsg) || '';
    const match = rawMsg.match(/(["'])(\\?.)*?\1/);
    value = match ? match[0] : 'entered value';
  }

  const rawMsg = err.errmsg || err.message || (err.errorResponse && err.errorResponse.errmsg) || '';

  // Suppress internal collection/index names on user email collisions
  if (
    field === 'email' ||
    /email/i.test(rawMsg) ||
    /users/i.test(rawMsg) ||
    /travelTour\.users/i.test(rawMsg)
  ) {
    return new AppError('User already exists.', 400);
  }

  if (
    (err.keyValue && 'tour' in err.keyValue && 'user' in err.keyValue) ||
    /tour_1_user_1/i.test(rawMsg)
  ) {
    return new AppError('You have already submitted a review for this tour.', 400);
  }

  const message = `Duplicate field value: ${value}. Please use another value!`;
  return new AppError(message, 400);
};

const handleValidationErrorDB = err => {
  const errors = Object.values(err.errors).map(el => el.message);
  return new AppError(`Invalid input data. ${errors.join('. ')}`, 400);
};

const handleJWTError = () => new AppError('Invalid token. Please log in again!', 401);

const handleJWTExpiredError = () =>
  new AppError('Your token has expired! Please log in again.', 401);

const buildRetryPayload = err =>
  typeof err.retryAfter === 'number' && err.retryAfter > 0 ? { retryAfter: err.retryAfter } : {};

const sendErrorDev = (err, req, res) => {
  const retryPayload = buildRetryPayload(err);

  if (req.originalUrl.startsWith('/api')) {
    return res.status(err.statusCode).json({
      status: err.status,
      error: err,
      message: err.message,
      ...retryPayload,
      stack: err.stack,
    });
  }

  console.error('ERROR 💥', err);
  return res.status(err.statusCode).json({
    status: err.status,
    message: err.message,
    ...retryPayload,
  });
};

const sendErrorProd = (err, req, res) => {
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
      ...buildRetryPayload(err),
    });
  }

  console.error('ERROR 💥', err);
  return res.status(500).json({
    status: 'error',
    message: 'Something went very wrong!',
  });
};

module.exports = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  let error = { ...err };
  error.message = err.message;
  error.name = err.name;
  error.code = err.code;
  error.retryAfter = err.retryAfter;

  if (error.name === 'CastError') error = handleCastErrorDB(error);
  if (error.code === 11000) error = handleDuplicateFieldsDB(error);
  if (error.name === 'ValidationError') error = handleValidationErrorDB(error);
  if (error.name === 'JsonWebTokenError') error = handleJWTError();
  if (error.name === 'TokenExpiredError') error = handleJWTExpiredError();

  if (process.env.NODE_ENV === 'development') {
    sendErrorDev(error, req, res);
  } else {
    sendErrorProd(error, req, res);
  }
};
