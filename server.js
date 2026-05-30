const express = require('express');
const cors = require('cors');
require('dotenv').config();

const dictionaryController = require('./controllers/dictionaryController');

// Khởi tạo app
const app = express();

// Middleware
app.use(cors());

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// TÍNH NĂNG MỚI: Phục vụ trực tiếp giao diện từ thư mục public
// Bạn không cần mở index.html bằng đúp chuột nữa, mà sẽ truy cập qua localhost:3000
app.use(express.static('public')); 

// API để Frontend lấy các cấu hình an toàn
app.get('/api/config', (req, res) => {
    res.json({ 
        googleClientId: process.env.GOOGLE_CLIENT_ID 
    });
});

// Kết nối các Routes (Các cửa tiếp tân)
const authRoutes = require('./routes/authRoutes');
const historyRoutes = require('./routes/historyRoutes');
const dictionaryRoutes = require('./routes/dictionaryRoutes');
const aiRoutes = require('./routes/aiRoutes');
const flashcardRoutes = require('./routes/flashcardRoutes'); // Import các routes liên quan đến flashcard
const minigameRoutes = require('./routes/minigameRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/dictionary', dictionaryRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/flashcards', flashcardRoutes); // Sử dụng các routes flashcard
app.use('/api/minigames', minigameRoutes);


dictionaryController.initDictionaryCache(); // Nạp dữ liệu từ Google Sheets vào RAM ngay khi server khởi động

// Khởi động Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server đang chạy tại: http://localhost:${PORT}`);
    console.log(`👉 Mở giao diện Web tại: http://localhost:${PORT}`);
    console.log(`💡 RAM đang được nạp dữ liệu, vui lòng chờ thông báo xác nhận...`);
});