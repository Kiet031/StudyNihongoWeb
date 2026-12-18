const {
    buildSearchTranslationSystemPrompt,
    generateDictionaryEntry,
    generateSearchContent,
    normalizePartOfSpeech
} = require('../services/geminiSearchService');
const { getHanViet, getHanVietForJapaneseText, NO_HAN_VIET, UNKNOWN_HAN_VIET } = require('../services/hanViet');
const { searchVocabulary, suggestVocabulary } = require('../services/vocabularySearch');
const { getDictionaryRecommendations } = require('../services/dictionaryRecommendations');
const { hit, clientIp, MINUTE } = require('../services/rateLimit');

const getDatabase = () => require('../config/db');
const MAX_KEYWORD = 255;
// Khách chưa đăng nhập được dịch bằng AI GUEST_AI_TRANSLATIONS lần mỗi ngày (theo IP), sau đó phải đăng nhập.
const GUEST_AI_TRANSLATIONS = 10;
const DAY = 24 * 60 * MINUTE;

// Gemini tốn phí: đếm theo user (hoặc IP khi chưa đăng nhập) trước mỗi lần gọi. Lỗi DB thì cho qua.
async function geminiAllowed(database, req, name, limit) {
    try {
        const who = req.user?.id ? `u${req.user.id}` : clientIp(req);
        return (await hit(database, `${name}:${who}`, limit, MINUTE)).allowed;
    } catch {
        return true;
    }
}

// Lượt dịch AI miễn phí của khách. Lỗi DB thì chặn (không cho qua) để không mất kiểm soát chi phí Gemini.
async function guestTranslationQuota(database, req) {
    try {
        return await hit(database, `gemini-guest:${clientIp(req)}`, GUEST_AI_TRANSLATIONS, DAY);
    } catch {
        return { allowed: false, remaining: 0 };
    }
}
const isBlank = (value) => typeof value !== 'string' || value.trim() === '';
const detailColumns = `id, word AS kanji, reading, meaning_vi, han_tu, jlpt_level,
    examples_ja, examples_vi, synonyms, antonyms, roles AS type`;
const suggestionColumns = `id, word AS kanji, reading, meaning_vi, roles AS type, jlpt_level`;

exports.getRecommendations = async (req, res) => {
    try {
        res.json(await getDictionaryRecommendations({ userId: req.user.id }));
    } catch (error) {
        console.error('Không tải được gợi ý ôn từ:', error.code || error.name);
        res.status(503).json({ error: 'Chưa thể tải gợi ý cá nhân lúc này.' });
    }
};

// =========================================================
// 2. API GỢI Ý TỪ KHÓA (SUGGEST) - TRUY VẤN TRỰC TIẾP SQL
// =========================================================
exports.suggestWords = async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 255) return res.json([]);

    try {
        const mode = req.query.mode;
        const { rows, hasRelated } = await suggestVocabulary(getDatabase(), q, {
            columns: suggestionColumns, limit: 8, mode
        });
        if (hasRelated) res.set('X-Dictionary-Has-Related', '1');
        res.json(rows.map(({ meaning_vi, ...row }) => ({
            ...row,
            meaning: isBlank(meaning_vi) ? 'Chưa có nghĩa tiếng Việt - chọn từ để Gemini tra cứu' : meaning_vi,
            han_tu: getHanViet(row.kanji)
        })));
    } catch (error) {
        console.error("❌ Lỗi gợi ý từ vựng:", error);
        res.status(500).json({ error: "Lỗi hệ thống khi gợi ý từ vựng." });
    }
};

// =========================================================
// 3. API TRA CỨU TỪ VỰNG - GEMINI DIRECT MEANING INTEGRATION
// =========================================================
async function searchWord(req, res, { database = getDatabase(), generateEntry = generateDictionaryEntry, translate = generateSearchContent } = {}) {
    const keyword = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const vocabId = typeof req.query.vocabId === 'string' ? req.query.vocabId.trim() : '';
    if (!keyword) return res.status(400).json({ message: "Vui lòng nhập từ khóa." });
    if (keyword.length > MAX_KEYWORD) {
        return res.status(400).json({ message: `Từ khóa tối đa ${MAX_KEYWORD} ký tự. Hãy dùng trang Dịch cho đoạn văn dài.` });
    }

    try {
        let rows = [];
        if (vocabId && vocabId.length <= 50) {
            [rows] = await database.query(
                `SELECT ${detailColumns} FROM vocabularies
                 WHERE id = ? AND CAST(word AS BINARY) = CAST(? AS BINARY)`,
                [vocabId, keyword]
            );
        }
        if (rows.length === 0) {
            ({ rows } = await searchVocabulary(database, keyword, {
                columns: detailColumns, includeMeanings: true, allowNumericId: true
            }));
        }

        if (rows.length > 0) {
            const foundWord = rows[0];
            const hanViet = getHanViet(foundWord.kanji);
            let meaning = foundWord.meaning_vi;
            let meaningSource = 'database';

            if (isBlank(meaning)) {
                let geminiResult = null;
                if (await geminiAllowed(database, req, 'gemini-entry', 30)) {
                    try {
                        geminiResult = await generateEntry({
                            japaneseWord: foundWord.kanji,
                            reading: foundWord.reading
                        });
                    } catch (geminiError) {
                        console.error(
                            `[GEMINI SEARCH] Không thể lấy dữ liệu từ điển cho từ ${foundWord.kanji}:`,
                            geminiError?.message || geminiError
                        );
                    }
                }

                if (geminiResult?.entry) {
                    const dictionaryEntry = geminiResult.entry;
                    const synonyms = isBlank(foundWord.synonyms)
                        ? dictionaryEntry.synonyms
                        : foundWord.synonyms;
                    const antonyms = isBlank(foundWord.antonyms)
                        ? dictionaryEntry.antonyms
                        : foundWord.antonyms;

                    try {
                        await database.query(
                            `UPDATE vocabularies
                             SET han_tu = CASE WHEN han_tu IS NULL OR TRIM(han_tu) = '' THEN ? ELSE han_tu END,
                                 meaning_vi = ?, roles = ?, jlpt_level = ?, examples_ja = ?, examples_vi = ?, synonyms = ?, antonyms = ?
                             WHERE id = ? AND (meaning_vi IS NULL OR TRIM(meaning_vi) = '')`,
                            [
                                [NO_HAN_VIET, UNKNOWN_HAN_VIET].includes(hanViet) ? null : hanViet,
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

            foundWord.han_tu = hanViet;
            foundWord.type = normalizePartOfSpeech(foundWord.type);
            foundWord.meaning = meaning || 'Chưa có nghĩa tiếng Việt.';
            foundWord.meaningSource = meaningSource;
            delete foundWord.meaning_vi;
            delete foundWord.meaning_en;

            let historyResult = { search_count: 1 };
            if (req.user) {
                try {
                    const userId = req.user.id;

                    const sql = `
                        INSERT INTO search_history (user_id, search_key, search_count, last_searched)
                        VALUES (?, ?, 1, NOW())
                        ON DUPLICATE KEY UPDATE 
                        search_count = search_count + 1, 
                        last_searched = NOW();
                    `;
                    await database.query(sql, [userId, foundWord.kanji]);

                    const [historyRows] = await database.query(
                        'SELECT * FROM search_history WHERE user_id = ? AND search_key = ?',
                        [userId, foundWord.kanji]
                    );
                    if (historyRows.length > 0) historyResult = historyRows[0];
                } catch (err) {
                    console.error('Không thể cập nhật lịch sử tra cứu:', err.code || err.name);
                }
            }

            res.json({ vocab: foundWord, history: historyResult });

        } else {
            // Nhánh 2: Dữ liệu KHÔNG tồn tại trong DB -> Gọi Gemini để dịch thuật tự động.
            // Khách có GUEST_AI_TRANSLATIONS lượt mỗi ngày; người đã đăng nhập bị giới hạn theo phút.
            let guestRemaining;
            if (!req.user) {
                const quota = await guestTranslationQuota(database, req);
                if (!quota.allowed) {
                    return res.status(403).json({
                        message: `Bạn đã dùng hết ${GUEST_AI_TRANSLATIONS} lượt dịch AI miễn phí hôm nay. Đăng nhập để tiếp tục dịch bằng AI.`
                    });
                }
                guestRemaining = quota.remaining;
            } else if (!await geminiAllowed(database, req, 'gemini-search', 30)) {
                return res.status(429).json({ message: "Bạn tra cứu bằng AI quá nhanh. Hãy thử lại sau ít giây." });
            }
            try {
                const cleanText = keyword;
                const hanViet = getHanVietForJapaneseText(cleanText);
                const hasJapanese = /[\p{Unified_Ideograph}\p{Script=Hiragana}\p{Script=Katakana}〇]/u.test(cleanText.normalize('NFKC'));
                const sourceLang = hasJapanese ? 'Tiếng Nhật' : 'Tiếng Việt';
                const targetLang = hasJapanese ? 'Tiếng Việt' : 'Tiếng Nhật';

                const { text: translatedText, index: keyIndex } = await translate({
                    systemPrompt: buildSearchTranslationSystemPrompt(sourceLang, targetLang),
                    userPrompt: cleanText
                });
                
                res.json({
                    isTranslation: true,
                    originalText: cleanText,
                    translatedText: translatedText,
                    sourceLang: sourceLang,
                    targetLang: targetLang,
                    keyIndex: keyIndex,
                    ...(guestRemaining !== undefined ? { guestAiRemaining: guestRemaining } : {}),
                    ...(hanViet !== undefined ? { han_tu: hanViet } : {})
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
}

exports.searchWord = (req, res) => searchWord(req, res);
exports.searchWordWithDependencies = searchWord;

// =========================================================
// 4. API BÌNH LUẬN VÀ ĐỀ XUẤT GÓP Ý NGHĨA
// =========================================================
exports.getComments = async (req, res) => {
    const { vocabId } = req.params;
    try {
        const [rows] = await getDatabase().query(`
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
        await getDatabase().query(`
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
        await getDatabase().query(`
            INSERT INTO vocab_suggestions (vocab_id, user_id, suggested_meaning, status) 
            VALUES (?, ?, ?, 'Pending')
        `, [vocabId, userId, suggested_meaning]);

        res.json({ success: true, message: "Gửi đóng góp nghĩa thành công! Đang chờ duyệt." });
    } catch (error) {
        console.error("❌ Lỗi gửi góp ý ngữ nghĩa:", error);
        res.status(500).json({ error: "Lỗi hệ thống khi gửi góp ý nghĩa." });
    }
};
