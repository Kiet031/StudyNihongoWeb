const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const authMiddleware = require('../middleware/authMiddleware');

router.post('/ask', aiController.askSensei);
router.post('/translate', authMiddleware, aiController.translateText);

module.exports = router;