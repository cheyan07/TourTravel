// Built-in Node.js module used for cryptographic operations
// Used to generate and hash secure tokens (e.g. password reset tokens)
const crypto = require('crypto');

// Mongoose library to define schema and interact with MongoDB
const mongoose = require('mongoose');

// External library used to validate strings like email addresses
const validator = require('validator');

// Library used to hash passwords securely before storing them in database
const bcrypt = require('bcryptjs');

// Define schema for User collection
const userSchema = new mongoose.Schema({
  name: {
    // User's full name
    type: String,
    required: [true, 'Please tell us your name!'],
  },
  email: {
    // User's email address (used for login)
    type: String,
    required: [true, 'Please provide your email'],
    unique: true,
    lowercase: true,
    validate: [validator.isEmail, 'Please provide a valid email'],
  },
  phone: {
    // Contact phone number (used for SPOC booking notifications)
    type: String,
    trim: true,
    default: '',
  },
  photo: {
    // Profile photo filename or Cloudinary URL
    type: String,
    default: 'default.jpg',
  },
  photoPublicId: {
    // Cloudinary public ID for custom profile photo
    type: String,
    default: null,
  },
  role: {
    // User role for authorization
    type: String,
    enum: ['user', 'guide', 'lead-guide', 'admin'],
    default: 'user',
  },
  password: {
    // User password (stored as hashed value)
    type: String,
    required: [true, 'Please provide a password'],
    minlength: 8,
    select: false,
  },
  passwordConfirm: {
    // Password confirmation (used only for validation)
    type: String,
    required: [true, 'Please confirm your password'],
    validate: {
      // This only works on CREATE and SAVE!!!
      validator: function (el) {
        return el === this.password; //el -> passwordconfirm , this.password -> password
      },
      message: 'Passwords are not the same!',
    },
  },
  passwordChangedAt: Date, // Timestamp of last password change
  passwordResetToken: String, // Password reset token (hashed)
  passwordResetExpires: Date, // Password reset token expiration time
  active: {
    // Indicates whether user account is active (soft delete)
    type: Boolean,
    default: true,
    select: false,
  },
  isVerified: {
    // Indicates whether user verified email via 6-digit OTP
    type: Boolean,
    default: false,
  },
});

// -------------------- PASSWORD HASHING MIDDLEWARE --------------------
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  this.password = await bcrypt.hash(this.password, 12);
  // passwordConfirm is validation-only; omit from persisted document
  this.passwordConfirm = undefined;
});

userSchema.pre('save', function () {
  if (!this.isModified('password') || this.isNew) return;

  // Subtract 1s so tokens issued immediately after password change remain valid
  this.passwordChangedAt = Date.now() - 1000;
});

// Filter out soft-deleted/deactivated users on standard queries
userSchema.pre(/^find/, function () {
  this.find({ active: { $ne: false } });
});

// -------------------- INSTANCE METHOD: PASSWORD CHECK --------------------
// This method compares the login password with the hashed password in DB
// It is used during user login to verify credentials
userSchema.methods.correctPassword = async function (
  candidatePassword, // Password entered by user during login (plain text)
  userPassword // Hashed password stored in database
) {
  // bcrypt.compare hashes the candidate password and compares it
  // with the stored hashed password
  return await bcrypt.compare(candidatePassword, userPassword);
};

// -------------------- INSTANCE METHOD: CHECK PASSWORD CHANGE --------------------
// This method checks if the user changed their password
// AFTER the JWT token was issued
userSchema.methods.changedPasswordAfter = function (JWTTimestamp) {
  if (this.passwordChangedAt) {
    // Check if user has ever changed their password

    // Convert passwordChangedAt time from milliseconds to seconds
    const changedTimestamp = parseInt(this.passwordChangedAt.getTime() / 1000, 10);

    // If JWT was issued before password was changed,
    // then the token should be invalid
    return JWTTimestamp < changedTimestamp;
  }

  // Password was never changed → token is still valid
  return false;
};

// -------------------- INSTANCE METHOD: CREATE PASSWORD RESET TOKEN --------------------
// This method generates a password reset token,
// stores a hashed version in the database,
// and returns the plain token to send via email
userSchema.methods.createPasswordResetToken = function () {
  const resetToken = crypto.randomBytes(32).toString('hex'); // Generate a random reset token (plain text)

  // Hash the reset token and store it in the database
  // This ensures the token is not stored in plain text
  this.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');

  // console.log({ resetToken }, this.passwordResetToken);

  this.passwordResetExpires = Date.now() + 10 * 60 * 1000; // Set token expiration time (10 minutes from now)

  return resetToken; // Return the plain token (will be sent to user's email)
};

const User = mongoose.model('User', userSchema);

module.exports = User;
