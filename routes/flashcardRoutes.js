const express = require('express');
const router = express.Router();
const flashcardController = require('../controllers/flashcardController');
const authMiddleware = require('../middleware/authMiddleware'); // Middleware xác thực Token
const { rateLimit, byUser, MINUTE } = require('../services/rateLimit');
const bugReportLimit = rateLimit({ name: 'bug-report', limit: 5, windowMs: 60 * MINUTE, key: byUser,
    message: 'Bạn đã gửi nhiều báo cáo lỗi trong giờ này. Hãy thử lại sau.' });

// ==========================================
// 1. CÁC API QUẢN LÝ BỘ THẺ
// ==========================================
router.post('/create-set', authMiddleware, flashcardController.createFlashcardSet);
router.get('/my-sets', authMiddleware, flashcardController.getMySets);
// Lấy thẻ để Học (Có phân loại ưu tiên)
router.get('/set/:id/study', authMiddleware, flashcardController.getCardsForStudy);

// Lấy thẻ để Quản lý / Sửa (Lấy toàn bộ theo thứ tự gốc)
router.get('/set/:id/manage', authMiddleware, flashcardController.getCardsForManage);
router.delete('/set/:id', authMiddleware, flashcardController.deleteSet);

// ==========================================
// 2. CÁC API QUẢN LÝ TIẾN ĐỘ HỌC TẬP
// ==========================================
// Cập nhật tiến độ khi người dùng Quẹt thẻ (Trái: Chưa thuộc / Phải: Đã thuộc)
router.post('/update-progress', authMiddleware, flashcardController.updateProgress);

// Bộ thẻ công khai: danh sách và chi tiết không cần đăng nhập; lưu bản sao và bật/tắt cần đăng nhập
router.get('/public', flashcardController.listPublicSets);
router.get('/public/:id', flashcardController.getPublicSet);
router.post('/public/:id/copy', authMiddleware, flashcardController.copyPublicSet);
router.post('/public/:id/report', authMiddleware, flashcardController.reportPublicSet);
router.put('/set/:id/visibility', authMiddleware, flashcardController.setVisibility);

// Ôn tập ngắt quãng: thẻ đến hạn và lưu mức nhớ (Quên / Khó / Nhớ / Dễ)
router.get('/review', authMiddleware, flashcardController.getReviewQueue);
router.post('/review', authMiddleware, flashcardController.reviewCard);
router.post('/review/regrade', authMiddleware, flashcardController.regradeCard);

// [MỚI THÊM] Bật / Tắt đánh dấu sao cho thẻ
router.post('/star', authMiddleware, flashcardController.toggleStar);
// Cập nhật toàn bộ nội dung của một bộ thẻ (Sửa thẻ)
router.put('/set/:id/edit', authMiddleware, flashcardController.updateFlashcardSet);

// Đặt lại tiến độ học (Reset về 0)
router.post('/set/:id/reset-progress', authMiddleware, flashcardController.resetProgress);

// [MỚI] Gửi báo cáo lỗi tự động kèm ảnh chụp màn hình (Base64)
router.post('/report-bug', authMiddleware, bugReportLimit, flashcardController.reportBug);

module.exports = router;