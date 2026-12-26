const express = require('express');
const router = express.Router();
const flashcardController = require('../controllers/flashcardController');
const authMiddleware = require('../middleware/authMiddleware');
const { created } = require('../middleware/apiPath');

// /api/public-flashcard-sets: ai cũng xem được; lưu bản sao và báo cáo cần đăng nhập.
router.get('/', flashcardController.listPublicSets);
router.get('/:id', flashcardController.getPublicSet);
router.post('/:id/copies', authMiddleware, created, flashcardController.copyPublicSet);
router.post('/:id/reports', authMiddleware, created, flashcardController.reportPublicSet);

module.exports = router;
