const path = require('path');
const express = require('express');
const morgan = require('morgan');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const xss = require('./utils/xssSanitize');
const hpp = require('hpp');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const cors = require('cors');

const AppError = require('./utils/appError');
const globalErrorHandler = require('./controllers/errorController');
const { isOriginAllowed } = require('./utils/originPolicy');
const { enforceOriginAndCsrf } = require('./middleware/csrfProtection');
const authController = require('./controllers/authController');
const {
  resolveTrustProxy,
  createGlobalApiLimiter,
  createWebhookAbuseLimiter,
} = require('./middleware/rateLimiters');
const tourRouter = require('./routes/tourRoutes');
const userRouter = require('./routes/userRoutes');
const reviewRouter = require('./routes/reviewRoutes');
const bookingRouter = require('./routes/bookingRoutes');
const bookingController = require('./controllers/bookingController');

const app = express();

// Configure Express trust proxy safely per deployment topology
app.set('trust proxy', resolveTrustProxy());
app.set('query parser', 'extended');

// Strict CORS configuration (no permissive wildcard fallback in production)
const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser / server-to-server requests without an Origin header (e.g. Stripe webhooks, health checks)
    if (!origin) return callback(null, true);
    if (isOriginAllowed(origin)) return callback(null, true);
    return callback(new AppError('Origin not allowed by CORS policy.', 403));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'Idempotency-Key'],
  exposedHeaders: [
    'X-CSRF-Token',
    'RateLimit-Limit',
    'RateLimit-Remaining',
    'RateLimit-Reset',
    'Retry-After',
  ],
};
app.use(cors(corsOptions));
app.options('/{*splat}', cors(corsOptions));

// Serve static files with cross-origin asset loading enabled for decoupled frontend
app.use(express.static(path.join(__dirname, 'public')));

// Hardened HTTP security headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'", 'data:', 'blob:', 'https:'],
        baseUri: ["'self'"],
        fontSrc: ["'self'", 'https:', 'data:'],
        scriptSrc: ["'self'", 'https:', 'blob:', "'wasm-unsafe-eval'"],
        frameSrc: ["'self'", 'https://js.stripe.com'],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        objectSrc: ["'none'"],
        styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
        workerSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://*.tiles.mapbox.com',
          'https://api.mapbox.com',
          'https://events.mapbox.com',
          'https://m.stripe.network',
        ],
        childSrc: ["'self'", 'blob:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: [
          "'self'",
          'https://*.tiles.mapbox.com',
          'https://api.mapbox.com',
          'https://events.mapbox.com',
          'https://res.cloudinary.com',
          'https://api.stripe.com',
          'blob:',
          'ws:',
        ],
      },
    },
  })
);

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Global API rate limiter (600 req / 15m per IP; skips Stripe webhooks)
const limiter = createGlobalApiLimiter();
app.use('/api', limiter);

// Stripe webhook mounted BEFORE express.json() to preserve raw payload buffer for signature verification
const webhookAbuseLimiter = createWebhookAbuseLimiter();
app.post(
  ['/webhook-checkout', '/api/v1/webhook-checkout'],
  webhookAbuseLimiter,
  express.raw({ type: 'application/json', limit: '256kb' }),
  bookingController.webhookCheckout
);

// Body parsers and cookie parsing
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());

// Materialize mutable Express 5 req.query/req.body once per request for sanitizers
app.use((req, res, next) => {
  const currentQuery = req.query;
  Object.defineProperty(req, 'query', {
    value: currentQuery ? { ...currentQuery } : {},
    writable: true,
    enumerable: true,
    configurable: true,
  });
  if (req.body === undefined) req.body = {};
  next();
});

// Sanitization and parameter pollution defense
app.use(mongoSanitize());
app.use(xss());
app.use(
  hpp({
    whitelist: [
      'duration',
      'ratingsQuantity',
      'ratingsAverage',
      'maxGroupSize',
      'difficulty',
      'price',
    ],
  })
);
app.use(compression());

// Browser Origin verification and CSRF validation for cookie-authenticated mutations
app.use(enforceOriginAndCsrf);

app.use((req, res, next) => {
  req.requestTime = new Date().toISOString();
  next();
});

// CSRF token bootstrap endpoint for cross-origin cookie sessions
app.get('/api/v1/csrf-token', authController.getCsrfToken);

// Application API routes
app.use('/api/v1/tours', tourRouter);
app.use('/api/v1/users', userRouter);
app.use('/api/v1/reviews', reviewRouter);
app.use('/api/v1/bookings', bookingRouter);

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'TourTravel API is running',
  });
});

app.get('/api/v1/health', (req, res) => {
  const mongoose = require('mongoose');
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'success' : 'degraded',
    service: 'tourtravel-backend',
    database: dbReady ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

app.all('/{*splat}', (req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});

app.use(globalErrorHandler);

module.exports = app;
