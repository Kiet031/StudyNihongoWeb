const test = require('node:test');
const assert = require('node:assert/strict');
const {
    ArrangementState,
    segmentGraphemes,
    generateDistractorValues
} = require('../public/FlashCard/arrangement.js');

const stableOptions = { random: () => 0.42, idPrefix: 'test' };

test('segments Japanese text by Unicode grapheme rather than UTF-16 code units', () => {
    assert.deepEqual(segmentGraphemes('です'), ['で', 'す']);
    assert.deepEqual(segmentGraphemes('太陽'), ['太', '陽']);
    assert.deepEqual(segmentGraphemes('きょう'), ['き', 'ょ', 'う']);
});

test('creates an independently addressable token for every duplicated character', () => {
    const state = new ArrangementState('ここ', stableOptions);
    assert.equal(state.originalTokens.length, 2);
    assert.notEqual(state.originalTokens[0].id, state.originalTokens[1].id);
    assert.equal(state.originalTokens[0].value, state.originalTokens[1].value);
    assert.equal(state.hasAllOriginalTokens(), true);
});

test('selecting and returning a tile preserves the original shuffled bank order', () => {
    const state = new ArrangementState('太陽光', stableOptions);
    const initialOrder = state.availableTokens.map(token => token.id);
    const selectedId = initialOrder[1];

    assert.equal(state.select(selectedId), true);
    assert.equal(state.availableTokens.some(token => token.id === selectedId), false);
    assert.equal(state.returnToBank(selectedId), true);
    assert.deepEqual(state.availableTokens.map(token => token.id), initialOrder);
    assert.equal(state.hasAllOriginalTokens(), true);
});

test('selected tiles compose the answer and can be reordered without losing tokens', () => {
    const state = new ArrangementState('今日', stableOptions);
    const byCharacter = value => state.availableTokens.find(token => token.value === value).id;

    state.select(byCharacter('日'));
    state.select(byCharacter('今'));
    assert.equal(state.answer, '日今');
    state.move(state.selectedTokens[1].id, 0);

    assert.equal(state.answer, '今日');
    assert.equal(state.hasAllOriginalTokens(), true);
    assert.equal(state.hasUserInteracted, true);
    assert.equal(state.isInstructionVisible, false);
});

test('drag state reorders only on finish and cancels safely', () => {
    const state = new ArrangementState('です', stableOptions);
    const ids = state.availableTokens.map(token => token.id);
    ids.forEach(id => state.select(id));
    const firstId = state.selectedTokens[0].id;

    state.startDrag(firstId);
    state.setDropIndex(1);
    state.finishDrag();
    assert.equal(state.selectedTokens[1].id, firstId);

    state.startDrag(firstId);
    state.cancelDrag();
    assert.equal(state.draggedTokenId, null);
    assert.equal(state.currentDropIndex, null);
    assert.equal(state.hasAllOriginalTokens(), true);
});

test('a cancelled provisional drag preserves the exact answer order and all token ownership', () => {
    const state = new ArrangementState('今日', {
        ...stableOptions,
        distractorValues: ['語', '学', '校', '本']
    });
    const selectedIds = state.availableTokens.slice(0, 4).map(token => token.id);
    selectedIds.forEach(id => state.select(id));
    const beforeDrag = state.selectedTokens.map(token => token.id);

    state.startDrag(beforeDrag[0]);
    state.setDropIndex(3);
    // The visual placeholder may move, but the state is only committed on finish.
    assert.deepEqual(state.selectedTokens.map(token => token.id), beforeDrag);
    state.cancelDrag();

    assert.deepEqual(state.selectedTokens.map(token => token.id), beforeDrag);
    assert.equal(state.hasAllTokens(), true);
});

test('a completed drag commits the exact provisional index without duplicating a token', () => {
    const state = new ArrangementState('今日', {
        ...stableOptions,
        distractorValues: ['語', '学', '校', '本']
    });
    const selectedIds = state.availableTokens.slice(0, 4).map(token => token.id);
    selectedIds.forEach(id => state.select(id));
    const movedId = state.selectedTokens[0].id;

    state.startDrag(movedId);
    state.setDropIndex(3);
    state.finishDrag();

    assert.equal(state.selectedTokens[3].id, movedId);
    assert.equal(new Set([...state.availableTokens, ...state.selectedTokens].map(token => token.id)).size, state.allTokens.length);
    assert.equal(state.hasAllTokens(), true);
});

test('answer status stays explicit and separate from token ownership', () => {
    const state = new ArrangementState('学ぶ', stableOptions);
    state.setAnswerStatus('incorrect');
    assert.equal(state.answerStatus, 'incorrect');
    assert.equal(state.hasAllOriginalTokens(), true);
});

test('instruction visibility is session-controlled and disappears after interaction', () => {
    const firstQuestion = new ArrangementState('学ぶ', stableOptions);
    assert.equal(firstQuestion.isInstructionVisible, true);
    firstQuestion.select(firstQuestion.availableTokens[0].id);
    assert.equal(firstQuestion.isInstructionVisible, false);

    const laterQuestion = new ArrangementState('読む', {
        ...stableOptions,
        isInstructionVisible: false
    });
    assert.equal(laterQuestion.isInstructionVisible, false);
});

test('generates exactly twice as many distractor tiles from other flashcard terms', () => {
    const distractors = generateDistractorValues('太陽', ['日本語', '学校'], () => 0.25);
    assert.equal(distractors.length, 4);
    assert.equal(distractors.every(value => ['日', '本', '語', '学', '校'].includes(value)), true);
});

test('distractor tiles have unique identities and cannot displace correct token ownership', () => {
    const state = new ArrangementState('今日', {
        ...stableOptions,
        distractorValues: ['語', '学', '校', '本']
    });
    assert.equal(state.distractorTokens.length, state.originalTokens.length * 2);
    assert.equal(state.availableTokens.length, 6);
    assert.equal(new Set(state.allTokens.map(token => token.id)).size, 6);

    const distractor = state.distractorTokens[0];
    state.select(distractor.id);
    assert.equal(state.answer, distractor.value);
    assert.equal(state.hasAllOriginalTokens(), true);
    assert.equal(state.hasAllTokens(), true);
});
