const { normalizeForRouting } = require('./aiIntentRouter');

const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const BLANK = /_{2,}|[（(][\s\u3000]{1,}[）)]/u;

function isMultipleChoiceRequest(question) {
    return /\b(trac nghiem|quiz|chon dap an)\b/u.test(normalizeForRouting(question));
}

function requestedQuestionCount(question) {
    const match = normalizeForRouting(question).match(/\b(\d{1,2})\s*cau\b/u);
    return match ? Math.min(Number(match[1]), 10) : null;
}

function hasValidMultipleChoiceShape(answer, question) {
    if (typeof answer !== 'string' || !answer.trim()) return false;
    const markers = [...answer.matchAll(/\bCâu\s+\d+[^\n:]{0,60}:/giu)];
    const expected = requestedQuestionCount(question);
    if (!markers.length || (expected && markers.length !== expected)) return false;

    for (let index = 0; index < markers.length; index += 1) {
        const start = markers[index].index + markers[index][0].length;
        const end = index + 1 < markers.length ? markers[index + 1].index : answer.length;
        const block = answer.slice(start, end);
        const stemLine = block.split(/\r?\n/u).find((line) => BLANK.test(line));
        if (!stemLine) return false;
        const blankIndex = stemLine.search(BLANK);
        const beforeBlank = stemLine.slice(0, blankIndex).split(/[。！？.!?]/u).at(-1);
        if (!JAPANESE.test(beforeBlank)) return false;
        if ((block.match(/^\s*\*?\s*(?:[A-D]|[1-4])[.)]\s+/gmu) || []).length < 2) return false;
    }
    return true;
}

function normalizeLearningMarkup(answer) {
    return String(answer ?? '').replace(/\[([^\]\n]+)\]\(#fg\s+"([^"\n]+)"\)/gu, '$1（$2）');
}

function getCuratedExercise(question) {
    if (!isMultipleChoiceRequest(question) || requestedQuestionCount(question) !== 2
        || !String(question).includes('は') || !String(question).includes('が')) return null;
    const folded = normalizeForRouting(question);
    if (/\b(kem dap an|cho dap an|co dap an|giai ngay)\b/u.test(folded)
        && !/\b(chua|khong|dung)\b/u.test(folded)) return null;
    return '**Ôn trợ từ は và が — 2 câu trắc nghiệm N5**\n\n'
        + '**Câu 1 — tự giới thiệu:**\nはじめまして。私（　）学生です。\n'
        + 'A. は\nB. が\nC. を\nD. に\n\n'
        + '**Câu 2 — trả lời câu hỏi “Ai?”:**\nA: だれが来ましたか。\nB: 田中さん（　）来ました。\n'
        + 'A. は\nB. が\nC. を\nD. で\n\n'
        + 'Bạn trả lời theo mẫu `1A, 2B`; Sensei sẽ giải thích từng câu sau khi bạn gửi đáp án.';
}

module.exports = { isMultipleChoiceRequest, hasValidMultipleChoiceShape, normalizeLearningMarkup, getCuratedExercise };
