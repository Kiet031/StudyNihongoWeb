const express = require('express');
const router = express.Router();
const flashcardController = require('../controllers/flashcardController');
const authMiddleware = require('../middleware/authMiddleware'); // Middleware xác thực Token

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

// [MỚI THÊM] Bật / Tắt đánh dấu sao cho thẻ
router.post('/star', authMiddleware, flashcardController.toggleStar);
// Cập nhật toàn bộ nội dung của một bộ thẻ (Sửa thẻ)
router.put('/set/:id/edit', authMiddleware, flashcardController.updateFlashcardSet);

// Đặt lại tiến độ học (Reset về 0)
router.post('/set/:id/reset-progress', authMiddleware, flashcardController.resetProgress);

// [MỚI] Gửi báo cáo lỗi tự động kèm ảnh chụp màn hình (Base64)
router.post('/report-bug', authMiddleware, flashcardController.reportBug);

module.exports = router;