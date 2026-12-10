const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// Catch synchronous errors during startup or execution
process.on('uncaughtException', err => {
  console.log('UNCAUGHT EXCEPTION! 💥 Shutting down...');
  console.log(err.name, err.message);
  process.exit(1);
});

// Load environment variables before loading app
dotenv.config({ path: path.resolve(__dirname, 'config.env') });
const app = require('./app');

let DB =
  process.env.DATABASE || process.env.DATABASE_LOCAL || 'mongodb://127.0.0.1:27017/tourtravel';
if (DB.includes('<PASSWORD>') && process.env.DATABASE_PASSWORD) {
  DB = DB.replace('<PASSWORD>', process.env.DATABASE_PASSWORD);
}

let server;

// Helper to seed local database if empty so local fallback is immediately usable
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
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
    missing.push('JWT_SECRET');
  }
  if (!process.env.OTP_SECRET || process.env.OTP_SECRET.trim().length < 16) {
    missing.push('OTP_SECRET');
  }
  if (!process.env.DATABASE && !process.env.DATABASE_LOCAL) {
    missing.push('DATABASE');
  }

  if (missing.length > 0) {
    console.error(
      `CRITICAL STARTUP ERROR: Missing or insecure production env vars: ${missing.join(', ')}`
    );
    process.exit(1);
  }
}

// Connect to primary DB (with local fallback reserved strictly for non-production development)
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

  const port = process.env.PORT || 3000;
  server = app.listen(port, () => {
    console.log(`App running on port ${port}...`);
  });
}

startServer();

process.on('unhandledRejection', err => {
  console.log('UNHANDLED REJECTION! 💥 Shutting down...');
  console.log(err.name, err.message);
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
  if (server) {
    server.close(() => {
      mongoose.connection.close(false).finally(() => {
        console.log('💥 Process terminated!');
      });
    });
  }
});
