const { GoogleGenerativeAI } = require("@google/generative-ai");
const db = require('../config/db');

// Khởi tạo Gemini với khóa bí mật mặc định trong .env
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// ==========================================
// 1. CẤU HÌNH XOAY VÒNG API KEY (ROUND-ROBIN)
// ==========================================
let requestCounter = 0;
const TOTAL_TRANSLATE_KEYS = 5; // Cấu hình tập trung số lượng key xoay vòng

function getTranslateGenAI() {
    const keyIndex = (requestCounter % TOTAL_TRANSLATE_KEYS) + 1;
    requestCounter++;
    
    const envKeyName = `GEMINIAPIKEY_TRANSLATE_${keyIndex}`;
    let apiKey = process.env[envKeyName];
    
    console.log(`[API KEY ROTATION] Request Counter: ${requestCounter}, Using Key Index: ${keyIndex} (${envKeyName})`);
    
    if (!apiKey) {
        apiKey = process.env.GEMINI_API_KEY;
        console.log(`[API KEY ROTATION] Warning: ${envKeyName} is not set. Falling back to default GEMINI_API_KEY.`);
    }
    
    return {
        genAI: new GoogleGenerativeAI(apiKey),
        index: keyIndex,
        keyUsed: envKeyName
    };
}

// Hàm phân biệt Từ vựng đơn (Single Word) và Câu/Đoạn văn
function isSingleWord(text, direction) {
    const clean = text.trim();
    if (!clean) return false;
    
    // Nếu có các dấu ngắt câu hoặc ký tự đặc biệt
    const punctuation = /[.!?;:。！？；：,，、]/g;
    if (punctuation.test(clean)) {
        return false;
    }

    if (direction && (direction.startsWith('vi-') || direction.startsWith('en-'))) {
        // Từ vựng đơn tiếng Việt hoặc tiếng Anh thường không quá 3 từ (tối đa 2 khoảng trắng)
        const wordCount = clean.split(/\s+/).length;
        return wordCount <= 3 && clean.length <= 25;
    } else {
        // Từ tiếng Nhật: Không chứa khoảng trắng, thường không dài quá 10 ký tự
        if (/\s+/g.test(clean) || clean.includes('　')) {
            return false;
        }
        return clean.length <= 10;
    }
}

// ==========================================
// 2. CHỨC NĂNG DỊCH THUẬT AI (TRANSLATE)
// ==========================================
exports.translateText = async (req, res) => {
    try {
        const { text, direction } = req.body;
        if (!text) {
            return res.status(400).json({ error: "Vui lòng nhập văn bản cần dịch." });
        }
        if (!direction) {
            return res.status(400).json({ error: "Vui lòng chọn hướng dịch." });
        }

        const cleanText = text.trim();
        const isSingle = isSingleWord(cleanText, direction);

        if (isSingle) {
            // Bước 1: Tìm kiếm nhanh trong database
            let foundWord = null;
            if (direction === 'ja-vi' || direction === 'ja-en') {
                const [rows] = await db.query(
                    'SELECT word, reading, meaning_vi, meaning_en, roles FROM vocabularies WHERE word = ? OR reading = ? LIMIT 1',
                    [cleanText, cleanText]
                );
                if (rows.length > 0) foundWord = rows[0];
            } else if (direction === 'vi-ja') {
                const [rows] = await db.query(
                    'SELECT word, reading, meaning_vi, meaning_en, roles FROM vocabularies WHERE meaning_vi = ? OR meaning_vi LIKE ? LIMIT 1',
                    [cleanText, `%${cleanText}%`]
                );
                if (rows.length > 0) foundWord = rows[0];
            } else if (direction === 'en-ja') {
                const [rows] = await db.query(
                    'SELECT word, reading, meaning_vi, meaning_en, roles FROM vocabularies WHERE meaning_en = ? OR meaning_en LIKE ? LIMIT 1',
                    [cleanText, `%${cleanText}%`]
                );
                if (rows.length > 0) foundWord = rows[0];
            }

            // Bước 2: Nếu tìm thấy -> Trả về trực tiếp nghĩa từ DB (không gọi Gemini)
            if (foundWord) {
                let translatedText = '';
                if (direction === 'ja-vi') {
                    translatedText = foundWord.meaning_vi || foundWord.meaning_en || '';
                } else if (direction === 'ja-en') {
                    translatedText = foundWord.meaning_en || '';
                } else {
                    // vi-ja hoặc en-ja -> trả về từ tiếng Nhật kèm cách đọc
                    translatedText = foundWord.reading ? `${foundWord.word} (${foundWord.reading})` : foundWord.word;
                }

                if (translatedText) {
                    return res.json({
                        success: true,
                        translatedText: translatedText,
                        fromDb: true,
                        vocabDetail: foundWord
                    });
                }
            }
        }

        // Bước 3: Nếu là câu văn dài hoặc không tìm thấy trong DB -> gọi API Gemini
        let sourceLang = '';
        let targetLang = '';
        if (direction === 'en-ja') {
            sourceLang = 'Tiếng Anh';
            targetLang = 'Tiếng Nhật';
        } else if (direction === 'ja-en') {
            sourceLang = 'Tiếng Nhật';
            targetLang = 'Tiếng Anh';
        } else if (direction === 'vi-ja') {
            sourceLang = 'Tiếng Việt';
            targetLang = 'Tiếng Nhật';
        } else if (direction === 'ja-vi') {
            sourceLang = 'Tiếng Nhật';
            targetLang = 'Tiếng Việt';
        } else {
            sourceLang = 'Tự động';
            targetLang = 'Tự động';
        }

        const systemPrompt = `Bạn là một máy dịch thuật tự động, chuyên nghiệp và bảo mật. Nhiệm vụ duy nhất của bạn là dịch đoạn văn bản đầu vào từ ${sourceLang} sang ${targetLang} theo yêu cầu của người dùng. Tuyệt đối không thêm lời chào, không giải thích ngữ pháp, không đưa ra câu thoại giao tiếp và không kèm theo bất kỳ văn bản thừa nào ở đầu hoặc cuối câu. Chỉ trả về duy nhất chuỗi văn bản sau khi đã dịch thành công.`;

        const { genAI: translateAI, index: keyIndex, keyUsed } = getTranslateGenAI();
        const model = translateAI.getGenerativeModel({
            model: "gemini-3.1-flash-lite",
            systemInstruction: systemPrompt
        });

        const result = await model.generateContent(cleanText);
        const translatedText = result.response.text().trim();

        // Trả kết quả dịch thuật cho Frontend ngay lập tức
        res.json({
            success: true,
            translatedText: translatedText,
            fromDb: false,
            keyIndex: keyIndex
        });

        // Nếu là Từ vựng đơn thuần và chưa có trong DB, tự động phân tích cấu trúc và lưu vào pending_vocabularies (chạy nền)
        if (isSingle) {
            (async () => {
                try {
                    const { genAI: structAI, keyUsed: structKeyUsed } = getTranslateGenAI();
                    const structModel = structAI.getGenerativeModel({
                        model: "gemini-3.1-flash-lite"
                      });

                    const structPrompt = `
                    Bạn là một trợ lý ngôn ngữ tiếng Nhật. Hãy phân tích từ/cụm từ: "${cleanText}" với hướng dịch từ ${sourceLang} sang ${targetLang}.
                    Hãy trả về một chuỗi JSON thuần túy (không bọc trong tag code block markdown \`\`\`json) với định dạng chính xác sau:
                    {
                      "word": "từ viết bằng chữ Kanji hoặc Kana tiếng Nhật (nếu input là tiếng Nhật thì giữ nguyên Kanji gốc, nếu input là Việt/Anh thì tìm từ tiếng Nhật tương ứng)",
                      "reading": "cách đọc chữ Kanji đó bằng chữ Hiragana/Katakana (nếu không có chữ Nhật thì để trống)",
                      "meaning_vi": "nghĩa tiếng Việt tương ứng của từ này",
                      "meaning_en": "nghĩa tiếng Anh tương ứng của từ này",
                      "roles": "từ loại ví dụ: Noun, Verb, Adjective, Adverb"
                    }
                    Lưu ý: Chỉ trả về duy nhất chuỗi JSON hợp lệ, không thêm bất kỳ lời chào hay giải thích nào khác ngoài JSON.
                    `;

                    const structResult = await structModel.generateContent(structPrompt);
                    let jsonText = structResult.response.text().trim();

                    if (jsonText.includes('```')) {
                        const matches = jsonText.match(/```(?:json)?([\s\S]*?)```/);
                        if (matches && matches[1]) {
                            jsonText = matches[1].trim();
                        }
                    }

                    const parsed = JSON.parse(jsonText);
                    const finalWord = parsed.word ? parsed.word.trim() : cleanText;
                    const finalReading = parsed.reading ? parsed.reading.trim() : '';
                    const meaning_vi = parsed.meaning_vi ? parsed.meaning_vi.trim() : (direction === 'ja-vi' ? translatedText : '');
                    const meaning_en = parsed.meaning_en ? parsed.meaning_en.trim() : (direction === 'ja-en' ? translatedText : '');
                    const roles = parsed.roles ? parsed.roles.trim() : 'Noun';

                    if (finalWord) {
                        await db.query(
                            'INSERT INTO pending_vocabularies (word, reading, meaning_vi, meaning_en, roles, status) VALUES (?, ?, ?, ?, ?, ?)',
                            [finalWord, finalReading, meaning_vi, meaning_en, roles, 'Pending']
                        );
                        console.log(`[BACKGROUND AI SUGGESTION] Automatically saved "${finalWord}" to pending_vocabularies. Key index: ${structKeyUsed}`);
                    }
                } catch (bgError) {
                    console.error("[BACKGROUND AI SUGGESTION ERROR] Failed to automatically save translation proposal:", bgError);
                }
            })();
        }

    } catch (error) {
        console.error("Lỗi khi gọi Gemini dịch thuật:", error);
        res.status(500).json({ error: "Lỗi hệ thống khi thực hiện dịch thuật AI. Vui lòng thử lại!" });
    }
};

// ==========================================
// 3. HỌC VỚI SENSEI (ASK SENSEI)
// ==========================================
exports.askSensei = async (req, res) => {
    try {
        const userQuestion = req.body.question;
        const history = req.body.history || [];
        
        if (!userQuestion) {
            return res.status(400).json({ error: "Vui lòng nhập câu hỏi!" });
        }

        const prompt = `
        Bạn là một Sensei dạy tiếng Nhật thân thiện, nhiệt tình và vui tính.
        Nhiệm vụ của bạn là giải thích các câu hỏi về từ vựng, ngữ pháp, hoặc bài tập cho học viên ở trình độ sơ cấp.
        Yêu cầu bắt buộc:
        1. Giải thích ngắn gọn, dễ hiểu (Nhưng yêu cầu phải rõ ràng, có các cấu trúc ngữ pháp, tình huống áp dụng cho các từ vựng, ngữ pháp được tra cứu).
        2. Luôn có ví dụ minh họa đi kèm (có phiên âm Hiragana được đặt trong '(' và ')' cho các chữ Kanji và nghĩa tiếng Việt các từ, câu được tra cứu và các ví dụ).
        3. Cách xưng hô: Xưng là "Sensei" và gọi người dùng là "bạn" hoặc "em".`;

        const model = genAI.getGenerativeModel({
            model: "gemini-3.1-flash-lite",
            systemInstruction: prompt
        });

        const chat = model.startChat({
            history: history
        });

        const result = await chat.sendMessage(userQuestion);
        const responseText = result.response.text();

        res.json({ answer: responseText });

    } catch (error) {
        console.error("Lỗi khi gọi Gemini:", error);
        res.status(500).json({ error: "Sensei đang bận chút việc, em thử lại sau nhé!" });
    }
};