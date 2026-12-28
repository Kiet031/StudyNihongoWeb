const express = require('express');
const router = express.Router();
const historyController = require('../controllers/historyController');
const authMiddleware = require('../middleware/authMiddleware');
const { oldPath } = require('../middleware/apiPath');

// Đường dẫn cũ, giữ cho app đang mở sẵn. Bản mới: /api/search-history (routes/searchHistoryRoutes.js).
// Lưu ý: ở đây xóa từ "all" trùng với xóa toàn bộ lịch sử; đường dẫn mới không còn lỗi này.
router.get('/', oldPath, authMiddleware, historyController.getHistory);
router.delete('/all', oldPath, authMiddleware, historyController.deleteAllHistory);
router.delete('/:word', oldPath, authMiddleware, historyController.deleteHistory);
router.get('/all', oldPath, authMiddleware, historyController.getAllHistory);

module.exports = router;
