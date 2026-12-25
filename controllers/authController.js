const db = require('../config/db');
const bcrypt = require('bcrypt');
const { OAuth2Client } = require('google-auth-library');
const nodemailer = require('nodemailer');
const { randomInt } = require('node:crypto');
const {
    withTransaction, createSession, rotateSession, revokeSession, readRefreshCookie,
    sendSession, clearRefreshCookie, lockSession, createDeletionChallenge
} = require('../services/authSessions');
const { readGoogleIdentity, verifyDeletionProof, deletionError, deleteUserData } = require('../services/accountDeletionAuth');
const { encodeAvatar } = require('../services/avatarImages');
const { refundHits } = require('../services/rateLimit');
const { issueOtp, releaseOtp, checkOtp, consumeOtp, normalizeEmail } = require('../services/emailOtp');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.MY_EMAIL,
        pass: process.env.MY_EMAIL_PASSWORD
    }
});

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const isEmail = (value) => typeof value === 'string' && value.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

// ==========================================
// ĐĂNG KÝ, GỬI OTP
// ==========================================
exports.sendOTP = async (req, res) => {
    const { email } = req.body || {};
    if (!isEmail(email)) return res.status(400).json({ error: "Vui lòng nhập email hợp lệ." });

    try {
        const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) return res.status(400).json({ error: "Email này đã được đăng ký!" });

        const issued = await issueOtp(withTransaction, db, email);
        if (issued.status === 429) {
            res.set('Retry-After', String(issued.retryAfter));
            return res.status(429).json({ error: `Bạn vừa yêu cầu mã. Hãy thử lại sau ${issued.retryAfter} giây.` });
        }

        const mailOptions = {
            from: `"Hanano" <${process.env.MY_EMAIL}>`,
            to: email,
            subject: 'Mã xác nhận đăng ký tài khoản Hanano',
            html: `<div style="font-family: Arial, sans-serif; text-align: center; padding: 20px;">
                    <h2>Chào mừng đến với Hanano!</h2>
                    <p>Mã xác nhận của bạn là:</p>
                    <h1 style="color: #ff4757; letter-spacing: 5px;">${issued.otp}</h1>
                    <p>Mã này sẽ hết hạn sau 5 phút. Vui lòng không chia sẻ cho người khác.</p>
                   </div>`
        };

        try {
            await transporter.sendMail(mailOptions);
        } catch (error) {
            console.error("Lỗi gửi mail:", error.code || error.name);
            await releaseOtp(db, email).catch(() => {});
            return res.status(500).json({ error: "Không thể gửi mail. Vui lòng thử lại sau." });
        }
        res.json({ message: "Đã gửi mã xác nhận đến email của bạn!" });
    } catch (error) {
        console.error("Lỗi tạo mã xác nhận:", error.code || error.name);
        res.status(503).json({ error: "Chưa thể gửi mã xác nhận lúc này. Vui lòng thử lại sau." });
    }
};

const otpErrors = {
    missing: [400, "Vui lòng lấy mã xác nhận trước."],
    expired: [400, "Mã xác nhận đã hết hạn."],
    wrong: [400, "Mã xác nhận không chính xác."],
    locked: [429, "Bạn đã nhập sai quá nhiều lần. Hãy yêu cầu mã mới."]
};

exports.register = async (req, res) => {
    const { username, password, email, otp } = req.body || {};
    if (typeof username !== 'string' || username.length < 3 || typeof password !== 'string' || password.length < 6
        || !isEmail(email) || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
        return res.status(400).json({ error: "Nhập tên đăng nhập từ 3 ký tự, mật khẩu từ 6 ký tự, email hợp lệ và mã xác nhận 6 số." });
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const result = await withTransaction(db, async (connection) => {
            const status = await checkOtp(connection, email, otp);
            if (status !== 'ok') return { otp: status };
            try {
                await connection.execute('INSERT INTO users (username, password, email) VALUES (?, ?, ?)', [username, hashedPassword, normalizeEmail(email)]);
            } catch (error) {
                if (error.code === 'ER_DUP_ENTRY') return { duplicate: true };
                throw error;
            }
            await consumeOtp(connection, email);
            return { created: true };
        });

        if (result.otp) {
            const [status, message] = otpErrors[result.otp];
            return res.status(status).json({ error: message });
        }
        if (result.duplicate) return res.status(409).json({ error: "Tên đăng nhập hoặc email đã tồn tại." });
        res.status(201).json({ message: "Đăng ký thành công!" });
    } catch (err) {
        console.error('Lỗi đăng ký:', err.code || err.name);
        res.status(500).json({ error: "Lỗi hệ thống khi đăng ký. Vui lòng thử lại." });
    }
};

// ==========================================
// ĐĂNG NHẬP THƯỜNG
// ==========================================
exports.login = async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
        return res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
    }
    try {
        const [[user]] = await db.execute('SELECT id, username, password, avatar, role FROM users WHERE username = ?', [username]);
        if (!user?.password || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
        }
        const session = await createSession(db, user.id, user.password);
        if (!session) return res.status(401).json({ error: 'Thông tin đăng nhập đã thay đổi. Vui lòng thử lại.' });
        await refundHits(req);
        return sendSession(res, session, { message: 'Đăng nhập thành công', username: user.username, avatar: user.avatar, role: user.role });
    } catch (err) {
        console.error('Lỗi đăng nhập:', err.code || err.name);
        res.status(500).json({ error: "Lỗi hệ thống khi đăng nhập." });
    }
};

// ==========================================
// ĐĂNG NHẬP GOOGLE
// ==========================================
const USERNAME_MAX = 50; // users.username là VARCHAR(50) và không cho trùng

// Tên Google có thể trùng với người khác hoặc quá dài, nên khi trùng thì thêm số vào sau tên.
async function createGoogleUser({ googleId, email, name, picture }) {
    const base = [...(String(name || '').trim() || String(email).split('@')[0])];
    for (let attempt = 0; attempt < 6; attempt += 1) {
        const suffix = attempt ? ` ${randomInt(1000, 1_000_000)}` : '';
        const username = base.slice(0, USERNAME_MAX - suffix.length).join('').trim() + suffix;
        try {
            const [result] = await db.query(
                'INSERT INTO users (username, email, google_id, avatar) VALUES (?, ?, ?, ?)',
                [username, email, googleId, picture]
            );
            return { id: result.insertId, username, email, avatar: picture };
        } catch (error) {
            if (error.code !== 'ER_DUP_ENTRY') throw error;
            // Có thể trùng vì chính người này vừa được tạo ở một request khác (bấm hai lần).
            const [[created]] = await db.query('SELECT * FROM users WHERE google_id = ?', [googleId]);
            if (created) return created;
        }
    }
    throw new Error('Không tạo được tên đăng nhập chưa ai dùng');
}

exports.googleLogin = async (req, res) => {
    const { credential } = req.body || {};

    let payload;
    try {
        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: process.env.GOOGLE_CLIENT_ID,
        });
        payload = ticket.getPayload();
    } catch (error) {
        console.error('Lỗi xác thực Google:', error.code || error.name);
        return res.status(401).json({ error: 'Xác thực Google thất bại.' });
    }

    try {
        const { sub: googleId, email, name, picture } = payload;

        const [existingUsers] = await db.query('SELECT * FROM users WHERE google_id = ? OR email = ?', [googleId, email]);

        let user;
        if (existingUsers.length > 0) {
            user = existingUsers[0];
            if (!user.google_id) {
                await db.query('UPDATE users SET google_id = ?, avatar = ? WHERE id = ?', [googleId, picture, user.id]);
            }
        } else {
            user = await createGoogleUser({ googleId, email, name, picture });
        }

        const session = await createSession(db, user.id);
        if (!session) return res.status(401).json({ error: 'Tài khoản không còn hợp lệ.' });
        await refundHits(req);
        return sendSession(res, session, {
            message: "Đăng nhập Google thành công",
            username: user.username,
            avatar: user.avatar || picture,
            role: user.role || 'user'
        });

    } catch (error) {
        console.error('Không thể tạo phiên đăng nhập Google:', error.code || error.name);
        return res.status(503).json({ error: 'Máy chủ chưa thể tạo phiên đăng nhập. Vui lòng thử lại sau.' });
    }
};

// ==========================================
// REFRESH TOKEN (CẤP LẠI TOKEN MỚI)
// ==========================================
exports.refreshToken = async (req, res) => {
    try {
        const session = await rotateSession(db, readRefreshCookie(req), req.get('X-Nihongo-Session-Id'));
        if (!session) return res.status(401).json({ error: 'SessionRevoked' });
        return sendSession(res, session);
    } catch (error) {
        console.error('Không thể gia hạn phiên:', error.code || error.name);
        return res.status(503).json({ error: 'Chưa thể gia hạn phiên lúc này.' });
    }
};

// ==========================================
// ĐĂNG XUẤT (THU HỒI TOKEN)
// ==========================================
exports.logout = async (req, res) => {
    try {
        const cleared = await revokeSession(db, readRefreshCookie(req), req.get('X-Nihongo-Session-Id'), req.user);
        if (cleared) clearRefreshCookie(res);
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
const profileColumns = 'id, username, email, role, avatar, google_id, created_at';

exports.updateProfile = async (req, res) => {
    const userId = req.user.id;
    const { username, avatar, currentPassword, newPassword } = req.body || {};
    const changingPassword = typeof newPassword === 'string' && Boolean(newPassword.trim());

    if ((username !== undefined && typeof username !== 'string') || (newPassword !== undefined && typeof newPassword !== 'string')) {
        return res.status(400).json({ error: 'Thông tin cập nhật không hợp lệ.' });
    }
    if (username && username.trim().length < 3) {
        return res.status(400).json({ error: 'Tên đăng nhập phải có ít nhất 3 ký tự.' });
    }
    if (changingPassword && (typeof currentPassword !== 'string' || !currentPassword || newPassword.length < 6)) {
        return res.status(400).json({ error: 'Nhập mật khẩu hiện tại và mật khẩu mới từ 6 ký tự trở lên.' });
    }

    try {
        const image = avatar === undefined ? null : await encodeAvatar(avatar);
        if (avatar !== undefined && !image) {
            return res.status(400).json({ error: 'Chọn ảnh PNG, JPEG hoặc WebP hợp lệ, tối đa 3 MB.' });
        }
        const result = await withTransaction(db, async (connection) => {
            const [[user]] = await connection.execute(
                'SELECT username, password, google_id FROM users WHERE id = ? FOR UPDATE', [userId]
            );
            if (!user || !(await lockSession(connection, req.user))) return { status: 401, error: 'SessionRevoked' };

            const fields = [];
            const values = [];
            if (changingPassword) {
                if (user.google_id) return { status: 400, error: 'Tài khoản liên kết Google quản lý mật khẩu qua Google.' };
                if (!user.password || !(await bcrypt.compare(currentPassword, user.password))) {
                    return { status: 400, error: 'Mật khẩu hiện tại không chính xác.' };
                }
                fields.push('password = ?');
                values.push(await bcrypt.hash(newPassword, 10));
            }
            if (username && username !== user.username) {
                fields.push('username = ?');
                values.push(username);
            }
            if (image) {
                await connection.execute(
                    'INSERT INTO user_avatars (user_id, image) VALUES (?, ?) ON DUPLICATE KEY UPDATE image = ?',
                    [userId, image, image]
                );
                fields.push('avatar = ?');
                values.push('/api/auth/avatars/' + userId + '?v=' + Date.now());
            }
            if (fields.length) {
                await connection.execute('UPDATE users SET ' + fields.join(', ') + ' WHERE id = ?', [...values, userId]);
            }
            if (changingPassword) {
                await connection.execute('DELETE FROM auth_sessions WHERE user_id = ?', [userId]);
            }
            const [[updatedUser]] = await connection.execute('SELECT ' + profileColumns + ' FROM users WHERE id = ?', [userId]);
            return { user: updatedUser };
        });

        if (result.error) return res.status(result.status).json({ error: result.error });
        if (changingPassword) clearRefreshCookie(res);
        return res.json({ success: true, reauthenticationRequired: changingPassword, user: result.user });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Tên hiển thị này đã được sử dụng.' });
        console.error('Không thể cập nhật hồ sơ:', error.code || error.name);
        return res.status(500).json({ error: 'Lỗi máy chủ khi cập nhật hồ sơ.' });
    }
};

exports.getAvatar = async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(404);

    try {
        const [[avatar]] = await db.execute('SELECT image FROM user_avatars WHERE user_id = ?', [id]);
        if (!avatar) return res.sendStatus(404);
        res.set({
            'Cache-Control': 'public, no-cache',
            'Content-Type': 'image/webp',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox"
        });
        return res.send(avatar.image);
    } catch (error) {
        console.error('Không thể tải ảnh đại diện:', error.code || error.name);
        return res.sendStatus(503);
    }
};

exports.getDeleteChallenge = async (req, res) => {
    if (!req.user.googleId || !process.env.GOOGLE_CLIENT_ID) {
        return res.status(400).json({ error: 'Tài khoản này dùng mật khẩu để xác thực lại.' });
    }
    const targetId = req.body?.targetUserId === undefined ? req.user.id : req.body.targetUserId;
    if (!Number.isSafeInteger(targetId) || targetId <= 0 || (targetId !== req.user.id && req.user.role !== 'admin')) {
        return res.status(403).json({ error: 'Bạn không có quyền xác thực cho tài khoản này.' });
    }
    try {
        const nonce = await createDeletionChallenge(db, req.user, targetId);
        if (!nonce) return res.status(401).json({ error: 'SessionRevoked' });
        return res.json({ nonce, googleClientId: process.env.GOOGLE_CLIENT_ID });
    } catch (error) {
        console.error('Không thể tạo xác thực Google:', error.code || error.name);
        return res.status(503).json({ error: 'Chưa thể xác thực lại bằng Google.' });
    }
};

exports.deleteAccount = async (req, res) => {
    const { password, googleCredential } = req.body || {};
    if ((!req.user.googleId && (typeof password !== 'string' || !password || password.length > 100))
        || (req.user.googleId && !googleCredential)) {
        return res.status(403).json({ error: deletionError });
    }

    try {
        const identity = req.user.googleId ? await readGoogleIdentity(googleCredential) : null;
        const result = await withTransaction(db, async (connection) => {
            const [[user]] = await connection.execute('SELECT password, google_id FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
            const status = await verifyDeletionProof(connection, user, req.user, req.user.id, { password, identity });
            if (status !== 200) return status;

            await deleteUserData(connection, req.user.id);
            return 200;
        });

        if (result === 401) return res.status(result).json({ error: 'SessionRevoked' });
        if (result === 403) return res.status(result).json({ error: deletionError });
        clearRefreshCookie(res);
        return res.json({ success: true, message: 'Tài khoản và dữ liệu liên quan đã được xóa.' });
    } catch (error) {
        console.error('Không thể xóa tài khoản:', error.code || error.name);
        return res.status(500).json({ error: 'Lỗi máy chủ khi thực hiện xóa tài khoản.' });
    }
};

// ==========================================
// BÁO CÁO TOÀN DIỆN (SEND REPORT EMAIL)
// ==========================================
exports.sendReport = async (req, res) => {
    const { category, title, description } = req.body;
    const username = escapeHtml(req.user ? req.user.username : 'Học viên ẩn danh');

    if (typeof category !== 'string' || typeof title !== 'string' || typeof description !== 'string'
        || !category || !title || !description) {
        return res.status(400).json({ error: "Vui lòng điền đầy đủ thông tin: Phân loại, Tiêu đề và Mô tả." });
    }

    let email = 'Không có';
    try {
        const [[row]] = await db.execute('SELECT email FROM users WHERE id = ?', [req.user.id]);
        if (row?.email) email = escapeHtml(row.email);
    } catch { /* gửi báo cáo kể cả khi không đọc được email */ }

    const mailOptions = {
        from: `"Hanano Report" <${process.env.MY_EMAIL}>`,
        to: process.env.MY_EMAIL,
        subject: `[BÁO CÁO HỆ THỐNG] - [${category.slice(0, 50)}] - ${title.slice(0, 100)}`.replace(/[\r\n]+/g, ' '),
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #edf2f7; border-radius: 12px; padding: 25px; box-shadow: 0 4px 10px rgba(0,0,0,0.05); background-color: #ffffff;">
                <h2 style="color: #ff4757; border-bottom: 2px solid #ff4757; padding-bottom: 10px; margin-top: 0;">Báo Cáo & Góp Ý Từ Học Viên</h2>
                <p><strong>Người gửi:</strong> <span style="color: #6c5ce7; font-weight: bold;">${username}</span></p>
                <p><strong>Email học viên:</strong> <span>${email}</span></p>
                <p><strong>Phân loại:</strong> <span style="background: #f1f2f6; padding: 4px 10px; border-radius: 6px; font-weight: 600; color: #2f3542;">${escapeHtml(category)}</span></p>
                <p><strong>Tiêu đề:</strong> <span style="font-weight: 600;">${escapeHtml(title)}</span></p>
                <p><strong>Nội dung chi tiết:</strong></p>
                <div style="background-color: #f8f9fa; border-left: 4px solid #6c5ce7; padding: 15px; border-radius: 4px; font-style: italic; white-space: pre-wrap; line-height: 1.5; color: #2f3542;">${escapeHtml(description)}</div>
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
