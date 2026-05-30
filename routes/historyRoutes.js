const express = require('express');
const router = express.Router();
const historyController = require('../controllers/historyController');

const authMiddleware = require('../middleware/authMiddleware');

// Định nghĩa các cổng (API endpoints)
router.get('/', authMiddleware, historyController.getHistory);          // Ý nghĩa: GET /api/history/
router.delete('/all', authMiddleware, historyController.deleteAllHistory); // Ý nghĩa: DELETE /api/history/all
router.delete('/:word', authMiddleware, historyController.deleteHistory); // Ý nghĩa: DELETE /api/history/:word
router.get('/all', authMiddleware, historyController.getAllHistory);

module.exports = router;