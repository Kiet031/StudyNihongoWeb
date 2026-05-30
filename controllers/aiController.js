const { GoogleGenerativeAI } = require("@google/generative-ai");

// Khởi tạo Gemini với khóa bí mật trong .env
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

exports.askSensei = async (req, res) => {
    try {
        const userQuestion = req.body.question; // Nhận câu hỏi từ Frontend gửi lên
        const history = req.body.history || []; // Lịch sử trò chuyện (nếu có)
        
        if (!userQuestion) {
            return res.status(400).json({ error: "Vui lòng nhập câu hỏi!" });
        }

        // TIÊM NHÂN CÁCH (System Prompt)
        const prompt = `
        Bạn là một Sensei dạy tiếng Nhật thân thiện, nhiệt tình và vui tính.
        Nhiệm vụ của bạn là giải thích các câu hỏi về từ vựng, ngữ pháp, hoặc bài tập cho học viên ở trình độ sơ cấp.
        Yêu cầu bắt buộc:
        1. Giải thích ngắn gọn, dễ hiểu (Nhưng yêu cầu phải rõ ràng, có các cấu trúc ngữ pháp, tình huống áp dụng cho các từ vựng, ngữ pháp được tra cứu).
        2. Luôn có ví dụ minh họa đi kèm (có phiên âm Hiragana được đặt trong '(' và ')' cho các chữ Kanji và nghĩa tiếng Việt các từ, câu được tra cứu và các ví dụ).
        3. Cách xưng hô: Xưng là "Sensei" và gọi người dùng là "bạn" hoặc "em".`;

        // Sử dụng model gemini-1.5-flash (Nhanh, thông minh và cực kỳ phù hợp cho chat)
        const model = genAI.getGenerativeModel({
            model: "gemini-3.1-flash-lite", // Hoặc "gemini-1.5-flash" nếu bạn muốn thử nghiệm với phiên bản cũ hơn
            systemInstruction: prompt
        });


        const chat = model.startChat({
            history: history
        });

        // Gọi AI xử lý
        const result = await chat.sendMessage(userQuestion);
        const responseText = result.response.text();

        // Trả câu trả lời về cho Frontend
        res.json({ answer: responseText });

    } catch (error) {
        console.error("Lỗi khi gọi Gemini:", error);
        res.status(500).json({ error: "Sensei đang bận chút việc, em thử lại sau nhé!" });
    }
};