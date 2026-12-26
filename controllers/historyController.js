const db = require('../config/db'); // Nhập database vào

// =========================================================
// 1. HÀM LẤY LỊCH SỬ MỚI NHẤT (30 TỪ KHÓA GẦN NHẤT)
// =========================================================
exports.getHistory = async (req, res) => {
    try {
        const sql = `SELECT search_key, search_count FROM search_history WHERE user_id = ? ORDER BY last_searched DESC LIMIT 30`;
        const [results] = await db.query(sql, [req.user.id]); // Dùng await vì db đã là promise
        res.json(results);
    } catch (err) {
        console.error("Lỗi lấy lịch sử:", err);
        res.status(500).json({ error: "Lỗi cơ sở dữ liệu" });
    }
};

// GET /api/search-history: ?limit=30 lấy các từ gần nhất, bỏ trống lấy toàn bộ
exports.listHistory = async (req, res) => {
    const { limit } = req.query;
    if (limit === undefined) return exports.getAllHistory(req, res);
    if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 100) {
        return res.status(400).json({ error: 'Số từ cần lấy phải từ 1 đến 100.' });
    }
    try {
        const [results] = await db.query(
            'SELECT search_key, search_count FROM search_history WHERE user_id = ? ORDER BY last_searched DESC LIMIT ?',
            [req.user.id, Number(limit)]
        );
        res.json(results);
    } catch (err) {
        console.error("Lỗi lấy lịch sử:", err);
        res.status(500).json({ error: "Lỗi cơ sở dữ liệu" });
    }
};

// =========================================================
// 2. HÀM XÓA 1 TỪ KHÓA LỊCH SỬ
// =========================================================
exports.deleteHistory = async (req, res) => {
    try {
        const word = req.params.word;
        const sql = 'DELETE FROM search_history WHERE search_key = ? AND user_id = ?';
        await db.query(sql, [word, req.user.id]);
        res.json({ message: "Đã xóa thành công" });
    } catch (err) {
        console.error("Lỗi xóa lịch sử:", err);
        res.status(500).json({ error: "Lỗi cơ sở dữ liệu" });
    }
};

// =========================================================
// 3. HÀM LẤY TOÀN BỘ LỊCH SỬ
// =========================================================
exports.getAllHistory = async (req, res) => {
    try {
        // Lấy tất cả, sắp xếp theo thời gian mới nhất
        const sql = `SELECT search_key, search_count, last_searched, is_learned 
                     FROM search_history 
                     WHERE user_id = ?
                     ORDER BY last_searched DESC`;
        const [results] = await db.query(sql, [req.user.id]);
        res.json(results);
    } catch (err) {
        console.error("Lỗi lấy toàn bộ lịch sử:", err);
        res.status(500).json({ error: "Lỗi cơ sở dữ liệu" });
    }
};

// =========================================================
// 4. HÀM XÓA TOAN BỘ LỊCH SỬ
// =========================================================
exports.deleteAllHistory = async (req, res) => {
    // console.log("Đã đi vào hàm deleteAllHistory - Sắp xóa toàn bộ lịch sử của user:", req.user.id);
    try {
        // Chỉ xóa dữ liệu của user đang đăng nhập (tránh xóa nhầm của người khác)
        const sql = 'DELETE FROM search_history WHERE user_id = ?';
        
        // Thực thi câu lệnh SQL
        const [result] = await db.query(sql, [req.user.id]);
        
        // Kiểm tra xem có bản ghi nào bị xóa không (tùy chọn, để log cho rõ ràng)
        console.log(`Đã xóa ${result.affectedRows} từ vựng khỏi lịch sử của user ${req.user.id}`);
        
        res.json({ message: "Đã xóa toàn bộ lịch sử thành công" });
    } catch (err) {
        console.error("Lỗi xóa toàn bộ lịch sử:", err);
        res.status(500).json({ error: "Lỗi cơ sở dữ liệu" });
    }
};