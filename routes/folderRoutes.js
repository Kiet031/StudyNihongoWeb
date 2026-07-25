const express = require('express');
const router = express.Router();
const folderController = require('../controllers/folderController');
const authMiddleware = require('../middleware/authMiddleware');

// Tất cả các tuyến đường quản lý thư mục yêu cầu xác thực người dùng
router.use(authMiddleware);

router.post('/', folderController.createFolder);
router.get('/', folderController.getFolders);
router.get('/:id', folderController.getFolderDetails);
router.put('/:id', folderController.updateFolder);
router.delete('/:id', folderController.deleteFolder);
router.post('/:id/sets', folderController.addSetToFolder);
router.delete('/:id/sets/:setId', folderController.removeSetFromFolder);

module.exports = router;
