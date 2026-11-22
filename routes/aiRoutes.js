const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const authMiddleware = require('../middleware/authMiddleware');

router.post('/ask', authMiddleware, aiController.askSensei);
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
router.post('/translate', authMiddleware, aiController.translateText);

module.exports = router;
