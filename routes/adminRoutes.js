const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const { createJlptImportRouter } = require('./jlptImportRoutes');
const { createJlptExamRouter } = require('./jlptExamRoutes');
const examStore = require('../config/jlptStorage');
const { createUploadPool } = require('../services/jlptUploads');
const { uploadLimits } = require('../services/jlptExamMedia');
const os = require('node:os');
const path = require('node:path');

// Under the exam store when there is one, so a saved source is renamed into place instead of copied.
const uploadPool = createUploadPool(examStore ? path.join(examStore.staging, 'uploads') : path.join(os.tmpdir(), 'nihongo-jlpt-uploads'));

// Áp dụng xác thực đăng nhập và quyền Admin cho TOÀN BỘ tuyến đường bên dưới
router.use(authMiddleware);
router.use(adminMiddleware);
router.use('/jlpt-exams', createJlptExamRouter(examStore, uploadLimits(), uploadPool));
router.use('/jlpt-import', createJlptImportRouter({
    python: process.env.JLPT_OCR_PYTHON,
    ocrHome: process.env.JLPT_OCR_HOME,
    pythonPath: process.env.JLPT_OCR_PYTHONPATH,
    samplePath: process.env.JLPT_OCR_SAMPLE,
    listeningAudioPath: process.env.JLPT_OCR_LISTENING_AUDIO,
    listeningPdfSha256: process.env.JLPT_OCR_LISTENING_PDF_SHA256,
    uploadPool,
    examSource: examStore && (id => examStore.source(id))
}));

// 1. Thống kê tổng quan
router.get('/analytics', adminController.getAnalytics);

// 2. Quản lý người dùng
router.get('/users', adminController.getUsers);
router.put('/users/:id', adminController.updateUser);
router.delete('/users/:id', adminController.deleteUser);

// 3. Quản lý bộ thẻ
router.get('/flashcard-sets', adminController.getFlashcardSets);
router.delete('/flashcard-sets/:id', adminController.deleteFlashcardSet);

// 4. Phê duyệt góp ý
router.get('/suggestions', adminController.getSuggestions);
router.post('/suggestions/:id/approve', adminController.approveSuggestion);
router.post('/suggestions/:id/reject', adminController.rejectSuggestion);

// AI Pending translations (Phê duyệt từ vựng AI)
router.get('/ai-pending', adminController.getAiPending);
router.put('/ai-pending/:id', adminController.approveAiPending);
router.delete('/ai-pending/:id', adminController.rejectAiPending);

// 5. Quản lý từ vựng nâng cao (Vocabulary CRUD)
router.get('/vocabularies', adminController.getVocabularies);
router.post('/vocabularies', adminController.createVocabulary);
router.put('/vocabularies/:id', adminController.updateVocabulary);
router.delete('/vocabularies/:id', adminController.deleteVocabulary);

// 3b. Kiểm duyệt bộ thẻ công khai: danh sách (kèm báo cáo), gỡ công khai, bỏ qua báo cáo, cho phép công khai lại
const { createFlashcardModeration } = require('../services/flashcardModeration');
const moderation = createFlashcardModeration();
const moderate = action => async (req, res) => {
    try {
        res.set('Cache-Control', 'private, no-store');
        res.json(await action(req));
    } catch (error) {
        if (error.status) return res.status(error.status).json({ error: error.message });
        console.error('Lỗi kiểm duyệt bộ thẻ công khai:', error.code || error.message);
        res.status(500).json({ error: 'Lỗi máy chủ khi kiểm duyệt bộ thẻ.' });
    }
};
router.get('/public-sets', moderate(async () => ({ sets: await moderation.list() })));
router.get('/public-sets/open-count', moderate(async () => ({ sets: await moderation.openCount() })));
router.post('/public-sets/:id/unpublish', moderate(async req => ({ setId: await moderation.unpublish(req.params.id) })));
router.post('/public-sets/:id/dismiss', moderate(async req => ({ setId: await moderation.dismiss(req.params.id) })));
router.post('/public-sets/:id/allow', moderate(async req => ({ setId: await moderation.allow(req.params.id) })));

// 3c. Video YouTube của trang Nghe qua video
router.use('/videos', require('./videoRoutes').createVideoAdminRouter());

// 6. Cấu hình hệ thống
router.put('/settings', adminController.updateSettings);

module.exports = router;
