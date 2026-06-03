const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');

// Áp dụng xác thực đăng nhập và quyền Admin cho TOÀN BỘ tuyến đường bên dưới
router.use(authMiddleware);
router.use(adminMiddleware);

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

// 6. Cấu hình hệ thống
router.put('/settings', adminController.updateSettings);

module.exports = router;
