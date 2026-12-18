const { ExamError } = require('./jlptExamMedia');

const levels = /^N[1-5]$/;
const sessionPattern = /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/;

function publicExam({ id, title, level, revision, examSession, questionCount, document }) {
    const media = figure => figure && { assetId: figure.assetId, width: figure.width, height: figure.height, alt: figure.alt };
    const passages = document.passages.map(passage => ({
        id: passage.id, text: passage.text,
        blocks: passage.blocks?.map(block => block.kind === 'table'
            ? { kind: 'table', headers: block.headers, rows: block.rows }
            : { kind: 'text', text: block.text, underlines: block.underlines }),
        figures: passage.figures?.map(media)
    }));
    const records = document.records.map(record => ({
        id: record.id, section: record.section, group: record.group, number: record.number,
        prompt: record.prompt, promptUnderlines: record.promptUnderlines, promptBold: record.promptBold, passageId: record.passageId,
        figure: media(record.figure), choiceFigure: media(record.choiceFigure), requiresAudio: Boolean(record.requiresAudio),
        audio: record.audio?.assetId,
        choices: record.choices.map(choice => ({
            id: choice.id, text: choice.text, underlines: choice.underlines, bold: choice.bold,
            presentation: choice.presentation, figure: media(choice.figure)
        }))
    }));
    return { id, title, level, revision, examSession, questionCount, passages, records,
        listeningAudio: document.listeningAudio?.assetId };
}

function gradeExam(exam, { revision, answers } = {}) {
    if (revision !== exam.revision) throw new ExamError(409, 'Đề vừa được cập nhật. Hãy mở lại để làm phiên bản mới.');
    if (!Array.isArray(answers) || !answers.length || answers.length > exam.document.records.length) {
        throw new ExamError(400, 'Danh sách câu trả lời không hợp lệ.');
    }
    const questions = new Map(exam.document.records.map(record => [record.id, record]));
    const submitted = new Set();
    const results = answers.map(answer => {
        const question = questions.get(answer?.id);
        if (!question || submitted.has(answer.id) || (answer.choice !== null &&
                !question.choices.some(choice => choice.id === answer.choice))) {
            throw new ExamError(400, 'Có câu trả lời không thuộc đề hoặc đã gửi trùng.');
        }
        submitted.add(answer.id);
        const correctChoice = question.correctChoice ?? null;
        // The explanation gives the answer away, so it is sent only for a question that was just answered and graded.
        return { id: answer.id, choice: answer.choice, correctChoice, correct: correctChoice === null ? null : answer.choice === correctChoice,
            ...(question.explanation?.trim() ? { explanation: question.explanation } : {}) };
    });
    return { results, correct: results.filter(result => result.correct === true).length,
        gradable: results.filter(result => result.correct !== null).length };
}

module.exports = { levels, sessionPattern, publicExam, gradeExam };
