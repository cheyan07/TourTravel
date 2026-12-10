const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

// LOAD ENVIRONMENT VARIABLES
dotenv.config({
  path: path.resolve(__dirname, '../../config.env'),
});

// IMPORT MODELS
const Tour = require('./../../models/tourModel');
const Review = require('./../../models/reviewModel');

// DATABASE CONNECTION
let DB =
  process.env.DATABASE || process.env.DATABASE_LOCAL || 'mongodb://127.0.0.1:27017/tourtravel';

if (DB.includes('<PASSWORD>') && process.env.DATABASE_PASSWORD) {
  DB = DB.replace('<PASSWORD>', encodeURIComponent(process.env.DATABASE_PASSWORD));
}

// READ JSON FILES
const tours = JSON.parse(fs.readFileSync(path.join(__dirname, 'tours.json'), 'utf-8'));

const reviews = JSON.parse(fs.readFileSync(path.join(__dirname, 'reviews.json'), 'utf-8'));

// RECALCULATE TOUR RATINGS
const updateTourRatings = async () => {
  const ratingStats = await Review.aggregate([
    {
      $group: {
        _id: '$tour',
        ratingsQuantity: { $sum: 1 },
        ratingsAverage: { $avg: '$rating' },
      },
    },
  ]);

  // Map aggregated ratings by tour ID
  const statsMap = new Map(ratingStats.map(stat => [stat._id.toString(), stat]));

  // Update all imported tours, including those without reviews
  const operations = tours.map(tour => {
    const stats = statsMap.get(tour._id.toString());

    return {
      updateOne: {
        filter: {
          _id: new mongoose.Types.ObjectId(tour._id),
        },
        update: {
          $set: {
            ratingsQuantity: stats ? stats.ratingsQuantity : 0,
            ratingsAverage: stats ? Math.round(stats.ratingsAverage * 10) / 10 : 4.5,
          },
        },
      },
    };
  });

  if (operations.length > 0) {
    await Tour.bulkWrite(operations);
  }

  console.log('Tour ratings updated successfully!');
};

// IMPORT DATA
const importData = async () => {
  try {
    // IMPORT TOURS
    await Tour.create(tours);
    console.log(`${tours.length} tours imported successfully!`);

    // IMPORT REVIEWS
    // Explicitly cast _id, tour, and user to ObjectIds to ensure proper MongoDB reference matching
    const parsedReviews = reviews.map(r => ({
      ...r,
      _id: new mongoose.Types.ObjectId(r._id),
      tour: new mongoose.Types.ObjectId(r.tour),
      user: new mongoose.Types.ObjectId(r.user),
    }));
    await Review.insertMany(parsedReviews);
    console.log(`${parsedReviews.length} reviews imported successfully!`);

    // RECALCULATE TOUR RATINGS
    await updateTourRatings();

    console.log('\nAll data successfully loaded!');
  } catch (err) {
    console.error('\nData import failed!');
    console.error(err);
    throw err;
  }
};

// DELETE ALL DATA
const deleteData = async () => {
  try {
    // Delete reviews first to avoid leaving dependent documents
    await Review.deleteMany({});
    console.log('Reviews deleted successfully!');

    await Tour.deleteMany({});
    console.log('Tours deleted successfully!');

    console.log('\nAll data successfully deleted!');
  } catch (err) {
    console.error('\nData deletion failed!');
    console.error(err);
    throw err;
  }
};

// MAIN FUNCTION
const main = async () => {
  const command = process.argv[2];

  if (!['--import', '--delete'].includes(command)) {
    console.error('Please specify --import or --delete');
    process.exitCode = 1;
    return;
  }

  let connected = false;

  try {
    // CONNECT TO DATABASE
    await mongoose.connect(DB, {
      serverSelectionTimeoutMS: 10000,
    });

    connected = true;

    console.log('DB connection successful!');
    console.log(`Database: ${mongoose.connection.name}`);

    // EXECUTE REQUESTED OPERATION
    if (command === '--import') {
      await importData();
    } else {
      await deleteData();
    }
  } catch (err) {
    console.error('\nDatabase operation failed!');
    console.error(err);
    process.exitCode = 1;
  } finally {
    // CLOSE DATABASE CONNECTION
    if (connected) {
      try {
        await mongoose.disconnect();
        console.log('Database connection closed!');
      } catch (err) {
        console.error('Error closing database connection:', err);
        process.exitCode = 1;
      }
    }
  }
};

// START EXECUTION
main();
