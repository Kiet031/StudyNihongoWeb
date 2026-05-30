const express = require('express');
const router = express.Router();
const minigameController = require('../controllers/minigameController');
const authMiddleware = require('../middleware/authMiddleware'); 

// ==========================================
// CÁC API DÀNH CHO MINIGAME
// ==========================================

// Lưu điểm sau khi chơi game Ghép Thẻ
router.post('/match/score', authMiddleware, minigameController.saveMatchScore);

// Lấy bảng xếp hạng Top 5 game Ghép Thẻ
router.get('/match/leaderboard/:setId', authMiddleware, minigameController.getLeaderboard);

module.exports = router;