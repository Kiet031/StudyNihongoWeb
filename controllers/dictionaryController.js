const db = require('../config/db');
const jwt = require('jsonwebtoken');
const { GoogleSpreadsheet } = require('google-spreadsheet');
const { JWT } = require('google-auth-library');

// --- Cấu hình Google Sheets ---
const creds = require('../credentials.json');
const auth = new JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive.file'],
});
const doc = new GoogleSpreadsheet(process.env.SPREADSHEET_ID, auth);

// =========================================================
// 1. KHỞI TẠO BỘ NHỚ RAM (CACHE)
// =========================================================
let vocabCache = new Map(); // Dùng Map để tránh lặp từ và tra cứu O(1)

exports.initDictionaryCache = async () => {
    try {
        console.log("⏳ Đang nạp dữ liệu từ Google Sheets vào RAM...");
        await doc.loadInfo();
        vocabCache.clear(); 

        for (let i = 0; i < doc.sheetCount; i++) {
            const sheet = doc.sheetsByIndex[i];
            const rows = await sheet.getRows();
            
            rows.forEach(row => {
                const kanji = row.get('漢字');
                if (kanji) {
                    // Lưu mọi thông tin vào RAM, khóa là Kanji viết thường
                    vocabCache.set(kanji.toLowerCase(), {
                        kanji: kanji,
                        reading: row.get('Phiên âm') || "",
                        meaning: row.get('意味') || "",
                        type: row.get('Từ loại') || "",
                        hanviet: row.get('Hán Việt') || "",
                        // Bạn có thể thêm cột Example, Synonym ở đây nếu Sheets có
                    });
                }
            });
        }
        console.log(`✅ RAM đã sẵn sàng với ${vocabCache.size} từ vựng.`);
    } catch (err) {
        console.error("❌ Lỗi nạp Cache RAM:", err);
    }
};

// =========================================================
// 2. API GỢI Ý TỪ KHÓA (SUGGEST) - CHẠY SIÊU TỐC TRÊN RAM
// =========================================================
exports.suggestWords = (req, res) => {
    const q = req.query.q ? req.query.q.toLowerCase() : "";
    if (!q) return res.json([]);

    const suggestions = [];
    // Tìm kiếm trong RAM siêu tốc
    for (let word of vocabCache.values()) {
        const isMatch = word.kanji.toLowerCase().includes(q) || 
                        word.reading.toLowerCase().includes(q) || 
                        word.meaning.toLowerCase().includes(q);
        
        if (isMatch) {
            suggestions.push(word);
        }
        if (suggestions.length >= 8) break; // Mazii thường hiện khoảng 8-10 kết quả
    }
    res.json(suggestions);
};

// =========================================================
// 3. HÀM TRA CỨU TỪ VỰNG (ĐÃ CẢI TIẾN ĐỂ ĐỌC TỪ RAM)
// =========================================================
exports.searchWord = async (req, res) => {
    const keyword = req.query.q;
    if (!keyword) return res.status(400).json({ message: "Vui lòng nhập từ khóa." });

    try {
        const lowerKeyword = keyword.toLowerCase();
        
        // --- THAY ĐỔI QUAN TRỌNG: Tìm trong RAM thay vì gọi API Google Sheets ---
        let foundWord = vocabCache.get(lowerKeyword);

        // Nếu không tìm thấy bằng Kanji đích danh, thử tìm kiếm tương đối trong Cache
        if (!foundWord) {
            for (let word of vocabCache.values()) {
                if (word.kanji.toLowerCase().includes(lowerKeyword) || 
                    word.reading.toLowerCase().includes(lowerKeyword)) {
                    foundWord = word;
                    break;
                }
            }
        }

        if (foundWord) {
            let historyResult = { search_count: 1 };
            const authHeader = req.headers['authorization'];
            
            if (authHeader) {
                try {
                    const token = authHeader.split(" ")[1];
                    const decoded = jwt.verify(token, process.env.TOKEN_SECRET); 
                    const userId = decoded.id;

                    // Lưu lịch sử vào MySQL (Vẫn giữ nguyên vì MySQL nhanh)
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

            // TRẢ KẾT QUẢ
            res.json({
                vocab: foundWord,
                history: historyResult
            });
            
        } else {
            res.status(404).json({ message: "Không tìm thấy từ này." });
        }
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// =========================================================
// Hàm để ép Server tải lại toàn bộ từ vựng từ Google Sheet vào RAM
// =========================================================
exports.syncDictionary = async (req, res) => {
    try {
        console.log("🔄 Đang nhận lệnh đồng bộ từ vựng...");
        
        // Gọi lại hàm nạp dữ liệu vào RAM (Hàm mà bạn dùng lúc server mới bật)
        // Giả sử hàm đó tên là initDictionaryCache
        await exports.initDictionaryCache(); 
        
        console.log("✅ Đồng bộ thành công!");
        
        // Trả về JSON thành công
        res.status(200).json({ 
            success: true, 
            message: "Đã cập nhật RAM thành công với Google Sheet!" 
        });
    } catch (error) {
        console.error("❌ Lỗi khi đồng bộ RAM:", error);
        res.status(500).json({ success: false, error: "Lỗi đồng bộ hệ thống" });
    }
};