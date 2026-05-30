const jwt = require('jsonwebtoken');

module.exports = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    if (!authHeader) return res.status(401).json({ error: "Bạn cần đăng nhập để thực hiện" });

    const token = authHeader.split(" ")[1];
    if (!token) return res.status(401).json({ error: "Token không hợp lệ" });

    try {
        const verified = jwt.verify(token, process.env.TOKEN_SECRET);
        req.user = verified; // Lưu thông tin người dùng vào request
        next();
    } catch (err) {
        // NẾU HẾT HẠN: Trả về mã lỗi riêng biệt để Frontend tự động lấy Token mới
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ error: "TokenExpired", message: "Access Token đã hết hạn" });
        }
        
        // NẾU BỊ SAI LỆCH (bị sửa đổi, fake token...):
        res.status(403).json({ error: "Token không hợp lệ" });
    }
};