const express = require('express');
const router = express.Router();
const dictionaryController = require('../controllers/dictionaryController');
const authMiddleware = require('../middleware/authMiddleware');

// 1. Tuyến đường Tra cứu chi tiết
router.get('/search', authMiddleware.optional, dictionaryController.searchWord);

// 2. Tuyến đường Gợi ý siêu tốc
router.get('/suggest', dictionaryController.suggestWords);

router.get('/recommendations', (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
}, authMiddleware, dictionaryController.getRecommendations);

// 3. Các tuyến đường Bình luận và Đề xuất góp ý nghĩa
router.get('/vocab/:vocabId/comments', dictionaryController.getComments);
router.post('/vocab/:vocabId/comments', authMiddleware, dictionaryController.addComment);
router.post('/vocab/:vocabId/suggestions', authMiddleware, dictionaryController.addSuggestion);

module.exports = router;
