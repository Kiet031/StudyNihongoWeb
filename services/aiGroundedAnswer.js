const SOURCE_LABELS = Object.freeze({
    get_my_search_history: { kind: 'my_search_history', label: 'Lịch sử tra cứu của bạn' },
    get_my_learning_summary: { kind: 'my_learning_summary', label: 'Bộ thẻ của bạn' },
    list_my_flashcard_sets: { kind: 'my_flashcard_sets', label: 'Bộ thẻ của bạn' },
    get_my_folder_summary: { kind: 'my_folder_summary', label: 'Thư mục của bạn' },
    lookup_dictionary: { kind: 'dictionary', label: 'Từ điển Nihongo' }
});

const UNAVAILABLE_ANSWER = 'Sensei chưa xem được thông tin bạn hỏi. Bạn thử lại sau một chút nhé.';

function displayDate(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Ho_Chi_Minh'
    }).format(date);
}

function text(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function nonnegativeNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
}

function summarizeHistory(result) {
    if (!Array.isArray(result?.items)) return null;
    if (result.items.length === 0) {
        return { status: 'empty', answer: 'Sensei chưa thấy từ nào trong lịch sử tra cứu của bạn. Những lần tra không được lưu sẽ không hiện ở đây.' };
    }
    const valid = result.items.filter((item) => text(item?.searchKey));
    const first = valid[0];
    if (!first) return { status: 'incomplete', answer: 'Sensei thấy lịch sử tra cứu của bạn, nhưng không đọc được tên các từ đã tra.' };
    const date = displayDate(first.lastSearched);
    const names = valid.slice(0, 10).map((item) => text(item.searchKey));
    const incomplete = valid.length !== result.items.length || !date;
    return {
        status: incomplete ? 'incomplete' : 'ok',
        answer: [
            `Đây là ${names.length} từ bạn tra gần đây, theo lịch sử đã lưu: ${names.join(', ')}.`,
            valid[0] !== result.items[0]
                ? 'Mục mới nhất bị thiếu tên, nên Sensei chưa biết chính xác từ bạn tra cuối cùng.'
                : date ? `Bạn tra “${names[0]}” gần nhất, lúc ${date}.` : 'Sensei chưa thấy thời gian tra của từ mới nhất.',
            valid.length !== result.items.length && valid[0] === result.items[0] ? 'Một vài mục bị thiếu tên nên chưa hiện trong danh sách.' : ''
        ].filter(Boolean).join('\n\n')
    };
}

function summarizeLearning(result) {
    const sets = nonnegativeNumber(result?.totalSets);
    const cards = nonnegativeNumber(result?.totalCards);
    if (sets === null || cards === null) return null;
    return {
        status: sets === 0 ? 'empty' : 'ok',
        answer: sets === 0 ? 'Bạn chưa có bộ thẻ nào. Bạn có thể nhờ Sensei làm một bộ theo chủ đề bạn thích.' : `Bạn có ${sets} bộ thẻ, với tổng cộng ${cards} thẻ.`
    };
}

function summarizeSets(result) {
    if (!Array.isArray(result?.items)) return null;
    if (result.items.length === 0) return { status: 'empty', answer: 'Sensei chưa thấy bộ thẻ nào trong danh sách của bạn.' };
    const named = result.items.filter((item) => text(item?.title));
    if (named.length === 0) return { status: 'incomplete', answer: 'Bạn có bộ thẻ, nhưng Sensei chưa đọc được tên các bộ.' };
    const titles = named.slice(0, 20).map((item) => text(item.title));
    const status = named.length === result.items.length ? 'ok' : 'incomplete';
    return {
        status,
        answer: `Đây là ${titles.length} bộ thẻ của bạn, xếp theo ngày tạo, bộ mới nhất ở đầu: ${titles.join(', ')}.${status === 'incomplete' ? ' Một vài bộ bị thiếu tên nên chưa hiện ở đây.' : ''}`
    };
}

function summarizeFolders(result) {
    if (!Array.isArray(result?.items)) return null;
    if (result.items.length === 0) return { status: 'empty', answer: 'Sensei chưa thấy thư mục nào của bạn.' };
    const named = result.items.filter((item) => text(item?.name) && nonnegativeNumber(item?.totalSets) !== null);
    if (named.length === 0) return { status: 'incomplete', answer: 'Bạn có thư mục, nhưng Sensei chưa xem được tên hoặc số bộ thẻ bên trong.' };
    const details = named.map((item) => `- ${text(item.name)} có ${Number(item.totalSets)} bộ.`).join('\n');
    return {
        status: named.length === result.items.length ? 'ok' : 'incomplete',
        answer: `Đây là số bộ thẻ trong từng thư mục của bạn:\n\n${details}\n\nMột bộ thẻ có thể nằm trong nhiều thư mục.${named.length !== result.items.length ? ' Sensei chỉ liệt kê những thư mục có đủ tên và số bộ.' : ''}`
    };
}

function summarizeDictionary(result) {
    if (typeof result?.found !== 'boolean') return null;
    if (!result.found) {
        return { status: 'empty', answer: `Sensei không tìm thấy “${text(result.query)}” trong từ điển Nihongo. Bạn thử kiểm tra lại cách viết nhé.` };
    }
    const entry = result.entry;
    if (!entry || typeof entry !== 'object') return null;
    const parts = [];
    if (text(entry.word)) parts.push(`Từ: ${text(entry.word)}.`);
    if (text(entry.reading)) parts.push(`Cách đọc: ${text(entry.reading)}.`);
    if (text(entry.meaningVi)) parts.push(`Nghĩa tiếng Việt: ${text(entry.meaningVi)}.`);
    if (text(entry.hanTu)) parts.push(`Hán Việt: ${text(entry.hanTu)}.`);
    if (text(entry.partOfSpeech)) parts.push(`Từ loại: ${text(entry.partOfSpeech)}.`);
    if (text(entry.jlptLevel)) parts.push(`Trình độ JLPT: ${text(entry.jlptLevel)}.`);
    if (text(entry.examplesJa)) parts.push(`Ví dụ tiếng Nhật: ${text(entry.examplesJa)}.`);
    if (text(entry.examplesVi)) parts.push(`Dịch ví dụ: ${text(entry.examplesVi)}.`);
    if (parts.length === 0) return { status: 'incomplete', answer: 'Sensei tìm thấy từ này, nhưng từ điển chưa có thông tin để giải thích.' };
    const fieldNames = { reading: 'cách đọc', meaningVi: 'nghĩa tiếng Việt', hanTu: 'âm Hán Việt', partOfSpeech: 'từ loại', jlptLevel: 'trình độ JLPT', examplesJa: 'ví dụ tiếng Nhật', examplesVi: 'bản dịch ví dụ' };
    const missing = Array.isArray(result.missingFields)
        ? result.missingFields.filter((field) => Object.hasOwn(fieldNames, field)).map((field) => fieldNames[field]) : [];
    if (result.match === 'partial') parts.unshift('Sensei tìm thấy một từ gần giống với từ bạn nhập.');
    if (!result.complete) parts.push(missing.length ? `Từ điển chưa có ${missing.join(', ')} cho từ này.` : 'Từ điển chưa có đủ thông tin về từ này.');
    return { status: result.complete ? 'ok' : 'incomplete', answer: parts.join('\n\n') };
}

const SUMMARIZERS = Object.freeze({
    get_my_search_history: summarizeHistory,
    get_my_learning_summary: summarizeLearning,
    list_my_flashcard_sets: summarizeSets,
    get_my_folder_summary: summarizeFolders,
    lookup_dictionary: summarizeDictionary
});

async function answerFromCurrentReads({ plan, registry, userId, requestId }) {
    const parts = [];
    const sources = [];
    for (const tool of plan.requiredTools || []) {
        const summarize = SUMMARIZERS[tool.name];
        if (!summarize || !registry?.has?.(tool.name)) {
            return { answer: UNAVAILABLE_ANSWER, intent: plan.intent, dataStatus: 'unavailable', sources: [], requestId };
        }
        let read;
        try {
            read = await registry.execute({ name: tool.name, args: tool.args, context: { userId, requestId } });
        } catch {
            return { answer: UNAVAILABLE_ANSWER, intent: plan.intent, dataStatus: 'unavailable', sources: [], requestId };
        }
        const summary = summarize(read);
        if (!summary) return { answer: UNAVAILABLE_ANSWER, intent: plan.intent, dataStatus: 'unavailable', sources: [], requestId };
        parts.push(summary);
        sources.push(SOURCE_LABELS[tool.name]);
    }
    if (parts.length === 0) return { answer: UNAVAILABLE_ANSWER, intent: plan.intent, dataStatus: 'unavailable', sources: [], requestId };
    const dataStatus = parts.some((part) => part.status === 'incomplete') ? 'incomplete'
        : parts.every((part) => part.status === 'empty') ? 'empty' : 'ok';
    return { answer: parts.map((part) => part.answer).join('\n\n'), intent: plan.intent, dataStatus, sources, requestId };
}

module.exports = { SOURCE_LABELS, UNAVAILABLE_ANSWER, displayDate, answerFromCurrentReads };
