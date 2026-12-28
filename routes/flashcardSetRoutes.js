const express = require('express');
const router = express.Router();
const flashcardController = require('../controllers/flashcardController');
const authMiddleware = require('../middleware/authMiddleware');
const { created } = require('../middleware/apiPath');

// /api/flashcard-sets: các bộ thẻ của người đang đăng nhập.
router.use(authMiddleware);

router.get('/', flashcardController.getMySets);
router.post('/', created, flashcardController.createFlashcardSet);
router.put('/:id', flashcardController.updateFlashcardSet);
router.delete('/:id', flashcardController.deleteSet);

// Mặc định trả toàn bộ thẻ theo thứ tự gốc (để sửa); ?order=study đưa thẻ chưa thuộc lên đầu và nhận ?filter=starred|learning|known.
router.get('/:id/cards', (req, res) => req.query.order === 'study'
    ? flashcardController.getCardsForStudy(req, res)
    : flashcardController.getCardsForManage(req, res));

router.put('/:id/visibility', flashcardController.setVisibility);
router.delete('/:id/progress', flashcardController.resetProgress);   // chỉ xóa dấu đã thuộc / chưa thuộc, giữ sao và lịch ôn

module.exports = router;
