const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const authRequestOrigin = require('../middleware/authRequestOrigin');
const { rateLimit, clientIp, byUser, MINUTE } = require('../services/rateLimit');

const loginName = (req) => typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : null;

// Đăng nhập thành công được trả lại lượt (refundHits trong authController), nên ba giới hạn này chỉ tính lần sai.
// Mức theo IP để rộng vì cả lớp học có thể dùng chung một địa chỉ mạng.
const loginPerIp = rateLimit({ name: 'login-ip', limit: 50, windowMs: 15 * MINUTE,
    message: 'Bạn đăng nhập sai quá nhiều lần. Hãy thử lại sau ít phút.' });
// Theo tên + IP: người ở mạng khác gõ sai tên của bạn không khóa được bạn.
const loginPerNameAndIp = rateLimit({ name: 'login-name-ip', limit: 10, windowMs: 15 * MINUTE,
    key: (req) => loginName(req) ? `${clientIp(req)}:${loginName(req)}` : null,
    message: 'Bạn nhập sai mật khẩu của tài khoản này quá nhiều lần. Hãy thử lại sau ít phút.' });
// Trần chung cho một tài khoản, chặn việc dò mật khẩu từ nhiều địa chỉ cùng lúc.
const loginPerName = rateLimit({ name: 'login-name', limit: 100, windowMs: 15 * MINUTE, key: loginName,
    message: 'Tài khoản này bị tạm khóa đăng nhập vì nhập sai nhiều lần. Hãy thử lại sau ít phút.' });
const registerPerIp = rateLimit({ name: 'register-ip', limit: 20, windowMs: 15 * MINUTE });
const otpPerIp = rateLimit({ name: 'otp-ip', limit: 10, windowMs: 60 * MINUTE,
    message: 'Bạn đã yêu cầu quá nhiều mã xác nhận. Hãy thử lại sau.' });
const googlePerIp = rateLimit({ name: 'google-ip', limit: 30, windowMs: 15 * MINUTE });
const reportPerUser = rateLimit({ name: 'report', limit: 5, windowMs: 60 * MINUTE, key: byUser,
    message: 'Bạn đã gửi nhiều báo cáo trong giờ này. Hãy thử lại sau.' });

router.post('/register', registerPerIp, authController.register);
router.post('/login', authRequestOrigin, loginPerIp, loginPerNameAndIp, loginPerName, authController.login);
router.post('/google', authRequestOrigin, googlePerIp, authController.googleLogin);
router.post('/send-otp', otpPerIp, authController.sendOTP); // Cổng mới để gửi OTP

router.post('/refresh-token', authRequestOrigin, authController.refreshToken);
router.post('/logout', authRequestOrigin, authMiddleware.optional, authController.logout);
router.get('/me', authMiddleware, authController.getMe);
router.put('/profile', authMiddleware, authController.updateProfile);
router.get('/avatars/:id', authController.getAvatar);
router.post('/account/delete-challenge', authMiddleware, authController.getDeleteChallenge);
router.delete('/account', authMiddleware, authController.deleteAccount);
router.post('/report', authMiddleware, reportPerUser, authController.sendReport);
router.get('/settings', authController.getSettings);

module.exports = router;
