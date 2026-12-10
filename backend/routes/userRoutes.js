const express = require('express');
const userController = require('./../controllers/userController');
const authController = require('./../controllers/authController');
const { createSignupLimiter } = require('./../middleware/rateLimiters');

const router = express.Router();

// Legacy direct signup stub limiter; OTP, login, and password-reset endpoints enforce
// rolling multi-scope (email + IP + combo + attempt) quotas atomically in services.
const signupLimiter = createSignupLimiter();

// Email OTP registration endpoints
router.post('/signup/request-otp', authController.requestSignupOtp);
router.post('/signup/complete', authController.completeSignup);
router.post('/signup/resend-otp', authController.resendSignupOtp);

router.post('/signup', signupLimiter, authController.signup);
router.post('/login', authController.login);
router.get('/logout', authController.logout);

router.post('/forgotPassword', authController.forgotPassword);
router.patch('/resetPassword/:token', authController.resetPassword);

// Protect all routes after this middleware
router.use(authController.protect);

router.patch('/updateMyPassword', authController.updatePassword);
router.get('/me', userController.getMe, userController.getUser);
router.patch('/updateMe', userController.uploadUserPhoto, userController.updateMe);
router.delete('/deleteMe', userController.deleteMe);
router.delete('/photo', userController.deleteProfilePhoto);
router.delete('/deletePhoto', userController.deleteProfilePhoto);

router.use(authController.restrictTo('admin'));

router.route('/').get(userController.getAllUsers).post(userController.createUser);

router
  .route('/:id')
  .get(userController.getUser)
  .patch(userController.updateUser)
  .delete(userController.deleteUser);

module.exports = router;
