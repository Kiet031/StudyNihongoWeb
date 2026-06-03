const express = require('express');
const router = express.Router();
const rssController = require('../controllers/rssController');

// 1. Tuyến đường lấy tin tức RSS phân cấp độ
router.get('/', rssController.getRSSNews);

module.exports = router;
