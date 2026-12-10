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
const { issueSignupOtp, verifyAndConsumeSignupOtp } = require('./../services/rateLimit/otpService');
const {
  checkLoginRateLimit,
  recordLoginFailure,
  consumePasswordResetQuota,
  applyRateLimitHeaders,
  sendRateLimitResponse,
  getClientIp,
} = require('./../services/rateLimit/authRateLimitService');

// Valid pre-computed bcrypt hash used for constant-time timing parity when an email does not exist
const DUMMY_BCRYPT_HASH = '$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW';
const waitMs = ms => new Promise(resolve => setTimeout(resolve, ms));

const isHttpsRequest = req => {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim().toLowerCase() : '';
  return Boolean(req.secure || proto === 'https');
};

const buildCookieOptions = (req, expires) => {
  const isHttps = isHttpsRequest(req);
  return {
    expires,
    httpOnly: true, // Prevents cookie from being accessed via JavaScript (XSS protection)
    path: '/',
    // Send cookie only over HTTPS in production and allow cross-origin SPA requests (SameSite=None requires Secure)
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
  };
};

// Function that creates a JWT token for a user
// id -> unique ID of the user from database
const signToken = id => {
  // jwt.sign() generates a token
  return jwt.sign(
    { id }, // Data stored inside token (user ID)
    process.env.JWT_SECRET, // Secret key to sign the token
    {
      expiresIn: process.env.JWT_EXPIRES_IN, // Token expiration time
    }
  );
};

// Function that creates JWT token, sends it as a cookie,
// and sends user data in the response
const createSendToken = (user, statusCode, req, res) => {
  const token = signToken(user._id); // Create a JWT token using user ID

  // Send JWT token to browser as a cookie
  const expiresAt = new Date(
    Date.now() + (parseInt(process.env.JWT_COOKIE_EXPIRES_IN, 10) || 90) * 24 * 60 * 60 * 1000
  );
  res.cookie('jwt', token, buildCookieOptions(req, expiresAt));

  user.password = undefined; // Remove password field from user object before sending response

  // Send response to client
  res.status(statusCode).json({
    status: 'success',
    token, // Token (useful for APIs / Postman)
    data: {
      user, // User data without password
    },
  });
};

// =============================================================================
// EMAIL OTP REGISTRATION CONTROLLERS
// =============================================================================

/**
 * STEP 1: Request 6-digit email OTP for new user registration or unverified account
 * POST /api/v1/users/signup/request-otp
 */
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

/**
 * Resend 6-digit email OTP for an active pending verification flow
 * POST /api/v1/users/signup/resend-otp
 */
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

/**
 * STEP 2: Validate OTP and complete account creation or unverified user activation
 * POST /api/v1/users/signup/complete
 */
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

  // Check if user account already exists in database
  const existingUser = await User.findOne({ email: normalizedEmail }).select('+password');

  let activeUser;

  if (existingUser) {
    // Verified accounts cannot be overwritten via public signup
    if (existingUser.isVerified === true) {
      return next(new AppError('User already exists.', 400));
    }

    // Existing unverified account: update password, mark verified, invalidate stale sessions
    existingUser.password = password;
    existingUser.passwordConfirm = passwordConfirm;
    existingUser.isVerified = true;
    if (name && String(name).trim() && !existingUser.name) {
      existingUser.name = String(name).trim();
    }
    await existingUser.save();
    activeUser = existingUser;
  } else {
    // New user creation
    activeUser = await User.create({
      name: (name && String(name).trim()) || claimed.name || 'Traveler',
      email: normalizedEmail,
      password,
      passwordConfirm,
      isVerified: true,
    });

    // Send welcome email after confirmed email verification
    try {
      const url = `${getFrontendUrl()}/me`;
      await new Email(activeUser, url).sendWelcome();
    } catch (welcomeErr) {
      console.log('Welcome email sending skipped:', welcomeErr.message);
    }
  }

  // Clean up pending OTP verification records for this email (rolling rate-limit buckets remain intact)
  await PendingEmailVerification.deleteMany({ email: normalizedEmail });

  // Issue authenticated session token
  createSendToken(activeUser, 201, req, res);
});

// Legacy signup controller - directs callers to the mandatory OTP flow
exports.signup = catchAsync(async (req, res, next) => {
  return next(
    new AppError(
      'Direct registration without email verification is disabled. Please request a verification code via /api/v1/users/signup/request-otp.',
      400
    )
  );
});

// Login controller - logs an existing user into the app
exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body || {};

  // 1) Handle malformed/missing inputs cleanly without penalizing failed-login counters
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

  // 2) Enforce Email+IP (5/15m) & IP (30/15m) rolling failed-attempt quotas BEFORE password hashing
  const preCheck = await checkLoginRateLimit({ email: normalizedEmail, clientIp });
  if (!preCheck.allowed) {
    return sendRateLimitResponse(res, preCheck);
  }

  // 3) Look up user & perform constant-time bcrypt verification even when email is absent
  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  let isPasswordValid = false;
  if (user && user.password) {
    isPasswordValid = await user.correctPassword(password, user.password);
  } else {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
  }

  if (!user || !isPasswordValid) {
    const failure = await recordLoginFailure({ email: normalizedEmail, clientIp });
    if (failure.delayMs > 0) {
      await waitMs(failure.delayMs);
    }
    applyRateLimitHeaders(res, failure.rateLimitHeaders);
    return next(new AppError('Incorrect email or password', 401));
  }

  // 4) Mandatory verification enforcement: credentials valid, do not consume failed-login quota
  if (user.isVerified !== true) {
    return res.status(403).json({
      status: 'fail',
      isVerified: false,
      email: user.email,
      name: user.name,
      message: 'Email verification required. Please verify your email before logging in.',
    });
  }

  // 5) Successful login does NOT consume failed-attempt quota
  applyRateLimitHeaders(res, preCheck.rateLimitHeaders);
  createSendToken(user, 200, req, res);
});

// Logout controller - logs the user out by clearing JWT cookie
exports.logout = (req, res) => {
  res.cookie('jwt', 'loggedout', buildCookieOptions(req, new Date(Date.now() + 10 * 1000)));
  // Send success response
  res.status(200).json({ status: 'success' });
};

// Protect middleware - restricts access to logged-in users only
exports.protect = catchAsync(async (req, res, next) => {
  // 1) Getting token and check of it's there
  let token;

  // Token from Authorization header (used for API requests)
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies.jwt) {
    token = req.cookies.jwt; // Token from cookies (used for browser requests)
  }

  // If no token exists, user is not logged in
  if (!token) {
    return next(new AppError('You are not logged in! Please log in to get access.', 401));
  }

  // 2) Verification token
  // decoded contains payload data like user id and issued time
  const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);

  // 3) Check if user still exists in database
  const currentUser = await User.findById(decoded.id);
  if (!currentUser) {
    return next(new AppError('The user belonging to this token does no longer exist.', 401));
  }

  // 4) Check if user changed password after the token was issued
  if (currentUser.changedPasswordAfter(decoded.iat)) {
    return next(new AppError('User recently changed password! Please log in again.', 401));
  }

  // GRANT ACCESS TO PROTECTED ROUTE
  req.user = currentUser; // Attach user to request object (for next middlewares)
  res.locals.user = currentUser; // Make user available in templates (for views)
  next(); // Move to next middleware or controller
});

// Middleware used ONLY for rendered pages (views)
// It checks if user is logged in but never throws an error
// Only for rendered pages, no errors!
exports.isLoggedIn = async (req, res, next) => {
  // Check if JWT cookie exists
  if (req.cookies.jwt) {
    try {
      // 1) verify token
      const decoded = await promisify(jwt.verify)(req.cookies.jwt, process.env.JWT_SECRET);

      // 2) Check if user still exists in database
      const currentUser = await User.findById(decoded.id);
      if (!currentUser) {
        return next(); // Continue without user
      }

      // 3) Check if user changed password after the token was issued
      if (currentUser.changedPasswordAfter(decoded.iat)) {
        return next(); // Continue without user
      }

      // THERE IS A LOGGED IN USER
      res.locals.user = currentUser; // Make user available in all templates
      return next();
    } catch (err) {
      return next(); // If token is invalid or expired, just move on
    }
  }
  next();
};

// Middleware to restrict access based on user roles
// Accepts allowed roles as arguments (e.g., 'admin', 'lead-guide')
exports.restrictTo = (...roles) => {
  return (req, res, next) => {
    // This returned function is the actual middleware

    // Check if the logged-in user's role is allowed
    // roles example: ['admin', 'lead-guide']
    // req.user.role example: 'user'
    // roles ['admin', 'lead-guide']. role='user'
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', 403) // If role is not allowed, deny access
      );
    }

    next(); // If role is allowed, move to next middleware
  };
};

/**
 * Middleware: Requires verified email address (isVerified === true).
 * Applied to booking and checkout initiation routes to prevent unverified accounts from creating bookings.
 */
exports.requireVerifiedEmail = (req, res, next) => {
  if (!req.user || req.user.isVerified !== true) {
    return next(new AppError('Please verify your email address before making a booking.', 403));
  }
  next();
};

// Forgot password controller - sends password reset link to user's email
exports.forgotPassword = catchAsync(async (req, res, next) => {
  const normalizedEmail = normalizeEmail(req.body?.email);
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!normalizedEmail || !emailRegex.test(normalizedEmail)) {
    return next(new AppError('Please provide a valid email address.', 400));
  }

  const clientIp = getClientIp(req);

  // Enforce rolling limits (3/hr Email, 10/hr IP) BEFORE DB user lookup to prevent account enumeration
  const quota = await consumePasswordResetQuota({
    email: normalizedEmail,
    clientIp,
  });

  if (!quota.allowed) {
    return sendRateLimitResponse(res, quota);
  }

  applyRateLimitHeaders(res, quota.rateLimitHeaders);

  // Look up user; return identical non-enumerating 200 response whether or not account exists
  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    return res.status(200).json({
      status: 'success',
      message: 'If an account with that email exists, password reset instructions have been sent.',
    });
  }

  // Generate secure hashed reset token (10-minute expiry)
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

// Reset password controller - sets a new password using reset token
exports.resetPassword = catchAsync(async (req, res, next) => {
  // 1) Get user based on the token
  const hashedToken = crypto // 1) Hash the token from URL to match the one stored in database
    .createHash('sha256')
    .update(req.params.token) // token from URL
    .digest('hex');

  const user = await User.findOne({
    // Find user with matching reset token and unexpired token
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  // 2) If token has not expired, and there is user, set the new password
  if (!user) {
    return next(new AppError('Token is invalid or has expired', 400));
  }

  // Set new password and confirm password
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;

  // Remove reset token fields after successful reset
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;

  // Save user (runs validators and password hashing)
  await user.save();

  // 3) Update changedPasswordAt property for the user
  // 4) Log the user in, send JWT
  createSendToken(user, 200, req, res);
});

// Update password controller - allows logged-in user to change password
exports.updatePassword = catchAsync(async (req, res, next) => {
  // 1) Get the currently logged-in user from database
  // Explicitly select password field for verification
  const user = await User.findById(req.user.id).select('+password');

  // 2) Check if POSTed current password is correct
  if (!(await user.correctPassword(req.body.passwordCurrent, user.password))) {
    return next(new AppError('Your current password is wrong.', 401)); // If current password is wrong, throw error
  }

  // 3) If so, update password
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;

  // Save user to apply validations and hash new password
  // Using save() is important here
  await user.save();
  // User.findByIdAndUpdate will NOT work as intended!

  // 4) Log user in, send JWT
  createSendToken(user, 200, req, res);
});
