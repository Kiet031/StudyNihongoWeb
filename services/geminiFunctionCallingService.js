const MAX_AI_QUESTION_LENGTH = 2000;
const MAX_AI_HISTORY_MESSAGES = 20;
const MAX_AI_HISTORY_TEXT_LENGTH = 2000;
const MAX_TOOL_ROUNDS = 2;

const SAFE_PERSONAL_DATA_ANSWER = 'Sensei chưa xem được thông tin trong tài khoản của bạn. Bạn thử lại sau một chút nhé.';
const SAFE_TOOL_ERROR_ANSWER = 'Sensei chưa xem được thông tin bạn hỏi. Bạn thử lại sau một chút nhé.';
const SAFE_MAX_ROUNDS_ANSWER = 'Sensei chưa trả lời được hết câu này. Bạn thử tách thành từng câu ngắn hơn nhé.';
const SAFE_EMPTY_RESPONSE_ANSWER = 'Sensei chưa trả lời được câu này. Bạn thử gửi lại nhé.';

class AiInputError extends Error {
    constructor(message) {
        super(message);
        this.name = 'AiInputError';
        this.code = 'AI_INPUT_INVALID';
    }
}

function normalizeQuestion(question) {
    if (typeof question !== 'string') {
        throw new AiInputError('AI Sensei question must be a string.');
    }

    const cleanQuestion = question.trim();
    if (!cleanQuestion) {
        throw new AiInputError('AI Sensei question must not be empty.');
    }

    if (cleanQuestion.length > MAX_AI_QUESTION_LENGTH) {
        throw new AiInputError(`AI Sensei question must not exceed ${MAX_AI_QUESTION_LENGTH} characters.`);
    }

    return cleanQuestion;
}

function extractHistoryText(message) {
    if (!message || typeof message !== 'object') return null;

    if (typeof message.text === 'string') return message.text;

    if (
        Array.isArray(message.parts)
        && message.parts.length === 1
        && message.parts[0]
        && typeof message.parts[0].text === 'string'
    ) {
        return message.parts[0].text;
    }

    return null;
}

function normalizeConversationHistory(history) {
    if (!Array.isArray(history)) return [];

    const normalized = history
        .filter((message) => message && (message.role === 'user' || message.role === 'model'))
        .map((message) => {
            const text = extractHistoryText(message);
            if (typeof text !== 'string') return null;

            const cleanText = text.trim();
            if (!cleanText) return null;

            return {
                role: message.role,
                parts: [{
                    text: cleanText.slice(0, MAX_AI_HISTORY_TEXT_LENGTH)
                }]
            };
        })
        .filter(Boolean)
        .slice(-MAX_AI_HISTORY_MESSAGES);

    // The current SDK requires a chat history to start with a user message.
    const firstUserIndex = normalized.findIndex((message) => message.role === 'user');
    return firstUserIndex === -1 ? [] : normalized.slice(firstUserIndex);
}

function getResponse(result) {
    return result && result.response ? result.response : result;
}

function extractFunctionCalls(result) {
    const response = getResponse(result);
    if (!response) return [];

    try {
        if (typeof response.functionCalls === 'function') {
            const calls = response.functionCalls();
            return Array.isArray(calls) ? calls : [];
        }

        if (Array.isArray(response.functionCalls)) return response.functionCalls;

        const parts = response.candidates?.[0]?.content?.parts;
        if (!Array.isArray(parts)) return [];

        return parts
            .map((part) => part?.functionCall)
            .filter(Boolean);
    } catch {
        return [];
    }
}

function extractResponseText(result) {
    const response = getResponse(result);
    if (!response) return '';

    try {
        if (typeof response.text === 'function') {
            const text = response.text();
            return typeof text === 'string' ? text.trim() : '';
        }

        if (typeof response.text === 'string') return response.text.trim();

        const parts = response.candidates?.[0]?.content?.parts;
        if (!Array.isArray(parts)) return '';

        return parts
            .map((part) => typeof part?.text === 'string' ? part.text.trim() : '')
            .filter(Boolean)
            .join('\n')
            .trim();
    } catch {
        return '';
    }
}

function isPersonalDataQuestion(question) {
    const cleanQuestion = String(question || '').toLowerCase();
    const dataTerms = /(lịch sử tra cứu|lượt tra cứu|tiến độ học|tiến trình|thống kê học|dữ liệu học|bộ thẻ|flashcard|học phần|thư mục|folder|đã biết|đang học|gắn sao|yếu nhất)/i;
    const selfTerms = /(của tôi|của mình|của em|\btôi\b|\bmình\b|\bem\b|\bmy\b)/i;
    const aggregateTerms = /(bao nhiêu|danh sách|thống kê|tổng số|gần đây|nào yếu|weakest)/i;

    return dataTerms.test(cleanQuestion)
        && (selfTerms.test(cleanQuestion) || aggregateTerms.test(cleanQuestion));
}

function hasRegisteredTool(toolRegistry, name) {
    return Boolean(
        toolRegistry
        && typeof toolRegistry.has === 'function'
        && toolRegistry.has(name)
    );
}

function getFunctionCallId(functionCall) {
    if (!functionCall || typeof functionCall !== 'object') return undefined;
    if (functionCall.id !== undefined && functionCall.id !== null) return functionCall.id;
    if (functionCall.callId !== undefined && functionCall.callId !== null) return functionCall.callId;
    return undefined;
}

async function executeFunctionCalls({ functionCalls, toolRegistry, context }) {
    const parts = [];
    let hadToolError = false;
    const usedTools = [];

    for (const functionCall of functionCalls) {
        const name = typeof functionCall?.name === 'string' ? functionCall.name : '';
        const callId = getFunctionCallId(functionCall);
        let response;

        if (!name || !hasRegisteredTool(toolRegistry, name)) {
            hadToolError = true;
            response = {
                error: 'Công cụ được yêu cầu không nằm trong allowlist read-only.'
            };
        } else {
            try {
                const result = await toolRegistry.execute({
                    name,
                    args: functionCall.args,
                    context
                });
                response = { result: result === undefined ? null : result };
                usedTools.push(name);
            } catch {
                hadToolError = true;
                response = {
                    error: 'Không thể truy vấn dữ liệu bằng công cụ này trong lượt hiện tại.'
                };
            }
        }

        const functionResponse = {
            name: name || 'unknown_tool',
            response
        };

        // Gemini 3 uses this ID to associate each result with its call. Keep it
        // byte-for-byte when the provider supplies one; older responses may omit it.
        if (callId !== undefined) functionResponse.id = callId;

        parts.push({ functionResponse });
    }

    return { parts, hadToolError, usedTools };
}

async function runFunctionCallingLoop({
    chat,
    question,
    userId,
    requestId,
    toolRegistry,
    maxToolRounds = MAX_TOOL_ROUNDS
} = {}) {
    if (!chat || typeof chat.sendMessage !== 'function') {
        throw new Error('Gemini chat session is not available.');
    }

    const cleanQuestion = normalizeQuestion(question);
    const roundLimit = Number.isInteger(maxToolRounds) && maxToolRounds >= 1
        ? maxToolRounds
        : MAX_TOOL_ROUNDS;
    const context = { userId, requestId };
    let nextMessage = cleanQuestion;
    let toolRounds = 0;
    let hadToolError = false;
    const usedTools = [];

    while (true) {
        const result = await chat.sendMessage(nextMessage);
        const functionCalls = extractFunctionCalls(result);

        if (functionCalls.length === 0) {
            if (hadToolError) {
                return {
                    answer: SAFE_TOOL_ERROR_ANSWER,
                    toolRounds,
                    usedTools
                };
            }

            if (usedTools.length === 0 && isPersonalDataQuestion(cleanQuestion)) {
                return {
                    answer: SAFE_PERSONAL_DATA_ANSWER,
                    toolRounds,
                    usedTools
                };
            }

            const answer = extractResponseText(result);
            return {
                answer: answer || SAFE_EMPTY_RESPONSE_ANSWER,
                toolRounds,
                usedTools
            };
        }

        if (toolRounds >= roundLimit) {
            return {
                answer: SAFE_MAX_ROUNDS_ANSWER,
                toolRounds,
                usedTools,
                maxToolRoundsReached: true
            };
        }

        toolRounds += 1;
        const execution = await executeFunctionCalls({
            functionCalls,
            toolRegistry,
            context
        });

        hadToolError = hadToolError || execution.hadToolError;
        usedTools.push(...execution.usedTools);
        nextMessage = execution.parts;
    }
}

module.exports = {
    AiInputError,
    MAX_AI_HISTORY_MESSAGES,
    MAX_AI_HISTORY_TEXT_LENGTH,
    MAX_AI_QUESTION_LENGTH,
    MAX_TOOL_ROUNDS,
    SAFE_EMPTY_RESPONSE_ANSWER,
    SAFE_MAX_ROUNDS_ANSWER,
    SAFE_PERSONAL_DATA_ANSWER,
    SAFE_TOOL_ERROR_ANSWER,
    extractFunctionCalls,
    extractResponseText,
    getFunctionCallId,
    isPersonalDataQuestion,
    normalizeConversationHistory,
    normalizeQuestion,
    runFunctionCallingLoop
};
