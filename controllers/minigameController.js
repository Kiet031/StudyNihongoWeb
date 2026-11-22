const db = require('../config/db');

// ===================================================================
// CONTROLLER: QUẢN LÝ ĐIỂM SỐ VÀ BẢNG XẾP HẠNG CÁC MINIGAME
// ===================================================================

// 1. Lưu kỷ lục mới sau khi chơi xong game Ghép Thẻ
exports.saveMatchScore = async (req, res) => {
    const userId = req.user.id;
    const { setId, score, timeSeconds } = req.body;

    const ownedSetId = Number(setId);
    const numericScore = Number(score);
    const seconds = Number(timeSeconds);
    if (!Number.isSafeInteger(ownedSetId) || ownedSetId <= 0 || !Number.isSafeInteger(numericScore)
        || numericScore < 0 || numericScore > 1000000 || !Number.isFinite(seconds) || seconds < 0 || seconds > 9999.9) {
        return res.status(400).json({ error: 'Thông tin lưu điểm không hợp lệ.' });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [sets] = await connection.query('SELECT id FROM flashcard_sets WHERE id = ? AND user_id = ? FOR UPDATE', [ownedSetId, userId]);
        if (sets.length !== 1) {
            await connection.rollback();
            return res.status(403).json({ error: 'Bạn không có quyền lưu điểm cho bộ thẻ này.' });
        }
        await connection.query(
            "INSERT INTO match_scores (user_id, set_id, score, time_seconds) VALUES (?, ?, ?, ?)",
            [userId, ownedSetId, numericScore, seconds]
        );
        await connection.query('INSERT INTO ai_study_events (user_id, set_id, card_id, activity_type) VALUES (?, ?, NULL, ?)', [userId, ownedSetId, 'match_score']);
        await connection.commit();
        res.json({ success: true, message: "Đã lưu kỷ lục thành công!" });
    } catch (error) {
        await connection.rollback();
        console.error("Lỗi lưu điểm game:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi lưu điểm." });
    } finally {
        connection.release();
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
