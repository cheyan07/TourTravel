const path = require('path'); // Helps handle file and folder paths correctly on any operating system
const express = require('express'); // Main framework used to build the backend server and APIs
const morgan = require('morgan'); // Logs each incoming HTTP request for debugging and monitoring
const helmet = require('helmet'); // Adds basic security headers to protect the app from common attacks
const mongoSanitize = require('express-mongo-sanitize'); // Prevents NoSQL injection attacks by removing any $ or . characters from the request body
const xss = require('./utils/xssSanitize'); // Modern maintained XSS sanitization engine
const hpp = require('hpp'); // Prevents HTTP parameter pollution attacks by removing any duplicate parameters from the request body
const cookieParser = require('cookie-parser'); // Parses cookies from the request and makes them available in the req.cookies object
const compression = require('compression'); // Compresses responses to reduce data size and improve performance
const cors = require('cors'); // Allows frontend and backend on different domains to communicate

const AppError = require('./utils/appError');
const globalErrorHandler = require('./controllers/errorController');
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

// Start express app
// Creates the main Express application
const app = express();

// Configure Express trust proxy safely per deployment environment
app.set('trust proxy', resolveTrustProxy());

// Express 5 defaults to 'simple' query parsing; keep 'extended' (qs) for nested operators like price[lte]
app.set('query parser', 'extended');

// 1) GLOBAL MIDDLEWARES  (Middlewares that run for every incoming request, before it reaches any route.)
// Implement CORS with credentials support for separated frontend origins
const normalizeOrigin = url => url.trim().replace(/\/+$/, '');
const allowedOrigins = [process.env.FRONTEND_URL, process.env.CORS_ORIGINS]
  .filter(Boolean)
  .flatMap(entry => entry.split(','))
  .map(normalizeOrigin)
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser / same-origin requests without an Origin header (e.g. Stripe webhooks, curl, health checks)
    if (!origin) return callback(null, true);
    if (allowedOrigins.length === 0) return callback(null, true);
    const normalized = normalizeOrigin(origin);
    return callback(null, allowedOrigins.includes(normalized));
  },
  credentials: true,
};
app.use(cors(corsOptions));
app.options('/{*splat}', cors(corsOptions));

// Serving static files
app.use(express.static(path.join(__dirname, 'public'))); //(Serves static files like images directly via /img/... endpoints.)

// Set security HTTP headers
app.use(
  helmet({
    // Allow cross-origin loading of backend-served static assets (e.g. /img/...) from separate frontend domain
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'", 'data:', 'blob:', 'https:', 'ws:'],
        baseUri: ["'self'"],
        fontSrc: ["'self'", 'https:', 'data:'],
        scriptSrc: ["'self'", 'https:', 'http:', 'blob:', "'wasm-unsafe-eval'", '*.cloudflare.com'],
        frameSrc: ["'self'", 'https://js.stripe.com'],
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

// Logs HTTP requests in the console during development
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev')); //Logs requests only while developing, not in production
}

// Global API rate limiter (600 requests per 15 minutes per IP; excludes Stripe webhooks & unrelated non-API routes)
const limiter = createGlobalApiLimiter();
app.use('/api', limiter);

// Stripe webhook mounted BEFORE express.json() to preserve raw buffer for signature verification.
const webhookAbuseLimiter = createWebhookAbuseLimiter();
app.post(
  ['/webhook-checkout', '/api/v1/webhook-checkout'],
  webhookAbuseLimiter,
  express.raw({ type: 'application/json' }),
  bookingController.webhookCheckout
);

// Body parser, reading data from body into req.body
app.use(express.json({ limit: '10kb' }));

app.use(express.urlencoded({ extended: true, limit: '10kb' }));

app.use(cookieParser());

// Express 5 defines `req.query` as a getter-only property and leaves `req.body` undefined on bodyless requests.
// Materialize safe mutable objects once per request so sanitizers (`mongoSanitize`, `hpp`, `xss`), query presets
// (`aliasTopTours`), and controller destructuring remain compatible without runtime TypeErrors.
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

// Data sanitization against NoSQL query injection
app.use(mongoSanitize()); // Removes harmful MongoDB query operators from input to prevent database attacks

// Data sanitization against XSS
app.use(xss()); // Cleans user input to stop malicious scripts from being stored or executed

// Prevent parameter pollution
// Prevents duplicate query parameters to avoid unexpected behavior
app.use(
  hpp({
    // Allows these query parameters to appear multiple times for filtering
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

// Compresses API responses to reduce size and improve performance
app.use(compression());

// Test middleware
// Adds request timestamp for debugging and logging
app.use((req, res, next) => {
  req.requestTime = new Date().toISOString();
  // console.log(req.cookies);
  next();
});

// 3) ROUTES
app.use('/api/v1/tours', tourRouter); // Handles all tour-related API routes
app.use('/api/v1/users', userRouter); // Handles user authentication and profile routes
app.use('/api/v1/reviews', reviewRouter); // Handles review-related API routes
app.use('/api/v1/bookings', bookingRouter); // Handles booking and payment-related API routes

// Health check and API root endpoints for standalone backend deployment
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

// Handles all undefined routes and sends a 404 error
app.all('/{*splat}', (req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});

// Global error handler to process all errors in one place
app.use(globalErrorHandler);

module.exports = app;
