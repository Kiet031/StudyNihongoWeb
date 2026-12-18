const db = require('../config/db');
const nodemailer = require('nodemailer');
const { createFlashcardService } = require('../services/flashcardService');
const flashcards = createFlashcardService({ db });

function sendFlashcardError(res, error, fallback) {
    if ([400, 403, 404, 409].includes(error.status)) {
        return res.status(error.status).json({ error: error.message });
    }
    console.error(fallback, error);
    return res.status(500).json({ error: fallback });
}

// API 1: LƯU BỘ THẺ MỚI (Từ file Excel) VÀO DATABASE
exports.createFlashcardSet = async (req, res) => {
    try {
        const setId = await flashcards.createSet({ ...req.body, userId: req.user.id });
        return res.json({ success: true, setId, message: "Lưu bộ thẻ thành công!" });
    } catch (error) {
        return sendFlashcardError(res, error, "Lỗi máy chủ khi lưu bộ thẻ");
    }
};

// API 2: LƯU TIẾN ĐỘ HỌC (Quẹt trái/phải -> is_known)
exports.updateProgress = async (req, res) => {
    try {
        await flashcards.updateProgress({ ...req.body, userId: req.user.id });
        return res.json({ success: true, message: "Đã cập nhật tiến độ học!" });
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể lưu tiến trình học");
    }
};

// Bộ thẻ công khai: chủ bộ bật/tắt; ai cũng xem và học thử được; người đã đăng nhập lưu một bản sao về thư viện.
exports.setVisibility = async (req, res) => {
    try {
        await flashcards.setVisibility({ setId: req.params.id, userId: req.user.id, isPublic: req.body?.isPublic });
        return res.json({ success: true, isPublic: req.body.isPublic });
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể đổi chế độ công khai của bộ thẻ");
    }
};

exports.listPublicSets = async (req, res) => {
    try {
        return res.json(await flashcards.listPublic({ q: req.query.q, sort: req.query.sort || 'recent', page: req.query.page || 1 }));
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể tải danh sách bộ thẻ công khai");
    }
};

exports.getPublicSet = async (req, res) => {
    try {
        return res.json(await flashcards.getPublicSet({ setId: req.params.id }));
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể mở bộ thẻ công khai");
    }
};

exports.reportPublicSet = async (req, res) => {
    try {
        await flashcards.reportPublicSet({ setId: req.params.id, userId: req.user.id, reason: req.body?.reason, note: req.body?.note });
        return res.json({ success: true });
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể gửi báo cáo");
    }
};

const COPY_LIMIT = 5;
const COPY_WINDOW = 60 * 1000;
const recentCopies = new Map();
exports.copyPublicSet = async (req, res) => {
    const now = Date.now();
    const recent = (recentCopies.get(req.user.id) || []).filter(time => now - time < COPY_WINDOW);
    if (recent.length >= COPY_LIMIT) {
        return res.status(429).json({ error: `Tối đa ${COPY_LIMIT} lần lưu bộ thẻ mỗi phút. Hãy thử lại sau ít giây.` });
    }
    try {
        const setId = await flashcards.copyPublicSet({ setId: req.params.id, userId: req.user.id });
        recentCopies.set(req.user.id, [...recent, now]);
        return res.json({ success: true, setId });
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể lưu bộ thẻ về thư viện");
    }
};

// Ôn tập ngắt quãng: các thẻ đến hạn ôn (limit=0 chỉ lấy số lượng) và lưu mức nhớ của một thẻ.
exports.getReviewQueue = async (req, res) => {
    try {
        res.set('Cache-Control', 'private, no-store');
        return res.json(await flashcards.reviewQueue({ userId: req.user.id, limit: req.query.limit ?? 50 }));
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể tải danh sách thẻ cần ôn");
    }
};

exports.reviewCard = async (req, res) => {
    try {
        return res.json(await flashcards.reviewCard({ cardId: req.body?.cardId, grade: req.body?.grade, userId: req.user.id }));
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể lưu kết quả ôn tập");
    }
};

// Chấm lại một thẻ đã ôn trong hôm nay (từ trang Ôn tập, khi lật lại thẻ trước).
exports.regradeCard = async (req, res) => {
    try {
        return res.json(await flashcards.regradeCard({ cardId: req.body?.cardId, grade: req.body?.grade, userId: req.user.id }));
    } catch (error) {
        return sendFlashcardError(res, error, "Không thể chấm lại thẻ này");
    }
};

// [MỚI] API 2.5: BẬT/TẮT ĐÁNH DẤU SAO (is_starred)
exports.toggleStar = async (req, res) => {
    try {
        await flashcards.setStar({ ...req.body, userId: req.user.id });
        return res.json({ success: true, message: req.body.isStarred ? "Đã gắn sao!" : "Đã bỏ gắn sao!" });
    } catch (error) {
        return sendFlashcardError(res, error, "Lỗi máy chủ!");
    }
};

// API 3: Lấy danh sách các bộ thẻ của người dùng đang đăng nhập
exports.getMySets = async (req, res) => {
    const userId = req.user.id; // Lấy từ token
    try {
        // Query lấy danh sách bộ thẻ kèm theo số lượng thẻ bên trong nó
        // TiDB yêu cầu mọi cột SELECT/ORDER BY không tổng hợp phải có trong GROUP BY.
        const [sets] = await db.query(`
            SELECT s.id, s.title, s.is_public, COUNT(f.id) as total_cards
            FROM flashcard_sets s
            LEFT JOIN flashcards f ON s.id = f.set_id
            WHERE s.user_id = ?
            GROUP BY s.id, s.title, s.is_public, s.created_at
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
    try {
        const cards = await flashcards.getCardsForStudy({
            setId: req.params.id,
            userId: req.user.id,
            filter: req.query.filter
        });
        return res.json({ success: true, cards });
    } catch (error) {
        return sendFlashcardError(res, error, "Lỗi máy chủ khi lấy thẻ học");
    }
};

// =========================================================
// API 4B: DÀNH RIÊNG CHO GIAO DIỆN SỬA BỘ THẺ
// (Bỏ qua Filter, Lấy 100% thẻ, Sắp xếp chuẩn xác theo thứ tự gốc)
// =========================================================
exports.getCardsForManage = async (req, res) => {
    try {
        const cards = await flashcards.getCardsForManage({
            setId: req.params.id,
            userId: req.user.id
        });
        return res.json({ success: true, cards });
    } catch (error) {
        return sendFlashcardError(res, error, "Lỗi máy chủ khi lấy thẻ quản lý");
    }
};

// Hàm xóa bộ thẻ
exports.deleteSet = async (req, res) => {
    try {
        await flashcards.deleteSet({ setId: req.params.id, userId: req.user.id });
        return res.json({ success: true, message: "Đã xóa bộ thẻ thành công!" });
    } catch (error) {
        return sendFlashcardError(res, error, "Lỗi hệ thống khi xóa.");
    }
};

// ==========================================
// API: SỬA BỘ THẺ (Cập nhật tiêu đề, Thêm/Sửa/Xóa thẻ con)
// ==========================================
exports.updateFlashcardSet = async (req, res) => {
    try {
        await flashcards.updateSet({ ...req.body, setId: req.params.id, userId: req.user.id });
        return res.json({ success: true, message: "Đã lưu thay đổi bộ thẻ!" });
    } catch (error) {
        return sendFlashcardError(res, error, "Lỗi máy chủ khi cập nhật.");
    }
};

// ==========================================
// API: ĐẶT LẠI TIẾN ĐỘ HỌC CỦA BỘ THẺ
// ==========================================
exports.resetProgress = async (req, res) => {
    try {
        await flashcards.resetProgress({ setId: req.params.id, userId: req.user.id });
        return res.json({ success: true, message: "Đã đặt lại tiến độ học!" });
    } catch (error) {
        return sendFlashcardError(res, error, "Lỗi máy chủ khi đặt lại tiến độ.");
    }
};

// ==========================================
// [MỚI] API: GỬI BÁO CÁO LỖI TỰ ĐỘNG CHỤP MÀN HÌNH (SMTP)
// ==========================================
exports.reportBug = async (req, res) => {
    const { description, screenshot } = req.body;
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
    const username = req.user ? req.user.username : 'Học viên ẩn danh';

    if (typeof description !== 'string' || !description) {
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
            subject: `[Bug Report] Báo cáo lỗi từ học viên: ${username}`.replace(/[\r\n]+/g, ' '),
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #edf2f7; border-radius: 12px; padding: 20px; box-shadow: 0 4px 10px rgba(0,0,0,0.05);">
                    <h2 style="color: #ff4757; border-bottom: 2px solid #ff4757; padding-bottom: 10px; margin-top: 0;">Báo Cáo Lỗi Từ Nihongo Web</h2>
                    <p><strong>Người báo cáo:</strong> <span style="color: #6c5ce7; font-weight: bold;">${escapeHtml(username)}</span></p>
                    <p><strong>Mô tả chi tiết:</strong></p>
                    <div style="background-color: #f1f2f6; border-left: 4px solid #ff4757; padding: 15px; border-radius: 4px; font-style: italic; white-space: pre-wrap; line-height: 1.5;">${escapeHtml(description)}</div>
                    <p style="margin-top: 20px;">Ảnh chụp không gian làm việc của học viên lúc gặp lỗi được đính kèm bên dưới và đính kèm trong thư.</p>
                    <div style="text-align: center; margin-top: 15px;">
                        <img src="cid:bugScreenshot" alt="Ảnh chụp màn hình lỗi" style="max-width: 100%; border: 2px solid #dfe6e9; border-radius: 8px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);" />
                    </div>
                </div>
            `,
            attachments: []
        };

        // Nếu có ảnh screenshot Base64 gửi lên
        if (typeof screenshot === 'string' && screenshot.includes("base64,")) {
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
