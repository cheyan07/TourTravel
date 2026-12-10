const express = require('express');
const userController = require('./../controllers/userController');
const authController = require('./../controllers/authController');
const AppError = require('./../utils/appError');
const { createSignupLimiter, profileImageUploadLimiter } = require('./../middleware/rateLimiters');

const router = express.Router();

const signupLimiter = createSignupLimiter();

// Email OTP registration endpoints
router.post('/signup/request-otp', authController.requestSignupOtp);
router.post('/signup/complete', authController.completeSignup);
router.post('/signup/resend-otp', authController.resendSignupOtp);

router.post('/signup', signupLimiter, authController.signup);
router.post('/login', authController.login);
// Logout changed from GET to POST to eliminate state-changing GET CSRF risk
router.post('/logout', authController.logout);
router.get('/logout', (req, _res, next) =>
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404))
);

router.post('/forgotPassword', authController.forgotPassword);
router.patch('/resetPassword/:token', authController.resetPassword);

// Protect all routes after this middleware
router.use(authController.protect);

router.patch('/updateMyPassword', authController.updatePassword);
router.get('/me', authController.attachCsrfHeader, userController.getMe, userController.getUser);
router.patch(
  '/updateMe',
  userController.uploadUserPhoto,
  profileImageUploadLimiter,
  userController.updateMe
);
router.delete('/deleteMe', userController.deleteMe);
router.delete('/photo', userController.deleteProfilePhoto);
router.delete('/deletePhoto', userController.deleteProfilePhoto);

const restrictAdmin = authController.restrictTo('admin');

router
  .route('/')
  .get(restrictAdmin, userController.getAllUsers)
  .post(restrictAdmin, userController.createUser);

router
  .route('/:id')
  .get(restrictAdmin, userController.getUser)
  .patch(restrictAdmin, userController.updateUser)
  .delete(restrictAdmin, userController.deleteUser);

module.exports = router;
