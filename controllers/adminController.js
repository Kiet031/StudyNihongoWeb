const db = require('../config/db');
const { withTransaction } = require('../services/authSessions');
const { readGoogleIdentity, verifyDeletionProof, deletionError, deleteUserData } = require('../services/accountDeletionAuth');
const { rankedVocabularyFilter } = require('../services/vocabularySearch');

// ==========================================
// 1. THỐNG KÊ TỔNG QUAN (ANALYTICS)
// ==========================================
exports.getAnalytics = async (req, res) => {
    try {
        // Tổng số người dùng
        const [userCountRows] = await db.query('SELECT COUNT(*) AS count FROM users');
        const totalUsers = userCountRows[0].count;

        // Tổng số bộ thẻ
        const [setCountRows] = await db.query('SELECT COUNT(*) AS count FROM flashcard_sets');
        const totalSets = setCountRows[0].count;

        // Tổng số lượt tra cứu (tổng của search_count trong search_history)
        const [searchCountRows] = await db.query('SELECT IFNULL(SUM(search_count), 0) AS count FROM search_history');
        const totalLookups = searchCountRows[0].count;

        // Danh sách từ khóa hot (được tìm kiếm nhiều nhất)
        const [hotKeywords] = await db.query(`
            SELECT search_key AS keyword, SUM(search_count) AS count 
            FROM search_history 
            GROUP BY search_key 
            ORDER BY count DESC 
            LIMIT 5
        `);

        res.json({
            success: true,
            analytics: {
                totalUsers,
                totalSets,
                totalLookups,
                hotKeywords
            }
        });
    } catch (err) {
        console.error("Lỗi lấy dữ liệu thống kê:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy dữ liệu thống kê." });
    }
};

// ==========================================
// 2. QUẢN LÝ NGƯỜI DÙNG (CRUD USERS)
// ==========================================
exports.getUsers = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id, username, email, role, created_at FROM users ORDER BY created_at DESC');
        res.json({ success: true, users: rows });
    } catch (err) {
        console.error("Lỗi lấy danh sách người dùng:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách người dùng." });
    }
};

exports.updateUser = async (req, res) => {
    const { id } = req.params;
    const { username, email, role } = req.body;

    if (!username || !email || !role) {
        return res.status(400).json({ error: "Vui lòng nhập đầy đủ thông tin." });
    }

    try {
        await db.query(
            'UPDATE users SET username = ?, email = ?, role = ? WHERE id = ?',
            [username, email, role, id]
        );
        res.json({ success: true, message: "Cập nhật tài khoản người dùng thành công." });
    } catch (err) {
        console.error("Lỗi cập nhật người dùng:", err);
        res.status(500).json({ error: "Lỗi máy chủ, tên đăng nhập hoặc email có thể đã bị trùng." });
    }
};

exports.deleteUser = async (req, res) => {
    const targetId = Number(req.params.id);
    const { password, googleCredential } = req.body || {};
    if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === req.user.id) {
        return res.status(400).json({ error: 'Chọn tài khoản khác để xóa.' });
    }

    try {
        const identity = req.user.googleId ? await readGoogleIdentity(googleCredential) : null;
        const status = await withTransaction(db, async (connection) => {
            const [[actor]] = await connection.execute(
                'SELECT password, google_id, role FROM users WHERE id = ? FOR UPDATE', [req.user.id]
            );
            if (actor?.role !== 'admin') return 403;
            const result = await verifyDeletionProof(connection, actor, req.user, targetId, { password, identity });
            if (result !== 200) return result;
            const [[target]] = await connection.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [targetId]);
            if (!target) return 404;
            await deleteUserData(connection, targetId);
            return 200;
        });
        if (status === 401) return res.status(status).json({ error: 'SessionRevoked' });
        if (status === 403) return res.status(status).json({ error: deletionError });
        if (status === 404) return res.status(status).json({ error: 'Không tìm thấy tài khoản.' });
        return res.json({ success: true, message: 'Đã xóa tài khoản và dữ liệu liên quan.' });
    } catch (error) {
        console.error('Không thể xóa người dùng:', error.code || error.name);
        return res.status(500).json({ error: 'Lỗi máy chủ khi xóa người dùng.' });
    }
};

// ==========================================
// 3. QUẢN LÝ BỘ THẺ (CRUD FLASHCARDS)
// ==========================================
exports.getFlashcardSets = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT s.id, s.title, s.created_at, u.username AS owner_name 
            FROM flashcard_sets s
            JOIN users u ON s.user_id = u.id
            ORDER BY s.created_at DESC
        `);
        res.json({ success: true, sets: rows });
    } catch (err) {
        console.error("Lỗi lấy danh sách bộ thẻ:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách bộ thẻ." });
    }
};

exports.deleteFlashcardSet = async (req, res) => {
    const { id } = req.params;
    try {
        // Xóa các thẻ con trước
        await db.query('DELETE FROM flashcards WHERE set_id = ?', [id]);
        // Xóa bộ thẻ
        await db.query('DELETE FROM flashcard_sets WHERE id = ?', [id]);

        res.json({ success: true, message: "Đã xóa bộ thẻ ghi nhớ thành công." });
    } catch (err) {
        console.error("Lỗi xóa bộ thẻ:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi xóa bộ thẻ." });
    }
};

// ==========================================
// 4. PHÊ DUYỆT GÓP Ý NGHĨA (SUGGESTIONS APPROVED/REJECTED)
// ==========================================
exports.getSuggestions = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT s.id, s.suggested_meaning, s.status, s.created_at, 
                   u.username AS contributor_name, v.word, v.reading, v.id AS vocab_id
            FROM vocab_suggestions s
            JOIN users u ON s.user_id = u.id
            JOIN vocabularies v ON s.vocab_id = v.id
            WHERE s.status = 'Pending'
            ORDER BY s.created_at DESC
        `);
        res.json({ success: true, suggestions: rows });
    } catch (err) {
        console.error("Lỗi lấy danh sách đề xuất góp ý:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy đề xuất góp ý." });
    }
};

exports.approveSuggestion = async (req, res) => {
    const { id } = req.params;
    try {
        // 1. Lấy thông tin đề xuất
        const [sugRows] = await db.query('SELECT * FROM vocab_suggestions WHERE id = ?', [id]);
        if (sugRows.length === 0) {
            return res.status(404).json({ error: "Đóng góp không tồn tại." });
        }

        const sug = sugRows[0];
        if (sug.status !== 'Pending') {
            return res.status(400).json({ error: "Góp ý này đã được xử lý từ trước." });
        }

        // 2. Lấy nghĩa hiện tại của từ vựng tương ứng
        const [vocabRows] = await db.query('SELECT id, meaning_vi FROM vocabularies WHERE id = ?', [sug.vocab_id]);
        if (vocabRows.length === 0) {
            return res.status(404).json({ error: "Không tìm thấy từ vựng tương ứng trong hệ thống." });
        }

        const vocab = vocabRows[0];
        let newMeaningVi = sug.suggested_meaning;

        if (vocab.meaning_vi && vocab.meaning_vi.trim() !== '') {
            // Nếu đã có nghĩa từ trước, gộp nghĩa mới bằng dấu phẩy
            newMeaningVi = `${vocab.meaning_vi.trim()}, ${sug.suggested_meaning.trim()}`;
        }

        // 3. Cập nhật nghĩa tiếng Việt mới vào bảng vocabularies
        await db.query('UPDATE vocabularies SET meaning_vi = ? WHERE id = ?', [newMeaningVi, sug.vocab_id]);

        // 4. Đổi trạng thái góp ý thành Approved
        await db.query('UPDATE vocab_suggestions SET status = \'Approved\' WHERE id = ?', [id]);

        res.json({ success: true, message: "Đã duyệt góp ý ngữ nghĩa thành công và cập nhật vào từ điển." });
    } catch (err) {
        console.error("Lỗi duyệt đóng góp nghĩa:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi duyệt đóng góp." });
    }
};

exports.rejectSuggestion = async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query('SELECT status FROM vocab_suggestions WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: "Đóng góp không tồn tại." });
        }

        if (rows[0].status !== 'Pending') {
            return res.status(400).json({ error: "Góp ý này đã được xử lý từ trước." });
        }

        // Đổi trạng thái thành Rejected
        await db.query('UPDATE vocab_suggestions SET status = \'Rejected\' WHERE id = ?', [id]);

        res.json({ success: true, message: "Đã từ chối góp ý ngữ nghĩa này." });
    } catch (err) {
        console.error("Lỗi từ chối đóng góp:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi từ chối đóng góp." });
    }
};

// ==========================================
// 5. QUẢN LÝ TỰ VỰNG (CRUD VOCABULARIES - SERVER PAGINATION & SEARCH)
// ==========================================
exports.getVocabularies = async (req, res) => {
    let page = parseInt(req.query.page) || 1;
    const limit = 20; // Giới hạn nghiêm ngặt 20 dòng trên trang theo đặc tả
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if (page < 1) page = 1;
    const offset = (page - 1) * limit;

    try {
        let countQuery = 'SELECT COUNT(*) AS count FROM vocabularies';
        let dataQuery = 'SELECT id, word, reading, meaning_en, meaning_vi, roles FROM vocabularies';
        let whereParams = [];
        let rankParams = [];

        if (search) {
            const filter = rankedVocabularyFilter(search, ['word', 'reading', 'meaning_vi']);
            countQuery += ` WHERE ${filter.where}`;
            dataQuery += ` WHERE ${filter.where} ORDER BY ${filter.rank}, CHAR_LENGTH(word), id`;
            whereParams = filter.whereParams;
            rankParams = filter.rankParams;
        } else {
            dataQuery += ' ORDER BY word, id';
        }

        dataQuery += ' LIMIT ? OFFSET ?';
        const [[countRows], [vocabRows]] = await Promise.all([
            db.query(countQuery, whereParams),
            db.query(dataQuery, [...whereParams, ...rankParams, limit, offset])
        ]);
        const totalItems = countRows[0].count;
        const totalPages = Math.ceil(totalItems / limit) || 1;

        res.json({
            success: true,
            vocabularies: vocabRows,
            pagination: {
                totalItems,
                totalPages,
                currentPage: page,
                limit
            }
        });
    } catch (err) {
        console.error("Lỗi lấy danh sách từ vựng:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách từ vựng." });
    }
};

exports.createVocabulary = async (req, res) => {
    const { id, word, reading, meaning_en, meaning_vi, roles } = req.body;

    // Kiểm tra lại chắc chắn dòng này đã được sửa
    if (!word || !reading) {
        return res.status(400).json({ error: "Vui lòng nhập đầy đủ các trường bắt buộc..." });
    }

    const crypto = require('crypto');
    const finalId = id && id.trim() !== ''
        ? id.trim().toLowerCase()
        : crypto.createHash('md5').update(`${word.trim().toLowerCase()}_${reading.trim().toLowerCase()}`).digest('hex');

    try {
        const [existing] = await db.query('SELECT id FROM vocabularies WHERE id = ?', [finalId]);
        if (existing.length > 0) {
            return res.status(400).json({ error: "ID từ vựng đã tồn tại trên hệ thống!" });
        }

        // Cập nhật mảng giá trị: Thêm kiểm tra an toàn cho meaning_vi
        await db.query(
            'INSERT INTO vocabularies (id, word, reading, meaning_en, meaning_vi, roles) VALUES (?, ?, ?, ?, ?, ?)',
            [
                finalId,
                word.trim(),
                reading.trim(),
                meaning_en ? meaning_en.trim() : null,
                meaning_vi ? meaning_vi.trim() : null, // Nếu trống thì lưu null
                roles ? roles.trim() : ''
            ]
        );

        res.json({ success: true, message: "Thêm từ vựng mới thành công!", vocabId: finalId });
    } catch (err) {
        console.error("Lỗi thêm từ vựng:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi thêm từ vựng mới." });
    }
};

exports.updateVocabulary = async (req, res) => {
    const { id } = req.params;
    const { word, reading, meaning_en, meaning_vi, roles } = req.body;

    // 🛠️ ĐÃ SỬA: Chỉ bắt buộc word và reading
    if (!word || !reading) {
        return res.status(400).json({ error: "Vui lòng nhập đầy đủ các trường bắt buộc: Từ vựng, Cách đọc." });
    }

    try {
        const [existing] = await db.query('SELECT id FROM vocabularies WHERE id = ?', [id]);
        if (existing.length === 0) {
            return res.status(404).json({ error: "Từ vựng không tồn tại hoặc đã bị xóa." });
        }

        // 🛠️ ĐÃ SỬA: Xử lý an toàn cho meaning_vi giống như meaning_en
        await db.query(
            'UPDATE vocabularies SET word = ?, reading = ?, meaning_en = ?, meaning_vi = ?, roles = ? WHERE id = ?',
            [
                word.trim(),
                reading.trim(),
                meaning_en ? meaning_en.trim() : null,
                meaning_vi ? meaning_vi.trim() : null, // Lưu null nếu bỏ trống
                roles ? roles.trim() : '',
                id
            ]
        );

        res.json({ success: true, message: "Cập nhật từ vựng thành công!" });
    } catch (err) {
        console.error("Lỗi cập nhật từ vựng:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi cập nhật từ vựng." });
    }
};

exports.deleteVocabulary = async (req, res) => {
    const { id } = req.params;

    try {
        const [existing] = await db.query('SELECT id FROM vocabularies WHERE id = ?', [id]);
        if (existing.length === 0) {
            return res.status(404).json({ error: "Từ vựng không tồn tại hoặc đã bị xóa trước đó." });
        }

        await db.query('DELETE FROM vocabularies WHERE id = ?', [id]);
        res.json({ success: true, message: "Đã xóa từ vựng vĩnh viễn khỏi cơ sở dữ liệu." });
    } catch (err) {
        console.error("Lỗi xóa từ vựng:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi xóa từ vựng." });
    }
};

// ==========================================
// CẬP NHẬT CẤU HÌNH HỆ THỐNG (SETTINGS)
// ==========================================
exports.updateSettings = async (req, res) => {
    const { github_url, facebook_url, website_url, contact_gmail } = req.body;
    try {
        const settings = { github_url, facebook_url, website_url, contact_gmail };
        for (const [key, value] of Object.entries(settings)) {
            if (value !== undefined) {
                await db.query(
                    'INSERT INTO system_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
                    [key, value.trim()]
                );
            }
        }
        res.json({ success: true, message: "Cập nhật cấu hình hệ thống thành công." });
    } catch (err) {
        console.error("Lỗi cập nhật cấu hình hệ thống:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi cập nhật cấu hình." });
    }
};

// ==========================================
// 7. QUẢN LÝ TỪ VỰNG AI CHỜ DUYỆT (PENDING VOCABULARIES)
// ==========================================
exports.getAiPending = async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT id, word, reading, meaning_vi, meaning_en, roles, status, created_at FROM pending_vocabularies WHERE status = 'Pending' ORDER BY created_at DESC"
        );
        res.json({ success: true, pendingVocabularies: rows });
    } catch (err) {
        console.error("Lỗi lấy danh sách từ vựng AI chờ duyệt:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi lấy danh sách từ vựng AI chờ duyệt." });
    }
};

exports.approveAiPending = async (req, res) => {
    const { id } = req.params;
    const { word, reading, meaning_vi, meaning_en, roles } = req.body;

    if (!word || !reading) {
        return res.status(400).json({ error: "Vui lòng nhập đầy đủ các trường bắt buộc: Từ vựng, Cách đọc." });
    }

    try {
        // 1. Kiểm tra xem từ vựng AI này có tồn tại trong pending_vocabularies không
        const [pendingRows] = await db.query('SELECT status FROM pending_vocabularies WHERE id = ?', [id]);
        if (pendingRows.length === 0) {
            return res.status(404).json({ error: "Yêu cầu dịch thuật AI không tồn tại." });
        }

        if (pendingRows[0].status !== 'Pending') {
            return res.status(400).json({ error: "Yêu cầu này đã được xử lý từ trước." });
        }

        // 2. Tạo ID băm MD5 cho từ điển chính vocabularies
        const crypto = require('crypto');
        const finalId = crypto.createHash('md5').update(`${word.trim().toLowerCase()}_${reading.trim().toLowerCase()}`).digest('hex');

        // 3. Đẩy vào từ điển chính (vocabularies)
        await db.query(
            'INSERT INTO vocabularies (id, word, reading, meaning_en, meaning_vi, roles) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE word=VALUES(word), reading=VALUES(reading), meaning_en=VALUES(meaning_en), meaning_vi=VALUES(meaning_vi), roles=VALUES(roles)',
            [
                finalId,
                word.trim(),
                reading.trim(),
                meaning_en ? meaning_en.trim() : null,
                meaning_vi ? meaning_vi.trim() : null,
                roles ? roles.trim() : ''
            ]
        );

        // 4. Cập nhật trạng thái thành Approved trong pending_vocabularies
        await db.query(
            'UPDATE pending_vocabularies SET word = ?, reading = ?, meaning_vi = ?, meaning_en = ?, roles = ?, status = \'Approved\' WHERE id = ?',
            [
                word.trim(),
                reading.trim(),
                meaning_vi ? meaning_vi.trim() : null,
                meaning_en ? meaning_en.trim() : null,
                roles ? roles.trim() : '',
                id
            ]
        );

        res.json({ success: true, message: "Đã phê duyệt và thêm từ vựng vào từ điển chính thức thành công!" });
    } catch (err) {
        console.error("Lỗi phê duyệt từ vựng AI:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi phê duyệt từ vựng AI." });
    }
};

exports.rejectAiPending = async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query('SELECT status FROM pending_vocabularies WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: "Yêu cầu dịch thuật AI không tồn tại." });
        }

        if (rows[0].status !== 'Pending') {
            return res.status(400).json({ error: "Yêu cầu này đã được xử lý từ trước." });
        }

        // Đổi trạng thái thành Rejected
        await db.query('UPDATE pending_vocabularies SET status = \'Rejected\' WHERE id = ?', [id]);

        res.json({ success: true, message: "Đã từ chối từ vựng AI dịch." });
    } catch (err) {
        console.error("Lỗi từ chối từ vựng AI:", err);
        res.status(500).json({ error: "Lỗi máy chủ khi từ chối từ vựng AI." });
    }
};

