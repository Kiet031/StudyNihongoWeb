const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAiOrchestrator } = require('../services/aiOrchestrator');
const { answerSiteHelp, GUIDES, PAGE_KEYS } = require('../services/aiSiteGuide');
const { classifyQuestion } = require('../services/aiIntentRouter');
const { parseSemanticPlan } = require('../services/aiSemanticPlanner');
const { AI_SENSEI_SYSTEM_PROMPT } = require('../services/geminiAiSenseiService');
const { isMultipleChoiceRequest, hasValidMultipleChoiceShape, normalizeLearningMarkup, getCuratedExercise } = require('../services/aiLearningQuality');

function makeOrchestrator() {
    let modelCalls = 0;
    let readCalls = 0;
    return {
        get modelCalls() { return modelCalls; },
        get readCalls() { return readCalls; },
        ask: createAiOrchestrator({
            generateAnswer: async () => { modelCalls += 1; return { answer: 'Ví dụ học tập.' }; },
            planQuestion: async () => { throw new Error('No external classifier required for these known routes'); },
            toolRegistryFactory: () => ({
                has: () => false,
                execute: async () => { readCalls += 1; throw new Error('Unexpected personal read'); }
            })
        }).askSensei
    };
}

test('H01 and H02 return verified page guides without model or database calls', async () => {
    const harness = makeOrchestrator();
    const importGuide = await harness.ask({ userId: 7, question: 'Cách nhập Excel để tạo bộ thẻ?' });
    assert.equal(importGuide.intent, 'site_help');
    assert.equal(importGuide.dataStatus, 'ok');
    assert.deepEqual(importGuide.sources.map((source) => source.url), ['/FlashCard/creator.html']);
    assert.match(importGuide.answer, /Ghép cột dữ liệu tương ứng/);
    assert.match(importGuide.answer, /Tiếp tục xử lý/);

    const listeningGuide = await harness.ask({ userId: 7, question: 'Tôi luyện nghe ở đâu?' });
    assert.equal(listeningGuide.dataStatus, 'ok');
    assert.deepEqual(listeningGuide.sources.map((source) => source.url), ['/FlashCard/flashcard.html']);
    assert.match(listeningGuide.answer, /ít nhất \*\*4 thẻ/);
    assert.equal(harness.modelCalls, 0);
    assert.equal(harness.readCalls, 0);
});

test('H03 only gives a page-specific button location with verified context', async () => {
    const harness = makeOrchestrator();
    const question = 'Nút xóa bộ thẻ ở trang này nằm đâu?';
    const missing = await harness.ask({ userId: 7, question });
    assert.equal(missing.dataStatus, 'unavailable');
    assert.deepEqual(missing.sources, []);

    const chatPage = await harness.ask({ userId: 7, question, pageKey: 'ai_chat' });
    assert.equal(chatPage.dataStatus, 'unavailable');
    const trustedPage = await harness.ask({ userId: 7, question, pageKey: 'flashcards' });
    assert.equal(trustedPage.dataStatus, 'ok');
    assert.match(trustedPage.answer, /hình bánh răng/);
    assert.equal(trustedPage.sources[0].pageKey, 'flashcards');
    const untrustedPage = await harness.ask({ userId: 7, question, pageKey: 'https://outside.invalid/flashcards' });
    assert.equal(untrustedPage.dataStatus, 'unavailable');
    assert.equal(harness.modelCalls, 0);
    assert.equal(harness.readCalls, 0);
});

test('server guide topics are finite; unknown help and write requests stay safe', async () => {
    const unknown = answerSiteHelp({ question: 'Cách đổi ảnh đại diện ở trang này?', pageKey: 'ai_chat', requestId: 'test' });
    assert.equal(unknown.dataStatus, 'unavailable');
    assert.deepEqual(unknown.sources, []);
    const hinted = answerSiteHelp({ question: 'Tôi muốn nghe âm để chọn đáp án ở đâu?', guideTopic: 'listening', requestId: 'test' });
    assert.equal(hinted.dataStatus, 'ok');
    assert.equal(hinted.sources[0].url, PAGE_KEYS.flashcards);
    const invalidHint = answerSiteHelp({ question: 'Chỉ tôi tính năng lạ', guideTopic: 'https://outside.invalid', requestId: 'test' });
    assert.equal(invalidHint.dataStatus, 'unavailable');

    const harness = makeOrchestrator();
    const action = await harness.ask({ userId: 7, question: 'Tạo thư mục N5 giúp tôi.' });
    assert.equal(action.intent, 'action_request');
    assert.equal(action.dataStatus, 'not_required');
    assert.equal(harness.readCalls, 0);
});

test('semantic site help may select only a catalog topic, never a URL', () => {
    const question = 'Tôi muốn nghe âm để chọn đáp án ở đâu?';
    const base = { intent: 'site_help', readKinds: [], dictionaryQuery: '', guideTopic: 'listening', owner: 'none', needsClarification: false };
    assert.deepEqual(parseSemanticPlan(base, question), { intent: 'site_help', guideTopic: 'listening' });
    assert.equal(parseSemanticPlan({ ...base, guideTopic: 'https://outside.invalid' }, question), null);
    assert.equal(parseSemanticPlan({ ...base, url: 'https://outside.invalid' }, question), null);
    assert.equal(parseSemanticPlan({ ...base, readKinds: ['search_history'] }, question), null);
});

test('catalog navigation and control names remain present in website source', () => {
    const source = (file) => fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8');
    const creator = source('FlashCard/creator.html');
    const flashcards = source('FlashCard/flashcard.html');
    const listening = source('FlashCard/listening.js');
    const sidebar = source('Global/global-utils.js');
    const home = source('index.html');
    for (const token of ['Tải tập tin (Excel/CSV/TXT)', 'excel-file-input', 'Ghép cột dữ liệu tương ứng', 'btn-confirm-mapping', 'btn-submit-merge', 'btn-submit-split']) {
        assert.ok(creator.includes(token), token);
    }
    for (const token of ['creator.html', 'tab-listening', 'tab-learn', 'btn-delete-deck', 'Trắc nghiệm', 'Tự luận']) {
        assert.ok(flashcards.includes(token), token);
    }
    assert.match(listening, /this\.cards\.length >= 4/);
    assert.match(sidebar, /btn-sidebar-create-folder/);
    assert.match(home, /Nhập từ cần tra cứu/);
    assert.deepEqual(Object.keys(GUIDES).sort(), ['add_set_to_folder', 'create_folder', 'create_set', 'delete_folder', 'delete_set', 'dictionary', 'import_file', 'listening', 'rename_folder', 'study_modes'].sort());
});

test('study requests remain general learning; prompt supports exercises and correction without claiming saved progress', () => {
    for (const question of ['Giải thích ngữ pháp ～ている và cho 2 ví dụ.', 'Cho tôi 3 bài tập N5 về trợ từ は và が.', 'Chấm đáp án của tôi: 1A 2B.']) {
        assert.equal(classifyQuestion(question).intent, 'general_learning', question);
    }
    assert.equal(classifyQuestion('1A, 2B').routeHint, 'clear_learning');
    assert.match(AI_SENSEI_SYSTEM_PROMPT, /chưa tiết lộ đáp án ngay/);
    assert.match(AI_SENSEI_SYSTEM_PROMPT, /không khẳng định đã lưu điểm hay tiến độ/);
    assert.match(AI_SENSEI_SYSTEM_PROMPT, /đúng một đáp án tốt nhất/);
    assert.match(AI_SENSEI_SYSTEM_PROMPT, /dạng lịch sự là ～ています/);
});

test('multiple-choice quality gate rejects romanized or misplaced blanks', () => {
    const question = 'Cho tôi 2 câu trắc nghiệm N5 về は và が.';
    const valid = 'Câu 1:\nきょうは雨（　）ふっています。\nA. は\nB. が\n\nCâu 2:\nだれ（　）来ましたか。\nA. は\nB. が';
    assert.equal(isMultipleChoiceRequest(question), true);
    assert.equal(hasValidMultipleChoiceShape(valid, question), true);
    assert.equal(hasValidMultipleChoiceShape(valid.replaceAll('A.', '1.').replaceAll('B.', '2.'), question), true);
    assert.equal(hasValidMultipleChoiceShape(valid.replace('きょうは雨', 'Kyō wa ame'), question), false);
    assert.equal(hasValidMultipleChoiceShape(valid.replace('きょうは雨（　）', 'あそこに本があります。 _______ 本'), question), false);
    assert.equal(hasValidMultipleChoiceShape(valid.replace('Câu 2:', 'Bài 2:'), question), false);
    assert.equal(normalizeLearningMarkup('[日本語](#fg "にほんご")を勉強します。'), '日本語（にほんご）を勉強します。');
});

test('vetted は/が practice returns two clear questions without website or model calls', async () => {
    const question = 'Cho tôi 2 câu trắc nghiệm N5 về trợ từ は và が, chưa cho đáp án.';
    const exercise = getCuratedExercise(question);
    assert.ok(exercise);
    assert.equal(hasValidMultipleChoiceShape(exercise, question), true);
    assert.doesNotMatch(exercise, /đáp án\s*(?:đúng|là|:)/iu);
    const harness = makeOrchestrator();
    const result = await harness.ask({ userId: 7, question });
    assert.equal(result.intent, 'general_learning');
    assert.equal(result.dataStatus, 'not_required');
    assert.deepEqual(result.sources, []);
    assert.equal(result.answer, exercise);
    assert.equal(harness.modelCalls, 0);
    assert.equal(harness.readCalls, 0);
});
