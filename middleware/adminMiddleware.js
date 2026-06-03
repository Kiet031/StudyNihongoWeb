const db = require('../config/db');

module.exports = async (req, res, next) => {
    // Phải được đặt sau authMiddleware để có req.user
    if (!req.user || !req.user.id) {
        return res.status(401).json({ error: "Bạn chưa đăng nhập để thực hiện hành động này." });
    }

    try {
        const [rows] = await db.query('SELECT role FROM users WHERE id = ?', [req.user.id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: "Tài khoản người dùng không tồn tại." });
        }

        const userRole = rows[0].role;
        if (userRole !== 'admin') {
            return res.status(403).json({ error: "Quyền truy cập bị từ chối. Chỉ dành cho Quản trị viên." });
        }

        // Người dùng hợp lệ là Admin
        next();
    } catch (err) {
        console.error("Lỗi xác thực quyền Admin:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi xác thực quyền Admin." });
    }
};
