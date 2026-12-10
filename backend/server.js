const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

process.on('uncaughtException', err => {
  console.log('UNCAUGHT EXCEPTION! 💥 Shutting down...');
  console.log(err.name, err.message);
  process.exit(1);
});

dotenv.config({ path: path.resolve(__dirname, 'config.env') });
const app = require('./app');
const { getAllowedOrigins } = require('./utils/originPolicy');
const { getStripeSecretKey, getWebhookSecret } = require('./utils/stripe');
const emailConfig = require('./services/email/email.config');
const {
  startEmailRetryWorker,
  stopEmailRetryWorker,
} = require('./services/email/emailOutbox.service');

let DB =
  process.env.DATABASE || process.env.DATABASE_LOCAL || 'mongodb://127.0.0.1:27017/tourtravel';
if (DB.includes('<PASSWORD>') && process.env.DATABASE_PASSWORD) {
  DB = DB.replace('<PASSWORD>', encodeURIComponent(process.env.DATABASE_PASSWORD));
}

let server;

async function seedLocalIfEmpty() {
  try {
    const Tour = require('./models/tourModel');
    const Review = require('./models/reviewModel');

    const tourCount = await Tour.countDocuments();
    if (tourCount === 0) {
      console.log('Local MongoDB database is empty. Seeding initial tours and reviews...');
      const toursPath = path.join(__dirname, 'dev-data/data/tours.json');
      const reviewsPath = path.join(__dirname, 'dev-data/data/reviews.json');

      if (fs.existsSync(toursPath)) {
        const tours = JSON.parse(fs.readFileSync(toursPath, 'utf-8'));
        await Tour.create(tours);
      }
      if (fs.existsSync(reviewsPath)) {
        const reviews = JSON.parse(fs.readFileSync(reviewsPath, 'utf-8'));
        await Review.insertMany(reviews);
      }
      console.log('Local MongoDB seeded successfully with initial data!');
    }
  } catch (seedErr) {
    console.warn('Auto-seed notice:', seedErr.message);
  }
}

function validateProductionEnv() {
  if (process.env.NODE_ENV !== 'production') return;

  const missing = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
    missing.push('JWT_SECRET (minimum 32 characters)');
  }
  if (!process.env.OTP_SECRET || process.env.OTP_SECRET.trim().length < 32) {
    missing.push('OTP_SECRET (minimum 32 characters)');
  }
  if (!process.env.DATABASE) {
    missing.push('DATABASE');
  } else if (process.env.DATABASE.includes('<PASSWORD>') && !process.env.DATABASE_PASSWORD) {
    missing.push('DATABASE_PASSWORD');
  }

  const allowedOrigins = getAllowedOrigins();
  if (allowedOrigins.length === 0) {
    missing.push('FRONTEND_URL (explicit trusted origin required for production CORS)');
  } else {
    for (const origin of allowedOrigins) {
      if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(origin)) {
        missing.push(`Invalid CORS origin format: ${origin}`);
      }
    }
  }

  try {
    const stripeKey = getStripeSecretKey();
    if (!stripeKey) {
      missing.push('STRIPE_SECRET_KEY');
    }
  } catch (stripeErr) {
    missing.push(stripeErr.message);
  }

  const webhookSecret = getWebhookSecret();
  if (!webhookSecret || !webhookSecret.startsWith('whsec_')) {
    missing.push('STRIPE_WEBHOOK_SECRET (must start with whsec_)');
  }

  try {
    emailConfig.validateProviderConfig();
  } catch (emailErr) {
    missing.push(emailErr.message);
  }

  if (missing.length > 0) {
    console.error(
      `CRITICAL STARTUP ERROR: Missing or insecure production env configuration:\n- ${missing.join('\n- ')}`
    );
    process.exit(1);
  }
}

async function ensureDatabaseIndexes() {
  const Booking = require('./models/bookingModel');
  const StripeEvent = require('./models/stripeEventModel');
  const RateLimitBucket = require('./models/rateLimitBucketModel');
  const PaymentDiscrepancy = require('./models/paymentDiscrepancyModel');
  const EmailDelivery = require('./models/emailDeliveryModel');
  const PendingEmailVerification = require('./models/pendingVerificationModel');
  const Review = require('./models/reviewModel');
  const User = require('./models/userModel');
  const Tour = require('./models/tourModel');

  await Promise.all([
    RateLimitBucket.init(),
    Booking.syncIndexes(),
    StripeEvent.syncIndexes(),
    PaymentDiscrepancy.init(),
    EmailDelivery.init(),
    PendingEmailVerification.init(),
    Review.init(),
    User.init(),
    Tour.init(),
  ]);
}

async function startServer() {
  validateProductionEnv();
  let connected = false;

  try {
    await mongoose.connect(DB, { serverSelectionTimeoutMS: 5000 });
    console.log('MongoDB connection successful (Primary Atlas)!');
    connected = true;
  } catch (primaryErr) {
    console.warn('\n⚠️ Primary Database Connection Failed:', primaryErr.message);

    if (process.env.NODE_ENV !== 'production') {
      const localDB = process.env.DATABASE_LOCAL || 'mongodb://127.0.0.1:27017/tourtravel';
      if (DB !== localDB) {
        console.log(`\n🔄 Attempting fallback to local MongoDB: ${localDB}...`);
        try {
          await mongoose.connect(localDB, { serverSelectionTimeoutMS: 4000 });
          console.log('Connected to local MongoDB successfully (Fallback)!');
          connected = true;
          await seedLocalIfEmpty();
        } catch (localErr) {
          console.error('Local MongoDB connection also failed:', localErr.message);
        }
      }
    }
  }

  if (!connected) {
    console.error('\n❌ Could not connect to MongoDB. Shutting down.');
    process.exit(1);
  }

  await ensureDatabaseIndexes();
  startEmailRetryWorker();

  const port = process.env.PORT || 3000;
  server = app.listen(port, () => {
    console.log(`App running on port ${port}...`);
  });
}

startServer();

process.on('unhandledRejection', err => {
  console.log('UNHANDLED REJECTION! 💥 Shutting down...');
  console.log(err.name, err.message);
  stopEmailRetryWorker();
  if (server) {
    server.close(() => {
      mongoose.connection.close(false).finally(() => process.exit(1));
    });
  } else {
    process.exit(1);
  }
});

process.on('SIGTERM', () => {
  console.log('👋 SIGTERM RECEIVED. Shutting down gracefully');
  stopEmailRetryWorker();
  if (server) {
    server.close(() => {
      mongoose.connection.close(false).finally(() => {
        console.log('💥 Process terminated!');
      });
    });
  }
});
