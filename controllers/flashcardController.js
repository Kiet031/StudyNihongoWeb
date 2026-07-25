const db = require('../config/db');
const nodemailer = require('nodemailer');

// API 1: LƯU BỘ THẺ MỚI (Từ file Excel) VÀO DATABASE
exports.createFlashcardSet = async (req, res) => {
    // Lấy thông tin từ Frontend gửi lên
    const { title, cards } = req.body; 
    const userId = req.user.id; // Lấy ID người dùng từ Token đăng nhập (Middleware Auth)

    if (!cards || cards.length === 0) {
        return res.status(400).json({ error: "Bộ thẻ trống!" });
    }

    try {
        // 1. Tạo Bộ thẻ mới trong bảng flashcard_sets
        const [setResult] = await db.query(
            "INSERT INTO flashcard_sets (user_id, title) VALUES (?, ?)", 
            [userId, title || "Bộ thẻ chưa đặt tên"]
        );
        const setId = setResult.insertId; // Lấy ID của bộ thẻ vừa tạo

        // 2. Chèn tất cả các thẻ vào bảng flashcards
        // Chuyển đổi mảng cards thành mảng 2 chiều để Insert hàng loạt cho nhanh
        const cardValues = cards.map(card => [setId, card.frontHTML, card.backHTML]);
        
        await db.query(
            "INSERT INTO flashcards (set_id, front_html, back_html) VALUES ?", 
            [cardValues]
        );

        res.json({ success: true, setId: setId, message: "Lưu bộ thẻ thành công!" });

    } catch (error) {
        console.error("Lỗi lưu bộ flashcard:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi lưu bộ thẻ" });
    }
};

// API 2: LƯU TIẾN ĐỘ HỌC (Quẹt trái/phải -> is_known)
exports.updateProgress = async (req, res) => {
    const { cardId, isKnown } = req.body; // isKnown: 1 (Đã thuộc) hoặc 0 (Chưa thuộc)
    const userId = req.user.id;

    if (!cardId || isKnown === undefined) {
        return res.status(400).json({ error: "Thiếu dữ liệu đầu vào!" });
    }

    try {
        // Cú pháp INSERT ... ON DUPLICATE KEY: Chưa có thì tạo mới, có rồi thì cập nhật
        await db.query(`
            INSERT INTO user_progress (user_id, card_id, is_known) 
            VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE 
                is_known = VALUES(is_known),
                last_reviewed = CURRENT_TIMESTAMP
        `, [userId, cardId, isKnown]);

        res.json({ success: true, message: "Đã cập nhật tiến độ học!" });
    } catch (error) {
        console.error("Lỗi cập nhật tiến độ:", error);
        res.status(500).json({ error: "Không thể lưu tiến trình học" });
    }
};

// [MỚI] API 2.5: BẬT/TẮT ĐÁNH DẤU SAO (is_starred)
exports.toggleStar = async (req, res) => {
    const { cardId, isStarred } = req.body; // isStarred: 1 (Gắn sao) hoặc 0 (Bỏ sao)
    const userId = req.user.id;

    if (!cardId || isStarred === undefined) {
        return res.status(400).json({ error: "Thiếu dữ liệu đầu vào!" });
    }

    try {
        await db.query(`
            INSERT INTO user_progress (user_id, card_id, is_starred) 
            VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE 
                is_starred = VALUES(is_starred),
                last_reviewed = CURRENT_TIMESTAMP
        `, [userId, cardId, isStarred]);

        res.json({ success: true, message: isStarred ? "Đã gắn sao!" : "Đã bỏ gắn sao!" });
    } catch (error) {
        console.error("Lỗi cập nhật sao:", error);
        res.status(500).json({ error: "Lỗi máy chủ!" });
    }
};

// API 3: Lấy danh sách các bộ thẻ của người dùng đang đăng nhập
exports.getMySets = async (req, res) => {
    const userId = req.user.id; // Lấy từ token
    try {
        // Query lấy danh sách bộ thẻ kèm theo số lượng thẻ bên trong nó
        // TiDB yêu cầu mọi cột SELECT/ORDER BY không tổng hợp phải có trong GROUP BY.
        const [sets] = await db.query(`
            SELECT s.id, s.title, COUNT(f.id) as total_cards
            FROM flashcard_sets s
            LEFT JOIN flashcards f ON s.id = f.set_id
            WHERE s.user_id = ?
            GROUP BY s.id, s.title, s.created_at
            ORDER BY s.created_at DESC
        `, [userId]);
        
        res.json({ success: true, sets });
    } catch (error) {
        console.error("Lỗi lấy danh sách bộ thẻ:", error);
        res.status(500).json({ error: "Lỗi máy chủ" });
    }
};

// =========================================================
// API 4A: DÀNH CHO VIỆC HỌC VÀ CHƠI GAME
// (Hỗ trợ Filter và Ưu tiên đẩy từ "Chưa thuộc" lên đầu)
// =========================================================
exports.getCardsForStudy = async (req, res) => {
    const setId = req.params.id;
    const userId = req.user.id;
    const filter = req.query.filter;

    try {
        let query = `
            SELECT f.id, f.front_html as frontHTML, f.back_html as backHTML,
                   up.is_known AS is_known,
                   IFNULL(up.is_starred, 0) AS is_starred,
                   f.order_index /* <--- BỔ SUNG DÒNG NÀY */
            FROM flashcards f
            LEFT JOIN user_progress up ON f.id = up.card_id AND up.user_id = ?
            WHERE f.set_id = ?
        `;
        const params = [userId, setId];

        if (filter === 'starred') query += ` AND up.is_starred = 1`;
        else if (filter === 'learning') query += ` AND (up.is_known = 0 OR up.is_known IS NULL)`;
        else if (filter === 'known') query += ` AND up.is_known = 1`;

        // ƯU TIÊN: Từ chưa thuộc (cả 0 và NULL) lên đầu, sau đó xếp chuẩn theo thứ tự gốc
        query += ` ORDER BY IFNULL(up.is_known, 0) ASC, f.order_index ASC, f.id ASC`;
        
        const [cards] = await db.query(query, params);
        res.json({ success: true, cards });
    } catch (error) {
        console.error("Lỗi getCardsForStudy:", error);
        res.status(500).json({ error: "Lỗi máy chủ" });
    }
};

// =========================================================
// API 4B: DÀNH RIÊNG CHO GIAO DIỆN SỬA BỘ THẺ
// (Bỏ qua Filter, Lấy 100% thẻ, Sắp xếp chuẩn xác theo thứ tự gốc)
// =========================================================
exports.getCardsForManage = async (req, res) => {
    const setId = req.params.id;
    const userId = req.user.id;

    try {
        let query = `
            SELECT f.id, f.front_html as frontHTML, f.back_html as backHTML,
                   IFNULL(up.is_known, 0) AS is_known,
                   IFNULL(up.is_starred, 0) AS is_starred,
                   f.order_index
            FROM flashcards f
            LEFT JOIN user_progress up ON f.id = up.card_id AND up.user_id = ?
            WHERE f.set_id = ?
            ORDER BY f.order_index ASC, f.id ASC
        `;
        // TUYỆT ĐỐI KHÔNG dùng order by is_known ở đây
        
        const [cards] = await db.query(query, [userId, setId]);
        res.json({ success: true, cards });
    } catch (error) {
        console.error("Lỗi getCardsForManage:", error);
        res.status(500).json({ error: "Lỗi máy chủ" });
    }
};

// Hàm xóa bộ thẻ
exports.deleteSet = async (req, res) => {
    const setId = req.params.id;
    const userId = req.user.id; // Đảm bảo chỉ chủ sở hữu mới được xóa

    try {
        // 1. Kiểm tra xem bộ thẻ có thuộc về user này không
        const [set] = await db.query("SELECT * FROM flashcard_sets WHERE id = ? AND user_id = ?", [setId, userId]);
        
        if (set.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền xóa bộ thẻ này!" });
        }

        // 2. Xóa các thẻ con trước (Flashcards)
        await db.query("DELETE FROM flashcards WHERE set_id = ?", [setId]);

        // 3. Xóa bộ thẻ mẹ (Flashcard_sets)
        await db.query("DELETE FROM flashcard_sets WHERE id = ?", [setId]);

        res.json({ success: true, message: "Đã xóa bộ thẻ thành công!" });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Lỗi hệ thống khi xóa." });
    }
};

// ==========================================
// API: SỬA BỘ THẺ (Cập nhật tiêu đề, Thêm/Sửa/Xóa thẻ con)
// ==========================================
exports.updateFlashcardSet = async (req, res) => {
    const setId = req.params.id;
    const userId = req.user.id;
    const { title, cards } = req.body; // cards là mảng chứa thẻ mới + cũ đã sắp xếp thứ tự

    try {
        // 1. Kiểm tra quyền sở hữu
        const [setCheck] = await db.query("SELECT * FROM flashcard_sets WHERE id = ? AND user_id = ?", [setId, userId]);
        if (setCheck.length === 0) {
            return res.status(403).json({ error: "Bạn không có quyền sửa bộ thẻ này!" });
        }

        // 2. Cập nhật Tiêu đề bộ thẻ
        if (title) {
            await db.query("UPDATE flashcard_sets SET title = ? WHERE id = ?", [title, setId]);
        }

        // 3. Lọc danh sách ID của những thẻ CŨ ĐƯỢC GIỮ LẠI
        const keptCardIds = cards.filter(c => c.id).map(c => c.id);

        // 4. Xóa những thẻ cũ không còn nằm trong danh sách truyền lên (Bị user xóa)
        if (keptCardIds.length > 0) {
            // Xóa thẻ thuộc setId này NHƯNG KHÔNG nằm trong mảng keptCardIds
            const placeholders = keptCardIds.map(() => '?').join(',');
            await db.query(
                `DELETE FROM flashcards WHERE set_id = ? AND id NOT IN (${placeholders})`, 
                [setId, ...keptCardIds]
            );
        } else {
            // Nếu user xóa sạch sành sanh thẻ cũ
            await db.query(`DELETE FROM flashcards WHERE set_id = ?`, [setId]);
        }

        // 5. Cập nhật thẻ cũ & Thêm thẻ mới theo đúng order_index
        for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            const front = card.frontHTML || "";
            const back = card.backHTML || "";
            
            if (card.id) {
                // Thẻ đã có sẵn -> UPDATE nội dung và thứ tự
                await db.query(
                    "UPDATE flashcards SET front_html = ?, back_html = ?, order_index = ? WHERE id = ? AND set_id = ?",
                    [front, back, i, card.id, setId]
                );
            } else {
                // Thẻ mới tinh (vừa thêm tay hoặc import excel) -> INSERT
                await db.query(
                    "INSERT INTO flashcards (set_id, front_html, back_html, order_index) VALUES (?, ?, ?, ?)",
                    [setId, front, back, i]
                );
            }
        }

        res.json({ success: true, message: "Đã lưu thay đổi bộ thẻ!" });

    } catch (error) {
        console.error("Lỗi cập nhật bộ thẻ:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi cập nhật." });
    }
};

// ==========================================
// API: ĐẶT LẠI TIẾN ĐỘ HỌC CỦA BỘ THẺ
// ==========================================
exports.resetProgress = async (req, res) => {
    const setId = req.params.id;
    const userId = req.user.id;

    try {
        // Cập nhật is_known = 0 (Đang học) cho tất cả các thẻ thuộc bộ này của user hiện tại.
        // Dùng INNER JOIN để liên kết bảng user_progress với bảng flashcards
        await db.query(`
            UPDATE user_progress up
            INNER JOIN flashcards f ON up.card_id = f.id
            SET up.is_known = NULL
            WHERE f.set_id = ? AND up.user_id = ?
        `, [setId, userId]);

        res.json({ success: true, message: "Đã đặt lại tiến độ học!" });
    } catch (error) {
        console.error("Lỗi đặt lại tiến độ:", error);
        res.status(500).json({ error: "Lỗi máy chủ khi đặt lại tiến độ." });
    }
};

// ==========================================
// [MỚI] API: GỬI BÁO CÁO LỖI TỰ ĐỘNG CHỤP MÀN HÌNH (SMTP)
// ==========================================
exports.reportBug = async (req, res) => {
    const { description, screenshot } = req.body;
    const username = req.user ? req.user.username : 'Học viên ẩn danh';

    if (!description) {
        return res.status(400).json({ error: "Vui lòng nhập mô tả lỗi!" });
    }

    try {
        // Tạo transporter từ tài khoản Gmail cấu hình trong .env
        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.MY_EMAIL,
                pass: process.env.MY_EMAIL_PASSWORD
            }
        });

        // Thiết lập các thông số gửi Email
        const mailOptions = {
            from: `"Nihongo Web Bug Report" <${process.env.MY_EMAIL}>`,
            to: process.env.MY_EMAIL,
            subject: `[Bug Report] Báo cáo lỗi từ học viên: ${username}`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #edf2f7; border-radius: 12px; padding: 20px; box-shadow: 0 4px 10px rgba(0,0,0,0.05);">
                    <h2 style="color: #ff4757; border-bottom: 2px solid #ff4757; padding-bottom: 10px; margin-top: 0;">Báo Cáo Lỗi Từ Nihongo Web</h2>
                    <p><strong>Người báo cáo:</strong> <span style="color: #6c5ce7; font-weight: bold;">${username}</span></p>
                    <p><strong>Mô tả chi tiết:</strong></p>
                    <div style="background-color: #f1f2f6; border-left: 4px solid #ff4757; padding: 15px; border-radius: 4px; font-style: italic; white-space: pre-wrap; line-height: 1.5;">${description}</div>
                    <p style="margin-top: 20px;">Ảnh chụp không gian làm việc của học viên lúc gặp lỗi được đính kèm bên dưới và đính kèm trong thư.</p>
                    <div style="text-align: center; margin-top: 15px;">
                        <img src="cid:bugScreenshot" alt="Ảnh chụp màn hình lỗi" style="max-width: 100%; border: 2px solid #dfe6e9; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);" />
                    </div>
                </div>
            `,
            attachments: []
        };

        // Nếu có ảnh screenshot Base64 gửi lên
        if (screenshot && screenshot.includes("base64,")) {
            const base64Data = screenshot.split("base64,")[1];
            mailOptions.attachments.push({
                filename: 'bug-screenshot.png',
                content: base64Data,
                encoding: 'base64',
                cid: 'bugScreenshot' // Sử dụng Content-ID để hiển thị trực tiếp trong HTML img tag
            });
        }

        // Gửi Mail
        await transporter.sendMail(mailOptions);

        res.json({ success: true, message: "Đã gửi báo cáo lỗi thành công! Cảm ơn sự đóng góp của bạn." });

    } catch (error) {
        console.error("Lỗi khi xử lý và gửi mail báo lỗi:", error);
        res.status(500).json({ error: "Lỗi máy chủ, không thể gửi báo cáo vào lúc này!" });
    }
};
