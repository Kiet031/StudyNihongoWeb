const express = require('express');
const flashcardController = require('../controllers/flashcardController');
const authMiddleware = require('../middleware/authMiddleware');
const { created } = require('../middleware/apiPath');
const { rateLimit, byUser, MINUTE } = require('../services/rateLimit');

const bugReportLimit = rateLimit({ name: 'bug-report', limit: 5, windowMs: 60 * MINUTE, key: byUser,
    message: 'Bạn đã gửi nhiều báo cáo lỗi trong giờ này. Hãy thử lại sau.' });

// /api/bug-reports: báo lỗi kèm ảnh chụp màn hình (Base64), gửi qua email.
const router = express.Router();
router.post('/', authMiddleware, bugReportLimit, created, flashcardController.reportBug);

module.exports = { router, bugReportLimit };
