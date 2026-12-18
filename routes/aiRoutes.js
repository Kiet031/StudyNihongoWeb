const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const authMiddleware = require('../middleware/authMiddleware');
const { rateLimit, byUser, MINUTE } = require('../services/rateLimit');

const senseiLimit = rateLimit({ name: 'ai-ask', limit: 20, windowMs: MINUTE, key: byUser,
    message: 'Sensei cần nghỉ một chút. Bạn hỏi lại sau ít giây nhé.' });
const translateLimit = rateLimit({ name: 'ai-translate', limit: 30, windowMs: MINUTE, key: byUser,
    message: 'Bạn dịch quá nhanh. Hãy thử lại sau ít giây.' });

router.post('/ask', authMiddleware, senseiLimit, aiController.askSensei);
router.get('/actions/pending', authMiddleware, aiController.getPendingActions);
router.post('/actions/:proposalId/confirm', authMiddleware, (req, res) => {
    req.actionDecision = 'confirm';
    return aiController.settleAction(req, res);
});
router.post('/actions/:proposalId/cancel', authMiddleware, (req, res) => {
    req.actionDecision = 'cancel';
    return aiController.settleAction(req, res);
});
router.post('/actions/:proposalId/download', authMiddleware, (req, res) => {
    req.actionDecision = 'download';
    return aiController.settleAction(req, res);
});
router.post('/translate', authMiddleware, translateLimit, aiController.translateText);

module.exports = router;
