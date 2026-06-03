const db = require('../config/db');
const jwt = require('jsonwebtoken');

// Hàm hỗ trợ dịch lười (Lazy Translation) qua Google Translate GTX API
const translateText = async (text, from = 'en', to = 'vi') => {
    if (!text) return '';
    try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(text)}`;
        const res = await fetch(url);
        if (res.ok) {
            const data = await res.json();
            if (data && data[0]) {
                return data[0].map(x => x[0]).join('');
            }
        }
    } catch (err) {
        console.error("❌ Lỗi dịch thuật:", err.message);
    }
    return '';
};

// =========================================================
// 1. KIỂM TRA SỐ LƯỢNG TỪ VỰNG TRONG SQL KHI BẬT SERVER
// =========================================================
exports.initDictionaryCache = async () => {
    try {
        console.log("⏳ Đang kiểm tra cơ sở dữ liệu từ vựng SQL...");
        const [countRows] = await db.query('SELECT COUNT(*) as count FROM vocabularies');
        const vocabCount = countRows[0].count;

        if (vocabCount === 0) {
            console.log("⚠️ Cơ sở dữ liệu từ vựng hiện đang trống! Hãy thêm dữ liệu trực tiếp vào bảng SQL.");
        } else {
            console.log(`✅ Cơ sở dữ liệu từ vựng đã sẵn sàng với ${vocabCount} từ vựng.`);
        }
    } catch (err) {
        console.error("❌ Lỗi kiểm tra cơ sở dữ liệu từ vựng:", err);
    }
};

// =========================================================
// 2. API GỢI Ý TỪ KHÓA (SUGGEST) - TRUY VẤN TRỰC TIẾP SQL
// =========================================================
exports.suggestWords = async (req, res) => {
    const q = req.query.q ? req.query.q.trim().toLowerCase() : "";
    if (!q) return res.json([]);

    try {
        const [rows] = await db.query(
            `SELECT id, word AS kanji, reading, 
                    COALESCE(NULLIF(meaning_vi, ''), meaning_en) AS meaning, 
                    roles AS type, 
                    NULL AS hanviet 
             FROM vocabularies 
             WHERE word LIKE ? OR reading LIKE ? OR meaning_vi LIKE ? OR meaning_en LIKE ?
             LIMIT 8`,
            [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`]
        );
        res.json(rows);
    } catch (error) {
        console.error("❌ Lỗi gợi ý từ vựng:", error);
        res.status(500).json({ error: error.message });
    }
};

// =========================================================
// 3. API TRA CỨU TỪ VỰNG - LAZY TRANSLATION INTEGRATION
// =========================================================
exports.searchWord = async (req, res) => {
    const keyword = req.query.q;
    if (!keyword) return res.status(400).json({ message: "Vui lòng nhập từ khóa." });

    try {
        const lowerKeyword = keyword.trim().toLowerCase();

        // 1. Thử tìm chính xác trước
        let [rows] = await db.query(
            `SELECT id, word AS kanji, reading, meaning_en, meaning_vi, 
                    roles AS type, NULL AS hanviet 
             FROM vocabularies 
             WHERE word = ? OR reading = ? OR id = ? 
             LIMIT 1`,
            [lowerKeyword, lowerKeyword, lowerKeyword]
        );

        // 2. Fallback tìm kiếm tương đối nếu không khớp hoàn toàn
        if (rows.length === 0) {
            [rows] = await db.query(
                `SELECT id, word AS kanji, reading, meaning_en, meaning_vi, 
                        roles AS type, NULL AS hanviet 
                 FROM vocabularies 
                 WHERE word LIKE ? OR reading LIKE ? 
                 LIMIT 1`,
                [`%${lowerKeyword}%`, `%${lowerKeyword}%`]
            );
        }

        if (rows.length > 0) {
            const foundWord = rows[0];
            let meaning = foundWord.meaning_vi;

            // Cơ chế dịch lười (Lazy Translation) khi meaning_vi trống
            if (!meaning || meaning.trim() === '') {
                let translated = '';
                if (foundWord.meaning_en && foundWord.meaning_en.trim() !== '') {
                    translated = await translateText(foundWord.meaning_en, 'en', 'vi');
                } else {
                    translated = await translateText(foundWord.kanji, 'ja', 'vi');
                }

                if (translated && translated.trim() !== '') {
                    await db.query('UPDATE vocabularies SET meaning_vi = ? WHERE id = ?', [translated, foundWord.id]);
                    meaning = translated;
                } else {
                    meaning = foundWord.meaning_en || 'Chưa có ý nghĩa';
                }
            }

            foundWord.meaning = meaning;
            delete foundWord.meaning_vi;
            delete foundWord.meaning_en;

            let historyResult = { search_count: 1 };
            const authHeader = req.headers['authorization'];

            if (authHeader) {
                try {
                    const token = authHeader.split(" ")[1];
                    const decoded = jwt.verify(token, process.env.TOKEN_SECRET);
                    const userId = decoded.id;

                    const sql = `
                        INSERT INTO search_history (user_id, search_key, search_count, last_searched)
                        VALUES (?, ?, 1, NOW())
                        ON DUPLICATE KEY UPDATE 
                        search_count = search_count + 1, 
                        last_searched = NOW();
                    `;
                    await db.query(sql, [userId, foundWord.kanji]);

                    const [historyRows] = await db.query(
                        'SELECT * FROM search_history WHERE user_id = ? AND search_key = ?',
                        [userId, foundWord.kanji]
                    );
                    if (historyRows.length > 0) historyResult = historyRows[0];
                } catch (err) {
                    console.log("Token expired or guest user.");
                }
            }

            res.json({ vocab: foundWord, history: historyResult });

        } else {
            res.status(404).json({ message: "Không tìm thấy từ này." });
        }
    } catch (error) {
        console.error("❌ Lỗi tra cứu từ vựng:", error);
        res.status(500).json({ error: error.message });
    }
};

// =========================================================
// 4. API BÌNH LUẬN VÀ ĐỀ XUẤT GÓP Ý NGHĨA
// =========================================================
exports.getComments = async (req, res) => {
    const { vocabId } = req.params;
    try {
        const [rows] = await db.query(`
            SELECT c.id, c.content, c.created_at, u.username, u.avatar 
            FROM vocab_comments c
            JOIN users u ON c.user_id = u.id
            WHERE c.vocab_id = ?
            ORDER BY c.created_at DESC
        `, [vocabId]);

        res.json({ success: true, comments: rows });
    } catch (error) {
        console.error("❌ Lỗi lấy danh sách bình luận:", error);
        res.status(500).json({ error: error.message });
    }
};

exports.addComment = async (req, res) => {
    const { vocabId } = req.params;
    const { content } = req.body;
    const userId = req.user.id;

    if (!content || content.trim() === '') {
        return res.status(400).json({ error: "Nội dung bình luận không được trống." });
    }

    try {
        await db.query(`
            INSERT INTO vocab_comments (vocab_id, user_id, content) 
            VALUES (?, ?, ?)
        `, [vocabId, userId, content]);

        res.json({ success: true, message: "Đăng bình luận thành công!" });
    } catch (error) {
        console.error("❌ Lỗi đăng bình luận:", error);
        res.status(500).json({ error: error.message });
    }
};

exports.addSuggestion = async (req, res) => {
    const { vocabId } = req.params;
    const { suggested_meaning } = req.body;
    const userId = req.user.id;

    if (!suggested_meaning || suggested_meaning.trim() === '') {
        return res.status(400).json({ error: "Nội dung đề xuất không được trống." });
    }

    try {
        await db.query(`
            INSERT INTO vocab_suggestions (vocab_id, user_id, suggested_meaning, status) 
            VALUES (?, ?, ?, 'Pending')
        `, [vocabId, userId, suggested_meaning]);

        res.json({ success: true, message: "Gửi đóng góp nghĩa thành công! Đang chờ duyệt." });
    } catch (error) {
        console.error("❌ Lỗi gửi góp ý ngữ nghĩa:", error);
        res.status(500).json({ error: error.message });
    }
};