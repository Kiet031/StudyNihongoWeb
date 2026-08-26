const db = require('../config/db');
const jwt = require('jsonwebtoken');
const {
    buildSearchTranslationSystemPrompt,
    generateDictionaryEntry,
    generateSearchContent,
    isDescriptivePartOfSpeech,
    needsHanTuEnrichment,
    normalizePartOfSpeech
} = require('../services/geminiSearchService');

const isBlank = (value) => typeof value !== 'string' || value.trim() === '';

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
                    CASE
                        WHEN meaning_vi IS NULL OR TRIM(meaning_vi) = ''
                            THEN 'Chưa có nghĩa tiếng Việt - chọn từ để Gemini tra cứu'
                        ELSE meaning_vi
                    END AS meaning,
                    roles AS type, 
                    han_tu,
                    jlpt_level
             FROM vocabularies 
             WHERE word LIKE ? OR han_tu LIKE ? OR reading LIKE ? OR meaning_vi LIKE ? OR meaning_en LIKE ?
             LIMIT 8`,
            [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`]
        );
        res.json(rows);
    } catch (error) {
        console.error("❌ Lỗi gợi ý từ vựng:", error);
        res.status(500).json({ error: "Lỗi hệ thống khi gợi ý từ vựng." });
    }
};

// =========================================================
// 3. API TRA CỨU TỪ VỰNG - GEMINI DIRECT MEANING INTEGRATION
// =========================================================
exports.searchWord = async (req, res) => {
    const keyword = req.query.q;
    if (!keyword) return res.status(400).json({ message: "Vui lòng nhập từ khóa." });

    try {
        const lowerKeyword = keyword.trim().toLowerCase();

        // 1. Thử tìm chính xác trước
        let [rows] = await db.query(
            `SELECT id, word AS kanji, reading, meaning_en, meaning_vi,
                    han_tu, jlpt_level, examples_ja, examples_vi, synonyms, antonyms,
                    roles AS type
             FROM vocabularies 
             WHERE word = ? OR han_tu = ? OR reading = ? OR id = ?
             LIMIT 1`,
            [lowerKeyword, lowerKeyword, lowerKeyword, lowerKeyword]
        );

        // 2. Fallback tìm kiếm tương đối nếu không khớp hoàn toàn
        if (rows.length === 0) {
            [rows] = await db.query(
                `SELECT id, word AS kanji, reading, meaning_en, meaning_vi,
                        han_tu, jlpt_level, examples_ja, examples_vi, synonyms, antonyms,
                        roles AS type
                 FROM vocabularies 
                 WHERE word LIKE ? OR han_tu LIKE ? OR reading LIKE ?
                 LIMIT 1`,
                [`%${lowerKeyword}%`, `%${lowerKeyword}%`, `%${lowerKeyword}%`]
            );
        }

        if (rows.length > 0) {
            const foundWord = rows[0];
            let meaning = foundWord.meaning_vi;
            let meaningSource = 'database';

            // Tra trực tiếp từ tiếng Nhật nếu nghĩa hoặc bất kỳ metadata mới nào còn thiếu.
            const needsDictionaryEnrichment = [
                foundWord.meaning_vi,
                foundWord.jlpt_level,
                foundWord.examples_ja,
                foundWord.examples_vi,
                foundWord.synonyms,
                foundWord.antonyms
            ].some(isBlank)
                || needsHanTuEnrichment(foundWord.han_tu)
                || !isDescriptivePartOfSpeech(foundWord.type);

            if (needsDictionaryEnrichment) {
                let geminiResult = null;

                try {
                    geminiResult = await generateDictionaryEntry({
                        japaneseWord: foundWord.kanji,
                        reading: foundWord.reading
                    });
                } catch (geminiError) {
                    console.error(
                        `[GEMINI SEARCH] Không thể lấy dữ liệu từ điển cho từ ${foundWord.kanji}:`,
                        geminiError?.message || geminiError
                    );
                }

                if (geminiResult?.entry) {
                    const dictionaryEntry = geminiResult.entry;
                    const hanTu = dictionaryEntry.han_tu || foundWord.han_tu || 'Không có Hán tự';
                    const synonyms = isBlank(foundWord.synonyms)
                        ? dictionaryEntry.synonyms
                        : foundWord.synonyms;
                    const antonyms = isBlank(foundWord.antonyms)
                        ? dictionaryEntry.antonyms
                        : foundWord.antonyms;

                    try {
                        await db.query(
                            `UPDATE vocabularies
                             SET han_tu = ?, meaning_vi = ?, roles = ?, jlpt_level = ?, examples_ja = ?, examples_vi = ?, synonyms = ?, antonyms = ?
                             WHERE id = ?`,
                            [
                                hanTu,
                                dictionaryEntry.meaning_vi,
                                dictionaryEntry.roles,
                                dictionaryEntry.jlpt_level,
                                dictionaryEntry.examples_ja,
                                dictionaryEntry.examples_vi,
                                synonyms,
                                antonyms,
                                foundWord.id
                            ]
                        );

                        meaning = dictionaryEntry.meaning_vi;
                        meaningSource = `gemini-search-key-${geminiResult.index}`;
                    } catch (dbError) {
                        console.error(
                            `[GEMINI SEARCH] Đã lấy được dữ liệu nhưng không thể lưu cho từ ${foundWord.kanji}:`,
                            dbError?.message || dbError
                        );

                        // Vẫn trả kết quả hiện tại; lần tra cứu sau sẽ thử lưu lại.
                        meaning = dictionaryEntry.meaning_vi;
                        meaningSource = 'gemini-save-failed';
                    }

                    foundWord.han_tu = hanTu;
                    foundWord.meaning_vi = dictionaryEntry.meaning_vi;
                    foundWord.type = dictionaryEntry.roles;
                    foundWord.jlpt_level = dictionaryEntry.jlpt_level;
                    foundWord.examples_ja = dictionaryEntry.examples_ja;
                    foundWord.examples_vi = dictionaryEntry.examples_vi;
                    foundWord.synonyms = synonyms;
                    foundWord.antonyms = antonyms;
                } else {
                    // Không hiển thị meaning_en dưới nhãn nghĩa tiếng Việt khi Gemini lỗi.
                    if (isBlank(meaning)) {
                        meaning = 'Chưa lấy được dữ liệu tiếng Việt từ Gemini. Vui lòng thử lại.';
                        meaningSource = 'gemini-failed';
                    }
                }
            }

            foundWord.han_tu = needsHanTuEnrichment(foundWord.han_tu)
                ? 'Chưa xác định'
                : foundWord.han_tu;
            foundWord.type = normalizePartOfSpeech(foundWord.type);
            foundWord.meaning = meaning || 'Chưa có nghĩa tiếng Việt.';
            foundWord.meaningSource = meaningSource;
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
            // Nhánh 2: Dữ liệu KHÔNG tồn tại trong DB -> Gọi Gemini để dịch thuật tự động
            try {
                const cleanText = keyword.trim();
                const hasJapanese = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/g.test(cleanText);
                const sourceLang = hasJapanese ? 'Tiếng Nhật' : 'Tiếng Việt';
                const targetLang = hasJapanese ? 'Tiếng Việt' : 'Tiếng Nhật';

                const { text: translatedText, index: keyIndex } = await generateSearchContent({
                    systemPrompt: buildSearchTranslationSystemPrompt(sourceLang, targetLang),
                    userPrompt: cleanText
                });
                
                res.json({
                    isTranslation: true,
                    originalText: cleanText,
                    translatedText: translatedText,
                    sourceLang: sourceLang,
                    targetLang: targetLang,
                    keyIndex: keyIndex
                });
            } catch (geminiError) {
                console.error("❌ Lỗi khi gọi Gemini dịch tự động trong searchWord:", geminiError);
                res.status(500).json({ error: "Lỗi hệ thống khi thực hiện dịch thuật AI. Vui lòng thử lại!" });
            }
        }
    } catch (error) {
        console.error("❌ Lỗi tra cứu từ vựng:", error);
        res.status(500).json({ error: "Lỗi hệ thống khi tra cứu từ vựng." });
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
        res.status(500).json({ error: "Lỗi hệ thống khi lấy bình luận." });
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
        res.status(500).json({ error: "Lỗi hệ thống khi đăng bình luận." });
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
        res.status(500).json({ error: "Lỗi hệ thống khi gửi góp ý nghĩa." });
    }
};
