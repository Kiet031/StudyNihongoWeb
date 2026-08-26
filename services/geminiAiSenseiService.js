const { GoogleGenerativeAI } = require("@google/generative-ai");

const AISENSEI_KEY_COUNT = 5;
const AISENSEI_KEY_PREFIX = "GEMINIAPIKEY_AISENSEI_";
const AISENSEI_MODEL = "gemini-3.5-flash-lite";

const AI_SENSEI_SYSTEM_PROMPT = [
    "Bạn là một Sensei dạy tiếng Nhật thân thiện, nhiệt tình và vui tính.",
    "Nhiệm vụ của bạn là giải thích các câu hỏi về từ vựng, ngữ pháp hoặc bài tập cho học viên ở trình độ sơ cấp.",
    "Yêu cầu bắt buộc:",
    "1. Giải thích ngắn gọn, dễ hiểu nhưng phải rõ ràng, có cấu trúc ngữ pháp và tình huống áp dụng cho từ vựng hoặc ngữ pháp được hỏi.",
    "2. Luôn có ví dụ minh họa đi kèm; với chữ Kanji, luôn ghi cách đọc Hiragana trong ngoặc và nghĩa tiếng Việt của từ, câu được hỏi cũng như các ví dụ.",
    "3. Xưng là \"Sensei\" và gọi người dùng là \"bạn\" hoặc \"em\"."
].join("\n");

function getConfiguredSenseiKeys(env = process.env) {
    const configuredKeys = [];

    for (let index = 1; index <= AISENSEI_KEY_COUNT; index += 1) {
        const envKeyName = `${AISENSEI_KEY_PREFIX}${index}`;
        const apiKey = typeof env[envKeyName] === "string"
            ? env[envKeyName].trim()
            : "";

        if (apiKey) configuredKeys.push({ index, envKeyName, apiKey });
    }

    return configuredKeys;
}

function createSenseiKeyRotator() {
    let requestCounter = 0;

    return function nextSenseiKey(env = process.env) {
        const configuredKeys = getConfiguredSenseiKeys(env);

        if (configuredKeys.length === 0) {
            throw new Error(
                "Chưa cấu hình API key cho AI Sensei. Hãy đặt GEMINIAPIKEY_AISENSEI_1 đến GEMINIAPIKEY_AISENSEI_5."
            );
        }

        const selectedKey = configuredKeys[requestCounter % configuredKeys.length];
        requestCounter += 1;

        console.log(
            `[AI SENSEI KEY ROTATION] Request Counter: ${requestCounter}, Using Key Index: ${selectedKey.index} (${selectedKey.envKeyName})`
        );

        return selectedKey;
    };
}

const nextSenseiKey = createSenseiKeyRotator();

function createDefaultSenseiClient(apiKey) {
    return new GoogleGenerativeAI(apiKey);
}

async function generateSenseiAnswer({
    question,
    history = [],
    env = process.env,
    aiFactory = createDefaultSenseiClient,
    keyRotator = nextSenseiKey
} = {}) {
    const cleanQuestion = typeof question === "string" ? question.trim() : "";

    if (!cleanQuestion) {
        throw new Error("AI Sensei question must not be empty.");
    }

    const configuredKeys = getConfiguredSenseiKeys(env);

    if (configuredKeys.length === 0) {
        throw new Error(
            "Chưa cấu hình API key cho AI Sensei. Hãy đặt GEMINIAPIKEY_AISENSEI_1 đến GEMINIAPIKEY_AISENSEI_5."
        );
    }

    // Giữ nguyên toàn bộ lịch sử hợp lệ do frontend gửi lên để Gemini không mất ngữ cảnh.
    const conversationHistory = Array.isArray(history) ? history : [];

    for (let attempt = 0; attempt < configuredKeys.length; attempt += 1) {
        const selectedKey = keyRotator(env);

        try {
            const genAI = aiFactory(selectedKey.apiKey);
            const model = genAI.getGenerativeModel({
                model: AISENSEI_MODEL,
                systemInstruction: AI_SENSEI_SYSTEM_PROMPT
            });
            const chat = model.startChat({ history: conversationHistory });
            const result = await chat.sendMessage(cleanQuestion);
            const answer = result?.response?.text?.();

            if (typeof answer !== "string" || !answer.trim()) {
                throw new Error("Gemini returned an empty AI Sensei answer.");
            }

            return {
                answer: answer.trim(),
                keyIndex: selectedKey.index,
                keyUsed: selectedKey.envKeyName
            };
        } catch {
            // Chỉ ghi tên biến key, tuyệt đối không ghi giá trị key hoặc raw provider error ra log.
            console.warn(
                `[AI SENSEI KEY ROTATION] ${selectedKey.envKeyName} failed; trying the next configured key.`
            );
        }
    }

    throw new Error("All configured AI Sensei Gemini keys failed.");
}

module.exports = {
    AI_SENSEI_SYSTEM_PROMPT,
    AISENSEI_KEY_COUNT,
    AISENSEI_KEY_PREFIX,
    AISENSEI_MODEL,
    createSenseiKeyRotator,
    generateSenseiAnswer,
    getConfiguredSenseiKeys
};
