const express = require('express');
const router = express.Router();
const historyController = require('../controllers/historyController');
const authMiddleware = require('../middleware/authMiddleware');

// /api/search-history: lịch sử tra cứu của người đang đăng nhập.
router.use(authMiddleware);

router.get('/', historyController.listHistory);            // ?limit=30 lấy các từ gần nhất, bỏ trống lấy toàn bộ
router.delete('/', historyController.deleteAllHistory);
router.delete('/:word', historyController.deleteHistory);

module.exports = router;
