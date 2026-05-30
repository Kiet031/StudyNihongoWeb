const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/google', authController.googleLogin); // Cổng mới cho đăng nhập Google
router.post('/send-otp', authController.sendOTP); // Cổng mới để gửi OTP

module.exports = router;