const express = require('express');
const router = express.Router();
const flashcardController = require('../controllers/flashcardController');
const authMiddleware = require('../middleware/authMiddleware'); // Middleware xác thực Token
const { oldPath, created, cardFromPath } = require('../middleware/apiPath');
const { bugReportLimit } = require('./bugReportRoutes');

// /api/flashcards: từng thẻ. Bộ thẻ nằm ở /api/flashcard-sets, bộ công khai ở /api/public-flashcard-sets.

// Ôn tập ngắt quãng: thẻ đến hạn, lưu mức nhớ (Quên / Khó / Nhớ / Dễ) và chấm lại lần ôn gần nhất
router.get('/due', authMiddleware, flashcardController.getReviewQueue);
router.post('/:cardId/reviews', authMiddleware, created, cardFromPath, flashcardController.reviewCard);
router.put('/:cardId/reviews/latest', authMiddleware, cardFromPath, flashcardController.regradeCard);

// Đã thuộc / chưa thuộc khi quẹt thẻ, và gắn sao
router.put('/:cardId/progress', authMiddleware, cardFromPath, flashcardController.updateProgress);
router.put('/:cardId/star', authMiddleware, cardFromPath, flashcardController.toggleStar);

// ==========================================
// ĐƯỜNG DẪN CŨ, giữ cho app đang mở sẵn. Xóa khi log [api-cu] không còn lượt gọi nào.
// ==========================================
router.post('/create-set', oldPath, authMiddleware, flashcardController.createFlashcardSet);
router.get('/my-sets', oldPath, authMiddleware, flashcardController.getMySets);
router.get('/set/:id/study', oldPath, authMiddleware, flashcardController.getCardsForStudy);
router.get('/set/:id/manage', oldPath, authMiddleware, flashcardController.getCardsForManage);
router.put('/set/:id/edit', oldPath, authMiddleware, flashcardController.updateFlashcardSet);
router.delete('/set/:id', oldPath, authMiddleware, flashcardController.deleteSet);
router.put('/set/:id/visibility', oldPath, authMiddleware, flashcardController.setVisibility);
router.post('/set/:id/reset-progress', oldPath, authMiddleware, flashcardController.resetProgress);
router.post('/update-progress', oldPath, authMiddleware, flashcardController.updateProgress);
router.post('/star', oldPath, authMiddleware, flashcardController.toggleStar);
router.get('/review', oldPath, authMiddleware, flashcardController.getReviewQueue);
router.post('/review', oldPath, authMiddleware, flashcardController.reviewCard);
router.post('/review/regrade', oldPath, authMiddleware, flashcardController.regradeCard);
router.get('/public', oldPath, flashcardController.listPublicSets);
router.get('/public/:id', oldPath, flashcardController.getPublicSet);
router.post('/public/:id/copy', oldPath, authMiddleware, flashcardController.copyPublicSet);
router.post('/public/:id/report', oldPath, authMiddleware, flashcardController.reportPublicSet);
router.post('/report-bug', oldPath, authMiddleware, bugReportLimit, flashcardController.reportBug);

module.exports = router;
