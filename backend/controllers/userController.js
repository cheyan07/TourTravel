const multer = require('multer');
const User = require('./../models/userModel');
const catchAsync = require('./../utils/catchAsync');
const AppError = require('./../utils/appError');
const factory = require('./handlerFactory');
const { isCloudinaryConfigured, uploadBuffer, deleteImage } = require('./../utils/cloudinary');

// Memory storage for buffer-based uploads
const multerStorage = multer.memoryStorage();

// Allowed image formats: JPEG, PNG, WebP, AVIF
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif'];

const multerFilter = (req, file, cb) => {
  if (file && file.mimetype && ALLOWED_MIME_TYPES.includes(file.mimetype.toLowerCase())) {
    cb(null, true);
  } else {
    cb(
      new AppError('Invalid file type! Please upload only JPEG, PNG, WebP, or AVIF images.', 400),
      false
    );
  }
};

const upload = multer({
  storage: multerStorage,
  fileFilter: multerFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
});

// Middleware to upload a single user photo from 'photo' field with Multer error catching
exports.uploadUserPhoto = (req, res, next) => {
  upload.single('photo')(req, res, err => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError('Image file is too large! Maximum allowed size is 5MB.', 400));
      }
      return next(new AppError(`File upload error: ${err.message}`, 400));
    } else if (err) {
      return next(err);
    }
    next();
  });
};

const cleanupOldProfilePhoto = async (oldPhotoPublicId, skipPublicId = null) => {
  if (
    typeof oldPhotoPublicId !== 'string' ||
    oldPhotoPublicId.trim() === '' ||
    oldPhotoPublicId === skipPublicId ||
    oldPhotoPublicId.includes('default.jpg')
  ) {
    return;
  }

  try {
    const delRes = await deleteImage(oldPhotoPublicId);
    if (!delRes.success) {
      console.warn(
        `[Cloudinary] Old profile photo cleanup failed for publicId "${oldPhotoPublicId}":`,
        delRes.error
      );
    }
  } catch (delErr) {
    console.warn(
      `[Cloudinary] Error deleting previous profile photo "${oldPhotoPublicId}":`,
      delErr.message
    );
  }
};

const filterObj = (obj, ...allowedFields) => {
  const newObj = {};
  Object.keys(obj).forEach(el => {
    if (allowedFields.includes(el)) newObj[el] = obj[el];
  });
  return newObj;
};

exports.getMe = (req, res, next) => {
  req.params.id = req.user.id;
  next();
};

// Update currently logged-in user's data (excluding password)
exports.updateMe = catchAsync(async (req, res, next) => {
  // 1) Disallow password updates through this route
  if (req.body.password || req.body.passwordConfirm) {
    return next(
      new AppError('This route is not for password updates. Please use /updateMyPassword.', 400)
    );
  }

  // 2) Find current user to track existing photo and publicId for safe replacement
  const currentUser = await User.findById(req.user.id);
  if (!currentUser) {
    return next(new AppError('User not found.', 404));
  }

  const oldPhotoPublicId = currentUser.photoPublicId;

  // Reject silent email swaps without OTP re-verification
  if (typeof req.body.email === 'string' && req.body.email.trim() !== '') {
    const incomingEmail = req.body.email.trim().toLowerCase();
    const currentEmail = (currentUser.email || '').trim().toLowerCase();
    if (incomingEmail !== currentEmail) {
      return next(new AppError('Email address cannot be changed without OTP verification.', 400));
    }
  }

  // Filter allowed mutable profile fields (email remains verified-locked)
  const filteredBody = filterObj(req.body, 'name', 'phone');

  let newUploadResult = null;

  // 4) If a new photo is uploaded, upload directly to Cloudinary
  if (req.file) {
    if (!isCloudinaryConfigured()) {
      return next(
        new AppError(
          'Cloudinary service is not configured. Profile picture upload is temporarily unavailable.',
          503
        )
      );
    }

    try {
      newUploadResult = await uploadBuffer(req.file.buffer, {
        folder: 'tourtravel/users',
        public_id: `user-${req.user.id}-${Date.now()}`,
        transformation: [
          { width: 500, height: 500, crop: 'fill', quality: 'auto', fetch_format: 'auto' },
        ],
      });

      filteredBody.photo = newUploadResult.url;
      filteredBody.photoPublicId = newUploadResult.publicId;
    } catch (uploadErr) {
      console.error('[Cloudinary Profile Upload Error]', uploadErr);
      return next(
        new AppError(
          uploadErr.message || 'Failed to upload profile photo to Cloudinary.',
          uploadErr.statusCode || 500
        )
      );
    }
  }

  // 5) Update user document in MongoDB
  let updatedUser;
  try {
    updatedUser = await User.findByIdAndUpdate(req.user.id, filteredBody, {
      returnDocument: 'after',
      runValidators: true,
    });
  } catch (dbErr) {
    // If DB update fails after Cloudinary upload succeeded, roll back by deleting new Cloudinary asset
    if (newUploadResult && newUploadResult.publicId) {
      console.warn(
        `[Cloudinary Rollback] DB update failed. Deleting orphan upload: ${newUploadResult.publicId}`
      );
      try {
        await deleteImage(newUploadResult.publicId);
      } catch (cleanupErr) {
        console.error('[Cloudinary Rollback Cleanup Failed]', cleanupErr);
      }
    }
    return next(dbErr);
  }

  // Delete old Cloudinary photo only after MongoDB update commits cleanly
  if (newUploadResult) {
    await cleanupOldProfilePhoto(oldPhotoPublicId, newUploadResult.publicId);
  }

  res.status(200).json({
    status: 'success',
    data: {
      user: updatedUser,
    },
  });
});

/**
 * Resets the current user's profile photo back to the default avatar ('default.jpg').
 * Safely deletes any existing custom Cloudinary asset after MongoDB update succeeds.
 */
exports.deleteProfilePhoto = catchAsync(async (req, res, next) => {
  const currentUser = await User.findById(req.user.id);
  if (!currentUser) {
    return next(new AppError('User not found.', 404));
  }

  const oldPhotoPublicId = currentUser.photoPublicId;

  const updatedUser = await User.findByIdAndUpdate(
    req.user.id,
    {
      photo: 'default.jpg',
      photoPublicId: null,
    },
    {
      returnDocument: 'after',
      runValidators: true,
    }
  );

  await cleanupOldProfilePhoto(oldPhotoPublicId);

  res.status(200).json({
    status: 'success',
    data: {
      user: updatedUser,
    },
  });
});

exports.deleteMe = catchAsync(async (req, res, next) => {
  await User.findByIdAndUpdate(req.user.id, { active: false });

  res.status(204).json({
    status: 'success',
    data: null,
  });
});

exports.createUser = (req, res) => {
  res.status(500).json({
    status: 'error',
    message: 'This route is not defined! Please use /signup instead',
  });
};

exports.getUser = factory.getOne(User);
exports.getAllUsers = factory.getAll(User);

// Do NOT update passwords with this!
exports.updateUser = factory.updateOne(User);
exports.deleteUser = factory.deleteOne(User);
