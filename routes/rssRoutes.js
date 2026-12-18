const express = require('express');
const router = express.Router();
const rssController = require('../controllers/rssController');
const sameOrigin = require('../middleware/authRequestOrigin');

router.get('/', rssController.getRSSNews);
router.get('/articles/:id', rssController.getArticle);
router.get('/cron', rssController.cron);
router.post('/refresh', sameOrigin, rssController.refresh);
router.post('/discover', sameOrigin, rssController.discover);

module.exports = router;
