const express = require('express');
const router = express.Router();
const daily = require('../controllers/dailyExerciseController');
const authMiddleware = require('../middleware/authMiddleware');

router.get('/', authMiddleware, daily.today);            // ván mới nhất hôm nay (ván đầu tạo khi mở trang, sau khi đã chọn cấp) và chuỗi ngày
router.get('/streak', authMiddleware, daily.streak);     // chỉ chuỗi ngày, cho trang chủ
router.put('/level', authMiddleware, daily.setLevel);    // chọn hoặc đổi cấp JLPT, trả về ván để chơi
router.post('/next', authMiddleware, daily.next);        // chơi tiếp: ván mới, hoặc ván đang làm dở nếu có
router.post('/answer', authMiddleware, daily.answer);
router.get('/shop', authMiddleware, daily.shop);         // số dư GEM, các món đã mua và đang dùng
router.get('/decor', authMiddleware, daily.decor);       // món trang trí dùng ở mọi trang của web
router.post('/shop/buy', authMiddleware, daily.buy);
router.put('/shop/place', authMiddleware, daily.place);  // dùng một món ở chỗ của nó, hoặc cất đi (id: null)

module.exports = router;
