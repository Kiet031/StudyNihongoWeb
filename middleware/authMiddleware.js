const jwt = require('jsonwebtoken');

function createAuthMiddleware(database) {
return async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    if (!authHeader) return res.status(401).json({ error: "Bạn cần đăng nhập để thực hiện" });

    const token = authHeader.split(" ")[1];
    if (!token) return res.status(401).json({ error: "Token không hợp lệ" });

    try {
        const verified = jwt.verify(token, process.env.TOKEN_SECRET);
        if (!Number.isSafeInteger(Number(verified.id)) || Number(verified.id) <= 0) {
            return res.status(403).json({ error: 'Token không hợp lệ' });
        }
        const [users] = await (database || require('../config/db')).query('SELECT id FROM users WHERE id = ? LIMIT 1', [verified.id]);
        if (users.length !== 1) return res.status(401).json({ error: 'Phiên đăng nhập không còn hợp lệ.' });
        req.user = verified; // Lưu thông tin người dùng vào request
        next();
    } catch (err) {
        // NẾU HẾT HẠN: Trả về mã lỗi riêng biệt để Frontend tự động lấy Token mới
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ error: "TokenExpired", message: "Access Token đã hết hạn" });
        }

        // NẾU BỊ SAI LỆCH (bị sửa đổi, fake token...):
        if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
            return res.status(403).json({ error: 'Token không hợp lệ' });
        }
        res.status(503).json({ error: 'Chưa thể xác thực tài khoản lúc này.' });
    }
};
}

module.exports = createAuthMiddleware();
module.exports.createAuthMiddleware = createAuthMiddleware;
