const express = require('express');
const cors = require('cors');
require('dotenv').config();

const dictionaryController = require('./controllers/dictionaryController');

// Khởi tạo app
const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: '4.5mb' }));
app.use(express.urlencoded({ limit: '4.5mb', extended: true }));

// Phục vụ trực tiếp giao diện từ thư mục public
app.use(express.static('public'));
// Hiệu ứng âm thanh học tập được lưu ngoài public, chỉ công khai tại /sounds.
app.use('/sounds', express.static('sounds'));

// API để Frontend lấy các cấu hình an toàn
app.get('/api/config', (req, res) => {
    res.json({
        googleClientId: process.env.GOOGLE_CLIENT_ID
    });
});

// Kết nối các Routes
const authRoutes = require('./routes/authRoutes');
const historyRoutes = require('./routes/historyRoutes');
const dictionaryRoutes = require('./routes/dictionaryRoutes');
const aiRoutes = require('./routes/aiRoutes');
const flashcardRoutes = require('./routes/flashcardRoutes');
const folderRoutes = require('./routes/folderRoutes');
const minigameRoutes = require('./routes/minigameRoutes');
const adminRoutes = require('./routes/adminRoutes');
const rssRoutes = require('./routes/rssRoutes');
const validationMiddleware = require('./middleware/validationMiddleware');

// Áp dụng middleware kiểm tra và làm sạch dữ liệu đầu vào cho toàn bộ API
app.use('/api', validationMiddleware);

app.use('/api/auth', authRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/dictionary', dictionaryRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/flashcards', flashcardRoutes);
app.use('/api/folders', folderRoutes);
app.use('/api/minigames', minigameRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/rss-news', rssRoutes);

// Kiểm tra DB từ vựng khi server khởi động
// dictionaryController.initDictionaryCache();

// Khởi động Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server đang chạy tại: http://localhost:${PORT}`);
    console.log(`👉 Mở giao diện Web tại: http://localhost:${PORT}`);
});

module.exports = app;
