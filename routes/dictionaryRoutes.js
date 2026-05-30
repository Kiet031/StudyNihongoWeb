const express = require('express');
const router = express.Router();
const dictionaryController = require('../controllers/dictionaryController');

// 1. Tuyến đường Tra cứu chi tiết (Cái cũ)
router.get('/search', dictionaryController.searchWord);

// 2. Tuyến đường Gợi ý siêu tốc (Cái mới bạn vừa viết)
router.get('/suggest', dictionaryController.suggestWords);

// 3. Tuyến đường Nạp Cache RAM (Cái mới bạn vừa viết)
router.get('sync', dictionaryController.syncDictionary);

module.exports = router;