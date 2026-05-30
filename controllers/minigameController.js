const db = require('../config/db');

// ===================================================================
// CONTROLLER: QUẢN LÝ ĐIỂM SỐ VÀ BẢNG XẾP HẠNG CÁC MINIGAME
// ===================================================================

// 1. Lưu kỷ lục mới sau khi chơi xong game Ghép Thẻ
exports.saveMatchScore = async (req, res) => {
    const userId = req.user.id;
    const { setId, score, timeSeconds } = req.body;

    if (!setId || score === undefined || timeSeconds === undefined) {
        return res.status(400).json({ error: "Thiếu thông tin lưu điểm!" });
    }

    try {
        await db.query(
            "INSERT INTO match_scores (user_id, set_id, score, time_seconds) VALUES (?, ?, ?, ?)",
            [userId, setId, score, timeSeconds]
        );
        res.json({ success: true, message: "Đã lưu kỷ lục thành công!" });
    } catch (error) {
        console.error("Lỗi lưu điểm game:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi lưu điểm." });
    }
};

// 2. Lấy Bảng xếp hạng (Top 5 điểm cao nhất của bộ thẻ này)
exports.getLeaderboard = async (req, res) => {
    const setId = req.params.setId;

    try {
        const [leaderboard] = await db.query(`
            SELECT u.username, m.score, m.time_seconds, m.played_at 
            FROM match_scores m
            JOIN users u ON m.user_id = u.id
            WHERE m.set_id = ?
            ORDER BY m.score DESC, m.time_seconds ASC
            LIMIT 5
        `, [setId]);

        res.json({ success: true, leaderboard });
    } catch (error) {
        console.error("Lỗi lấy bảng xếp hạng:", error);
        res.status(500).json({ error: "Lỗi lấy dữ liệu bảng xếp hạng." });
    }
};