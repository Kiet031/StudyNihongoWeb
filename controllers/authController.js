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
        { expiresIn: process.env.TOKEN_LIFETIME || '15m' }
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
        res.status(500).json({ error: err.message });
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