const db = require('../config/db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const nodemailer = require('nodemailer');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.MY_EMAIL,
        pass: process.env.MY_EMAIL_PASSWORD
    }
});

const otpStorage = {};

// ==========================================
// HÀM HỖ TRỢ: TẠO CẶP TOKEN
// ==========================================
const generateTokens = (user) => {
    const accessToken = jwt.sign(
        { id: user.id, username: user.username },
        process.env.TOKEN_SECRET,
        { expiresIn: process.env.TOKEN_LIFETIME || '1h' }
    );
    const refreshToken = jwt.sign(
        { id: user.id, username: user.username },
        process.env.REFRESH_TOKEN_SECRET,
        { expiresIn: process.env.REFRESH_TOKEN_LIFETIME || '7d' }
    );
    return { accessToken, refreshToken };
};

// ==========================================
// ĐĂNG KÝ, GỬI OTP
// ==========================================
exports.sendOTP = async (req, res) => {
    // ... (Giữ nguyên code cũ của bạn)
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: "Vui lòng nhập email." });

    const [existing] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    if (existing.length > 0) return res.status(400).json({ error: "Email này đã được đăng ký!" });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpStorage[email] = { otp: otp, expires: Date.now() + 5 * 60 * 1000 };

    const mailOptions = {
        from: `"Nihongo Web" <${process.env.MY_EMAIL}>`,
        to: email,
        subject: 'Mã xác nhận đăng ký tài khoản Nihongo',
        html: `<div style="font-family: Arial, sans-serif; text-align: center; padding: 20px;">
                <h2>Chào mừng đến với Nihongo Web!</h2>
                <p>Mã xác nhận của bạn là:</p>
                <h1 style="color: #ff4757; letter-spacing: 5px;">${otp}</h1>
                <p>Mã này sẽ hết hạn sau 5 phút. Vui lòng không chia sẻ cho người khác.</p>
               </div>`
    };

    try {
        await transporter.sendMail(mailOptions);
        res.json({ message: "Đã gửi mã xác nhận đến email của bạn!" });
    } catch (error) {
        console.error("Lỗi gửi mail:", error);
        res.status(500).json({ error: "Không thể gửi mail. Vui lòng thử lại sau." });
    }
};

exports.register = async (req, res) => {
    // ... (Giữ nguyên code cũ của bạn)
    const { username, password, email, otp } = req.body;

    const record = otpStorage[email];
    if (!record) return res.status(400).json({ error: "Vui lòng lấy mã xác nhận trước." });
    if (Date.now() > record.expires) return res.status(400).json({ error: "Mã xác nhận đã hết hạn." });
    if (record.otp !== otp) return res.status(400).json({ error: "Mã xác nhận không chính xác." });

    delete otpStorage[email];

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const sql = 'INSERT INTO users (username, password, email) VALUES (?, ?, ?)';
        await db.query(sql, [username, hashedPassword, email]);
        res.status(201).json({ message: "Đăng ký thành công!" });
    } catch (err) {
        res.status(500).json({ error: "Tên đăng nhập hoặc email đã tồn tại." });
    }
};

// ==========================================
// ĐĂNG NHẬP THƯỜNG
// ==========================================
exports.login = async (req, res) => {
    const { username, password } = req.body;
    try {
        const [users] = await db.query('SELECT * FROM users WHERE username = ?', [username]);
        if (users.length === 0) return res.status(401).json({ error: "Người dùng không tồn tại" });

        const user = users[0];
        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(401).json({ error: "Sai mật khẩu" });

        // Tạo cặp token mới
        const tokens = generateTokens(user);

        // Lưu Refresh Token vào Database
        await db.query('UPDATE users SET refresh_token = ? WHERE id = ?', [tokens.refreshToken, user.id]);

        res.json({
            message: "Đăng nhập thành công",
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            username: user.username
        });
    } catch (err) {
        console.error("❌ Lỗi đăng nhập:", err);
        res.status(500).json({ error: "Lỗi hệ thống khi đăng nhập." });
    }
};

// ==========================================
// ĐĂNG NHẬP GOOGLE
// ==========================================
exports.googleLogin = async (req, res) => {
    const { credential } = req.body;

    try {
        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: process.env.GOOGLE_CLIENT_ID,
        });
        const payload = ticket.getPayload();
        const { sub: googleId, email, name, picture } = payload;

        const [existingUsers] = await db.query('SELECT * FROM users WHERE google_id = ? OR email = ?', [googleId, email]);

        let user;
        if (existingUsers.length > 0) {
            user = existingUsers[0];
            if (!user.google_id) {
                await db.query('UPDATE users SET google_id = ?, avatar = ? WHERE id = ?', [googleId, picture, user.id]);
            }
        } else {
            const [result] = await db.query(
                'INSERT INTO users (username, email, google_id, avatar) VALUES (?, ?, ?, ?)',
                [name, email, googleId, picture]
            );
            user = { id: result.insertId, username: name, email: email, avatar: picture };
        }

        // Tạo cặp token mới
        const tokens = generateTokens(user);

        // Lưu Refresh Token vào Database
        await db.query('UPDATE users SET refresh_token = ? WHERE id = ?', [tokens.refreshToken, user.id]);

        res.json({
            message: "Đăng nhập Google thành công",
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            username: user.username,
            avatar: picture
        });

    } catch (error) {
        console.error("Lỗi xác thực Google:", error);
        res.status(401).json({ error: "Xác thực Google thất bại." });
    }
};

// ==========================================
// REFRESH TOKEN (CẤP LẠI TOKEN MỚI)
// ==========================================
exports.refreshToken = async (req, res) => {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(401).json({ error: "Thiếu Refresh Token" });

    try {
        // 1. Xác thực Refresh Token
        const payload = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);

        // 2. Kiểm tra xem Token này có khớp với Database không (Chống trường hợp Token đã bị thu hồi)
        const [users] = await db.query('SELECT * FROM users WHERE id = ? AND refresh_token = ?', [payload.id, refreshToken]);
        if (users.length === 0) {
            return res.status(403).json({ error: "Refresh Token không hợp lệ hoặc đã bị thu hồi" });
        }

        const user = users[0];

        // 3. Tạo cặp Token mới (Xoay vòng Token để bảo mật hơn)
        const tokens = generateTokens(user);

        // 4. Cập nhật lại Refresh Token mới vào Database
        await db.query('UPDATE users SET refresh_token = ? WHERE id = ?', [tokens.refreshToken, user.id]);

        res.json({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
    } catch (err) {
        res.status(403).json({ error: "Refresh Token đã hết hạn. Vui lòng đăng nhập lại." });
    }
};

// ==========================================
// ĐĂNG XUẤT (THU HỒI TOKEN)
// ==========================================
exports.logout = async (req, res) => {
    try {
        // Xóa Refresh Token trong Database của người dùng hiện tại
        await db.query('UPDATE users SET refresh_token = NULL WHERE id = ?', [req.user.id]);
        res.json({ message: "Đăng xuất thành công" });
    } catch (err) {
        res.status(500).json({ error: "Lỗi máy chủ khi đăng xuất" });
    }
};

// ==========================================
// THÔNG TIN TÀI KHOẢN (LẤY PROFILE & ROLE)
// ==========================================
exports.getMe = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id, username, email, role, avatar, google_id, created_at FROM users WHERE id = ?', [req.user.id]);
        if (rows.length === 0) return res.status(404).json({ error: "Người dùng không tồn tại" });
        res.json(rows[0]);
    } catch (err) {
        console.error("❌ Lỗi tải hồ sơ:", err);
        res.status(500).json({ error: "Lỗi hệ thống khi tải thông tin hồ sơ." });
    }
};

// ==========================================
// CẬP NHẬT HỒ SƠ CÁ NHÂN (UPDATE PROFILE)
// ==========================================
exports.updateProfile = async (req, res) => {
    const userId = req.user.id;
    const { username, avatar, currentPassword, newPassword } = req.body;

    if (username && username.trim().length < 3) {
        return res.status(400).json({ error: "Tên đăng nhập phải có ít nhất 3 ký tự." });
    }

    try {
        // 1. Lấy thông tin hiện tại của user
        const [rows] = await db.query('SELECT * FROM users WHERE id = ?', [userId]);
        if (rows.length === 0) {
            return res.status(404).json({ error: "Người dùng không tồn tại." });
        }
        const user = rows[0];

        const updateFields = [];
        const updateParams = [];

        // 2. Cập nhật Tên hiển thị (Username)
        if (username && username.trim() !== '') {
            const cleanUsername = username.trim();
            if (cleanUsername !== user.username) {
                // Kiểm tra trùng username
                const [existing] = await db.query('SELECT id FROM users WHERE username = ? AND id != ?', [cleanUsername, userId]);
                if (existing.length > 0) {
                    return res.status(400).json({ error: "Tên hiển thị này đã được sử dụng." });
                }
                updateFields.push('username = ?');
                updateParams.push(cleanUsername);
            }
        }

        // 3. Cập nhật Ảnh đại diện (Avatar)
        if (avatar && avatar.startsWith('data:image/')) {
            const fs = require('fs');
            const path = require('path');

            const matches = avatar.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
            if (!matches || matches.length !== 3) {
                return res.status(400).json({ error: "Ảnh đại diện không đúng định dạng Base64." });
            }

            const imageBuffer = Buffer.from(matches[2], 'base64');
            const extension = matches[1].split('/')[1] || 'png';
            const fileName = `user_${userId}_${Date.now()}.${extension}`;
            const uploadDir = path.join(__dirname, '../public/uploads/avatars');

            if (!fs.existsSync(uploadDir)) {
                fs.mkdirSync(uploadDir, { recursive: true });
            }

            const filePath = path.join(uploadDir, fileName);
            fs.writeFileSync(filePath, imageBuffer);

            const avatarUrl = `/uploads/avatars/${fileName}`;
            updateFields.push('avatar = ?');
            updateParams.push(avatarUrl);
        }

        // 4. Thay đổi Mật khẩu (Chỉ áp dụng khi google_id trống)
        if (newPassword && newPassword.trim() !== '') {
            if (user.google_id) {
                return res.status(400).json({ error: "Tài khoản liên kết Google không cần quản lý mật khẩu trực tiếp." });
            }

            if (!currentPassword) {
                return res.status(400).json({ error: "Vui lòng nhập mật khẩu hiện tại để thay đổi mật khẩu." });
            }

            const match = await bcrypt.compare(currentPassword, user.password);
            if (!match) {
                return res.status(400).json({ error: "Mật khẩu hiện tại không chính xác." });
            }

            if (newPassword.length < 6) {
                return res.status(400).json({ error: "Mật khẩu mới phải có ít nhất 6 ký tự." });
            }

            const hashedPassword = await bcrypt.hash(newPassword, 10);
            updateFields.push('password = ?');
            updateParams.push(hashedPassword);
        }

        // 5. Lưu thay đổi
        if (updateFields.length > 0) {
            updateParams.push(userId);
            await db.query(`UPDATE users SET ${updateFields.join(', ')} WHERE id = ?`, updateParams);
        }

        // Lấy thông tin sau khi cập nhật để trả về cho Frontend
        const [updatedRows] = await db.query('SELECT id, username, email, role, avatar, google_id, created_at FROM users WHERE id = ?', [userId]);
        
        res.json({
            success: true,
            message: "Cập nhật hồ sơ cá nhân thành công.",
            user: updatedRows[0]
        });

    } catch (error) {
        console.error("Lỗi khi cập nhật hồ sơ cá nhân:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi cập nhật hồ sơ." });
    }
};

// ==========================================
// XÓA TÀI KHOẢN AN TOÀN (DELETE ACCOUNT FLOW)
// ==========================================
exports.deleteAccount = async (req, res) => {
    const userId = req.user.id;
    try {
        // 🛠️ BƯỚC 1: DỌN DẸP DỮ LIỆU LIÊN QUAN TRÁNH LỖI RÀNG BUỘC KHÓA NGOẠI
        
        // 1.1. Xóa tiến độ học tập của người dùng trong bảng user_progress
        try { await db.query('DELETE FROM user_progress WHERE user_id = ?', [userId]); } catch (e) { }
        
        // 1.2. Xóa các thẻ flashcards (con) nằm bên trong bộ thẻ (cha) của người dùng này
        await db.query(
            'DELETE FROM flashcards WHERE set_id IN (SELECT id FROM flashcard_sets WHERE user_id = ?)',
            [userId]
        );

        // 1.3. Xóa các bộ thẻ do người dùng này tạo ra
        await db.query('DELETE FROM flashcard_sets WHERE user_id = ?', [userId]);

        // 1.4. Xóa các đề xuất ngữ nghĩa của người dùng
        await db.query('DELETE FROM vocab_suggestions WHERE user_id = ?', [userId]);

        // 1.5. Xóa các bình luận và lịch sử tra cứu của người dùng
        try { await db.query('DELETE FROM comments WHERE user_id = ?', [userId]); } catch (e) { }
        try { await db.query('DELETE FROM vocab_comments WHERE user_id = ?', [userId]); } catch (e) { }
        try { await db.query('DELETE FROM search_history WHERE user_id = ?', [userId]); } catch (e) { }
        
        // 1.6. Xóa kỷ lục điểm số các minigame của người dùng
        try { await db.query('DELETE FROM match_scores WHERE user_id = ?', [userId]); } catch (e) { }

        // 🛠️ BƯỚC 2: XÓA BẢN GHI NGƯỜI DÙNG KHỎI BẢNG USERS
        await db.query('DELETE FROM users WHERE id = ?', [userId]);

        res.json({ success: true, message: "Tài khoản và tất cả dữ liệu liên quan đã được xóa vĩnh viễn thành công." });
    } catch (err) {
        console.error("Lỗi khi tự xóa tài khoản người dùng:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi thực hiện xóa tài khoản." });
    }
};

// ==========================================
// BÁO CÁO TOÀN DIỆN (SEND REPORT EMAIL)
// ==========================================
exports.sendReport = async (req, res) => {
    const { category, title, description } = req.body;
    const username = req.user ? req.user.username : 'Học viên ẩn danh';
    const email = req.user ? req.user.email : 'Không có';

    if (!category || !title || !description) {
        return res.status(400).json({ error: "Vui lòng điền đầy đủ thông tin: Phân loại, Tiêu đề và Mô tả." });
    }

    const mailOptions = {
        from: `"Nihongo Web Report" <${process.env.MY_EMAIL}>`,
        to: process.env.MY_EMAIL,
        subject: `[BÁO CÁO HỆ THỐNG] - [${category}] - ${title}`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #edf2f7; border-radius: 12px; padding: 25px; box-shadow: 0 4px 10px rgba(0,0,0,0.05); background-color: #ffffff;">
                <h2 style="color: #ff4757; border-bottom: 2px solid #ff4757; padding-bottom: 10px; margin-top: 0;">Báo Cáo & Góp Ý Từ Học Viên</h2>
                <p><strong>Người gửi:</strong> <span style="color: #6c5ce7; font-weight: bold;">${username}</span></p>
                <p><strong>Email học viên:</strong> <span>${email}</span></p>
                <p><strong>Phân loại:</strong> <span style="background: #f1f2f6; padding: 4px 10px; border-radius: 6px; font-weight: 600; color: #2f3542;">${category}</span></p>
                <p><strong>Tiêu đề:</strong> <span style="font-weight: 600;">${title}</span></p>
                <p><strong>Nội dung chi tiết:</strong></p>
                <div style="background-color: #f8f9fa; border-left: 4px solid #6c5ce7; padding: 15px; border-radius: 4px; font-style: italic; white-space: pre-wrap; line-height: 1.5; color: #2f3542;">${description}</div>
            </div>
        `
    };

    try {
        await transporter.sendMail(mailOptions);
        res.json({ success: true, message: "Đã gửi báo cáo thành công! Cảm ơn sự đóng góp của bạn." });
    } catch (error) {
        console.error("Lỗi gửi email báo cáo:", error);
        res.status(500).json({ error: "Lỗi máy chủ, không thể gửi báo cáo vào lúc này!" });
    }
};

// ==========================================
// LẤY CẤU HÌNH HỆ THỐNG CÔNG KHAI (ABOUT LINKS)
// ==========================================
exports.getSettings = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT setting_key, setting_value FROM system_settings');
        const settings = {};
        rows.forEach(r => {
            settings[r.setting_key] = r.setting_value;
        });
        res.json({ success: true, settings });
    } catch (err) {
        console.error("Lỗi lấy cấu hình hệ thống:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy cấu hình hệ thống." });
    }
};