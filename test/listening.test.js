const test = require('node:test');
const assert = require('node:assert/strict');
const { ListeningMode, ListeningSession, TYPE_AUDIO_TO_MEANING, TYPE_MEANING_TO_AUDIO } = require('../public/FlashCard/listening.js');

const cards = [
    { id: 1, frontHTML: '猫', backHTML: 'con mèo' },
    { id: 2, frontHTML: '犬', backHTML: 'con chó' },
    { id: 3, frontHTML: '鳥', backHTML: 'con chim' },
    { id: 4, frontHTML: '魚', backHTML: 'con cá' },
    { id: 5, frontHTML: '花', backHTML: 'bông hoa' }
];

test('creates balanced listening structures with one correct answer and three unique distractors', () => {
    const session = new ListeningSession(cards);
    const questions = session.buildQuestions();
    assert.equal(questions.length, cards.length);
    assert.ok(questions.some(question => question.type === TYPE_AUDIO_TO_MEANING));
    assert.ok(questions.some(question => question.type === TYPE_MEANING_TO_AUDIO));
    questions.forEach(question => {
        assert.equal(question.choices.length, 4);
        assert.equal(question.choices.filter(choice => choice.id === question.card.id).length, 1);
        const compared = question.choices.map(choice => question.type === TYPE_AUDIO_TO_MEANING ? choice.meaning : choice.term);
        assert.equal(new Set(compared).size, 4);
    });
});

test('rejects decks that cannot provide four distinct answer choices', () => {
    const session = new ListeningSession([
        { id: 1, frontHTML: 'same', backHTML: 'same' },
        { id: 2, frontHTML: 'same', backHTML: 'same' },
        { id: 3, frontHTML: 'same', backHTML: 'same' },
        { id: 4, frontHTML: 'same', backHTML: 'same' }
    ]);
    assert.equal(session.isReady(), true);
    assert.deepEqual(session.buildQuestions(), []);
});

test('a retry session can contain only incorrect cards while retaining deck distractors', () => {
    const session = new ListeningSession(cards, [3]);
    const questions = session.buildQuestions();
    assert.equal(questions.length, 1);
    assert.equal(questions[0].card.id, 3);
    assert.equal(questions[0].choices.length, 4);
});

test('audio question accepts only its first immediate answer submission', () => {
    const session = new ListeningSession(cards);
    const [question] = session.buildQuestions();
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { session, index: 0, correct: 0, incorrect: [], persistCalls: 0, stopSpeech() {}, renderQuestion() {}, persist() { this.persistCalls += 1; } });
    context.grade(question.card.id);
    context.grade(question.choices.find(choice => choice.id !== question.card.id).id);
    assert.equal(question.submitted, true);
    assert.equal(question.isCorrect, true);
    assert.equal(context.correct, 1);
    assert.equal(context.persistCalls, 1);
});

test('audio-question markup has no confirmation action before or after immediate grading', () => {
    const session = new ListeningSession(cards);
    const [question] = session.buildQuestions();
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { session: { questions: [question] }, index: 0, escape: value => String(value), escapeAttribute: value => String(value), feedbackMarkup: () => 'NEXT', nextMarkup: () => 'NEXT' });
    assert.equal(context.questionMarkup().includes('data-listening-confirm'), false);
    question.submitted = true;
    assert.equal(context.questionMarkup().includes('data-listening-confirm'), false);
    assert.ok(context.questionMarkup().includes('NEXT'));
});

test('correct feedback auto-advances while incorrect feedback keeps a manual next action', () => {
    const session = new ListeningSession(cards);
    const [question] = session.buildQuestions();
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { session: { questions: [question] }, index: 0, escape: value => String(value), escapeAttribute: value => String(value), nextMarkup: () => 'NEXT' });
    question.submitted = true;
    question.selectedId = question.card.id;
    question.isCorrect = true;
    assert.ok(context.feedbackMarkup(question).includes('listening-auto-advance-track'));
    assert.equal(context.feedbackMarkup(question).includes('NEXT'), false);
    question.isCorrect = false;
    assert.equal(context.feedbackMarkup(question).includes('listening-auto-advance-track'), false);
    assert.ok(context.feedbackMarkup(question).includes('NEXT'));
});

test('correct auto-advance ignores a stale question and advances its current question once', () => {
    const session = new ListeningSession(cards);
    const [question] = session.buildQuestions();
    question.submitted = true;
    question.isCorrect = true;
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { session: { questions: [question] }, index: 0, destroyed: false, correctAdvanceTimeout: null, nextCalls: 0, next() { this.nextCalls += 1; } });
    const originalSetTimeout = global.setTimeout;
    let callback;
    global.setTimeout = (handler) => { callback = handler; return 1; };
    try {
        context.scheduleCorrectAdvance(question.id);
        callback();
        assert.equal(context.nextCalls, 1);
        context.nextCalls = 0;
        context.scheduleCorrectAdvance('stale-question');
        callback();
        assert.equal(context.nextCalls, 0);
    } finally {
        global.setTimeout = originalSetTimeout;
    }
});

test('audio candidate selection does not grade and latest candidate remains selected', () => {
    const session = new ListeningSession(cards);
    const question = session.buildQuestions().find(item => item.type === TYPE_MEANING_TO_AUDIO);
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { session: { questions: [question] }, index: 0, renderQuestion() {}, speakCalls: [], speak(term) { this.speakCalls.push(term); } });
    context.selectAudio(question.choices[0].id);
    context.selectAudio(question.choices[2].id);
    assert.equal(question.submitted, false);
    assert.equal(question.selectedId, question.choices[2].id);
    assert.equal(context.speakCalls.length, 2);
});

test('next cannot advance before grading and advances exactly once after grading', () => {
    const session = new ListeningSession(cards);
    session.buildQuestions();
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { session, index: 0, stopSpeech() {}, renderCalls: 0, render() { this.renderCalls += 1; } });
    context.next();
    assert.equal(context.index, 0);
    session.questions[0].submitted = true;
    context.next();
    assert.equal(context.index, 1);
    assert.equal(context.renderCalls, 1);
});

test('TTS startup failure leaves the question session usable', () => {
    global.window = { speakText() { return null; } };
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { speechVersion: 0, destroyed: false, setPlayingCalls: [], messages: [], setPlaying(owner, playing) { this.setPlayingCalls.push([owner, playing]); }, announce(message) { this.messages.push(message); }, stopSpeech() { this.speechVersion += 1; } });
    assert.equal(context.speak('猫', 'question'), false);
    assert.deepEqual(context.setPlayingCalls, [['question', true], ['question', false]]);
    assert.equal(context.messages.length, 1);
    delete global.window;
});

test('shared TTS receives card Japanese text and ignores stale callbacks', () => {
    let callbacks;
    global.window = { speakText(text, lang, lifecycle) { callbacks = lifecycle; assert.equal(text, '猫'); assert.equal(lang, 'ja-JP'); return {}; } };
    const context = Object.create(ListeningMode.prototype);
    Object.assign(context, { speechVersion: 0, destroyed: false, setPlayingCalls: [], setPlaying(owner, playing) { this.setPlayingCalls.push([owner, playing]); }, announce() {}, stopSpeech() { this.speechVersion += 1; } });
    assert.equal(context.speak('猫', 'question'), true);
    context.speechVersion += 1;
    callbacks.onend();
    assert.deepEqual(context.setPlayingCalls, [['question', true]]);
    delete global.window;
});

test('uses the existing correct and incorrect feedback sound assets', () => {
    const originalAudio = global.Audio;
    const sources = [];
    global.Audio = class {
        constructor(source) { this.source = source; this.currentTime = 0; sources.push(source); }
        play() { return Promise.resolve(); }
        pause() {}
    };
    try {
        const context = Object.create(ListeningMode.prototype);
        context.feedbackAudio = null;
        context.playFeedbackSound(true);
        context.playFeedbackSound(false);
        assert.deepEqual(sources, ['/sounds/tich_done.mp3', '/sounds/fail.mp3']);
    } finally {
        global.Audio = originalAudio;
    }
});
