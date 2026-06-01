const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/google', authController.googleLogin); // Cổng mới cho đăng nhập Google
router.post('/send-otp', authController.sendOTP); // Cổng mới để gửi OTP

// BỔ SUNG THÊM 2 DÒNG NÀY VÀO ĐÂY NHÉ:
router.post('/refresh-token', authController.refreshToken);
router.post('/logout', authMiddleware, authController.logout);

module.exports = router;