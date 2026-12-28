const path = require('path');
const express = require('express');
const cors = require('cors');
// override: terminals (e.g. VS Code python.terminal.useEnvFile) can hold stale copies of .env values.
require('dotenv').config({ override: true });

// Khởi tạo app
const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: '4.5mb' }));
app.use(express.urlencoded({ limit: '4.5mb', extended: true }));

app.use('/uploads/avatars', (req, res, next) => {
    if (!/^\/user_\d+_\d+\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(req.path)) return res.sendStatus(404);
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox"
    });
    next();
});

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

// Mã của bản đang chạy; mỗi lần Vercel deploy commit mới thì mã đổi, nhờ đó app đang mở biết có bản mới (Global/pwa.js).
app.get('/api/version', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ version: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || 'local' });
});

app.get('/api/assets/purify.js', (req, res) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.sendFile(require.resolve('dompurify/dist/purify.min.js'));
});

// three.js for the page turn on review.html (one ES module file; the package's export map hides the build folder)
app.get('/api/assets/three.module.js', (req, res) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=604800' });
    res.type('text/javascript').sendFile(path.join(__dirname, 'node_modules/three/build/three.module.min.js'));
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
app.use('/api/search-history', require('./routes/searchHistoryRoutes'));
app.use('/api/flashcards', flashcardRoutes);
app.use('/api/flashcard-sets', require('./routes/flashcardSetRoutes'));
app.use('/api/public-flashcard-sets', require('./routes/publicFlashcardSetRoutes'));
app.use('/api/bug-reports', require('./routes/bugReportRoutes').router);
app.use('/api/folders', folderRoutes);
app.use('/api/daily-exercise', require('./routes/dailyExerciseRoutes'));
app.use('/api/minigames', minigameRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/rss-news', rssRoutes);
app.use('/api/jlpt-exams', require('./routes/jlptPublicRoutes'));
app.use('/api/tts', require('./routes/ttsRoutes'));
app.use('/api/videos', require('./routes/videoRoutes').createVideoRouter());

// Khởi động Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server đang chạy tại: http://localhost:${PORT}`);
    console.log(`👉 Mở giao diện Web tại: http://localhost:${PORT}`);
    if (require.main === module && !process.env.VERCEL) require('./controllers/rssController').startScheduling();
});

module.exports = app;
