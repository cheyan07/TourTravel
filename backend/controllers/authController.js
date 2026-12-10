const crypto = require('crypto');
const { promisify } = require('util');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const User = require('./../models/userModel');
const PendingEmailVerification = require('./../models/pendingVerificationModel');
const catchAsync = require('./../utils/catchAsync');
const AppError = require('./../utils/appError');
const Email = require('./../utils/email');
const { getFrontendUrl } = require('./../utils/stripe');
const { normalizeEmail } = require('./../utils/rateLimitKey');
const {
  isHttpsRequest,
  issueCsrfToken,
  clearCsrfCookie,
  hasExplicitBearerHeader,
} = require('./../middleware/csrfProtection');
const { issueSignupOtp, verifyAndConsumeSignupOtp } = require('./../services/rateLimit/otpService');
const {
  reserveLoginAttempt,
  releaseLoginAttempt,
  consumePasswordResetQuota,
  applyRateLimitHeaders,
  sendRateLimitResponse,
  getClientIp,
} = require('./../services/rateLimit/authRateLimitService');

// Valid pre-computed bcrypt hash used for constant-time timing parity when an email does not exist
const DUMMY_BCRYPT_HASH = '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
const waitMs = ms => new Promise(resolve => setTimeout(resolve, ms));

const buildJwtCookieOptions = (req, extra = {}) => {
  const isHttps = isHttpsRequest(req);
  return {
    httpOnly: true,
    path: '/',
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    ...extra,
  };
};

const signToken = id => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '90d',
  });
};

const createSendToken = (user, statusCode, req, res) => {
  const token = signToken(user._id);
  const cookieDays = parseInt(process.env.JWT_COOKIE_EXPIRES_IN, 10) || 90;
  const expiresAt = new Date(Date.now() + cookieDays * 24 * 60 * 60 * 1000);

  res.cookie('jwt', token, buildJwtCookieOptions(req, { expires: expiresAt }));
  const csrfToken = issueCsrfToken(req, res);

  user.password = undefined;

  res.status(statusCode).json({
    status: 'success',
    token,
    csrfToken,
    data: {
      user,
    },
  });
};

exports.getCsrfToken = (req, res) => {
  const csrfToken = issueCsrfToken(req, res);
  res.status(200).json({
    status: 'success',
    csrfToken,
  });
};

exports.requestSignupOtp = catchAsync(async (req, res, next) => {
  try {
    const result = await issueSignupOtp({
      email: req.body?.email,
      name: req.body?.name,
      clientIp: getClientIp(req),
      requireExistingPending: false,
    });

    applyRateLimitHeaders(res, result.rateLimitHeaders);
    return res.status(200).json({
      status: 'success',
      message: 'Verification code sent to your email address.',
      data: {
        email: result.email,
        expiresInMinutes: result.expiresInMinutes,
        cooldownSeconds: result.cooldownSeconds,
      },
    });
  } catch (err) {
    if (err.statusCode === 429) {
      return sendRateLimitResponse(res, err);
    }
    return next(err);
  }
});

exports.resendSignupOtp = catchAsync(async (req, res, next) => {
  try {
    const result = await issueSignupOtp({
      email: req.body?.email,
      name: req.body?.name,
      clientIp: getClientIp(req),
      requireExistingPending: true,
    });

    applyRateLimitHeaders(res, result.rateLimitHeaders);
    return res.status(200).json({
      status: 'success',
      message: 'A new verification code has been sent to your email address.',
      data: {
        email: result.email,
        expiresInMinutes: result.expiresInMinutes,
        cooldownSeconds: result.cooldownSeconds,
      },
    });
  } catch (err) {
    if (err.statusCode === 429) {
      return sendRateLimitResponse(res, err);
    }
    return next(err);
  }
});

exports.completeSignup = catchAsync(async (req, res, next) => {
  const { email, otp, name, password, passwordConfirm } = req.body;

  if (!email || !otp) {
    return next(new AppError('Please provide both email and 6-digit verification code.', 400));
  }

  const normalizedEmail = normalizeEmail(email);
  const trimmedOtp = String(otp).trim();

  if (!/^\d{6}$/.test(trimmedOtp)) {
    return next(new AppError('Verification code must be exactly 6 digits.', 400));
  }

  if (!password || !passwordConfirm) {
    return next(new AppError('Please provide password and confirm password.', 400));
  }

  if (password.length < 8) {
    return next(new AppError('Password must contain at least 8 characters.', 400));
  }

  if (password !== passwordConfirm) {
    return next(new AppError('Passwords do not match.', 400));
  }

  let claimed;
  try {
    claimed = await verifyAndConsumeSignupOtp({
      email: normalizedEmail,
      otp: trimmedOtp,
      clientIp: getClientIp(req),
    });
  } catch (err) {
    if (err.statusCode === 429) {
      return sendRateLimitResponse(res, err);
    }
    return next(err);
  }

  const existingUser = await User.findOne({ email: normalizedEmail }).select('+password');
  let activeUser;

  if (existingUser) {
    if (existingUser.isVerified === true) {
      return next(new AppError('User already exists.', 400));
    }

    existingUser.password = password;
    existingUser.passwordConfirm = passwordConfirm;
    existingUser.isVerified = true;
    if (name && String(name).trim() && !existingUser.name) {
      existingUser.name = String(name).trim();
    }
    await existingUser.save();
    activeUser = existingUser;
  } else {
    activeUser = await User.create({
      name: (name && String(name).trim()) || claimed.name || 'Traveler',
      email: normalizedEmail,
      password,
      passwordConfirm,
      isVerified: true,
    });

    try {
      const url = `${getFrontendUrl()}/me`;
      await new Email(activeUser, url).sendWelcome();
    } catch (welcomeErr) {
      console.log('Welcome email sending skipped:', welcomeErr.message);
    }
  }

  await PendingEmailVerification.deleteMany({ email: normalizedEmail });

  createSendToken(activeUser, 201, req, res);
});

exports.signup = catchAsync(async (req, res, next) => {
  return next(
    new AppError(
      'Direct registration without email verification is disabled. Please request a verification code via /api/v1/users/signup/request-otp.',
      400
    )
  );
});

exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body || {};

  if (
    !email ||
    typeof email !== 'string' ||
    !password ||
    typeof password !== 'string' ||
    !email.trim()
  ) {
    return next(new AppError('Please provide email and password!', 400));
  }

  const normalizedEmail = normalizeEmail(email);
  const clientIp = getClientIp(req);

  // Atomically reserve login capacity BEFORE DB lookup and bcrypt to eliminate concurrency races
  const reservation = await reserveLoginAttempt({ email: normalizedEmail, clientIp });
  if (!reservation.allowed) {
    return sendRateLimitResponse(res, reservation);
  }

  let user;
  let isPasswordValid = false;
  try {
    user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (user && user.password) {
      isPasswordValid = await user.correctPassword(password, user.password);
    } else {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    }
  } catch (err) {
    // Release capacity on internal DB/bcrypt errors so genuine users are not penalized
    await releaseLoginAttempt(reservation.reservations);
    return next(err);
  }

  if (!user || !isPasswordValid) {
    // Retain reservation on genuine invalid credentials
    if (reservation.delayMs > 0) {
      await waitMs(reservation.delayMs);
    }
    applyRateLimitHeaders(res, reservation.failureHeaders);
    return next(new AppError('Incorrect email or password', 401));
  }

  // Valid password: release reserved failure quota before sending response
  await releaseLoginAttempt(reservation.reservations);

  if (user.isVerified !== true) {
    applyRateLimitHeaders(res, reservation.successHeaders);
    return res.status(403).json({
      status: 'fail',
      isVerified: false,
      email: user.email,
      name: user.name,
      message: 'Email verification required. Please verify your email before logging in.',
    });
  }

  applyRateLimitHeaders(res, reservation.successHeaders);
  createSendToken(user, 200, req, res);
});

exports.logout = (req, res) => {
  res.clearCookie('jwt', buildJwtCookieOptions(req));
  clearCsrfCookie(req, res);
  res.status(200).json({ status: 'success' });
};

exports.protect = catchAsync(async (req, res, next) => {
  let token;

  // Explicit Bearer header takes strict precedence and never falls back to cookie auth
  if (hasExplicitBearerHeader(req)) {
    const candidate = req.headers.authorization.replace(/^Bearer\s+/i, '').trim();
    if (!candidate || candidate === 'null' || candidate === 'undefined') {
      return next(new AppError('You are not logged in! Please log in to get access.', 401));
    }
    token = candidate;
    req.authTransport = 'bearer';
  } else if (req.cookies?.jwt && req.cookies.jwt !== 'loggedout') {
    token = req.cookies.jwt;
    req.authTransport = 'cookie';
  }

  if (!token) {
    return next(new AppError('You are not logged in! Please log in to get access.', 401));
  }

  const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET, {
    algorithms: ['HS256'],
  });

  const currentUser = await User.findById(decoded.id);
  if (!currentUser) {
    return next(new AppError('The user belonging to this token does no longer exist.', 401));
  }

  if (currentUser.changedPasswordAfter(decoded.iat)) {
    return next(new AppError('User recently changed password! Please log in again.', 401));
  }

  req.user = currentUser;
  res.locals.user = currentUser;
  next();
});

exports.attachCsrfHeader = (req, res, next) => {
  issueCsrfToken(req, res);
  next();
};

exports.restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to perform this action', 403));
    }
    next();
  };
};

exports.requireVerifiedEmail = (req, res, next) => {
  if (!req.user || req.user.isVerified !== true) {
    return next(new AppError('Please verify your email address before making a booking.', 403));
  }
  next();
};

exports.forgotPassword = catchAsync(async (req, res, next) => {
  const normalizedEmail = normalizeEmail(req.body?.email);
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!normalizedEmail || !emailRegex.test(normalizedEmail)) {
    return next(new AppError('Please provide a valid email address.', 400));
  }

  const clientIp = getClientIp(req);
  const quota = await consumePasswordResetQuota({
    email: normalizedEmail,
    clientIp,
  });

  if (!quota.allowed) {
    return sendRateLimitResponse(res, quota);
  }

  applyRateLimitHeaders(res, quota.rateLimitHeaders);

  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    return res.status(200).json({
      status: 'success',
      message: 'If an account with that email exists, password reset instructions have been sent.',
    });
  }

  const resetToken = user.createPasswordResetToken();
  await user.save({ validateBeforeSave: false });

  try {
    const resetURL = `${getFrontendUrl()}/reset-password/${resetToken}`;
    await new Email(user, resetURL).sendPasswordReset();

    return res.status(200).json({
      status: 'success',
      message: 'If an account with that email exists, password reset instructions have been sent.',
    });
  } catch (err) {
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save({ validateBeforeSave: false });

    return next(new AppError('There was an error sending the email. Try again later!', 500));
  }
});

exports.resetPassword = catchAsync(async (req, res, next) => {
  const hashedToken = crypto.createHash('sha256').update(req.params.token).digest('hex');

  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new AppError('Token is invalid or has expired', 400));
  }

  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  createSendToken(user, 200, req, res);
});

exports.updatePassword = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user.id).select('+password');

  if (!(await user.correctPassword(req.body.passwordCurrent, user.password))) {
    return next(new AppError('Your current password is wrong.', 401));
  }

  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  await user.save();

  createSendToken(user, 200, req, res);
});
