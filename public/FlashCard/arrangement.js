/*
 * Pure state for the Smart Learn Japanese character-arrangement question.
 * It deliberately has no DOM dependency so the behaviour can be tested in Node.
 */
(function attachArrangementState(globalScope) {
    'use strict';

    function segmentGraphemes(text) {
        const value = String(text || '');
        if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
            return Array.from(
                new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(value),
                segment => segment.segment
            );
        }
        return Array.from(value);
    }

    function shuffled(items, random) {
        const copy = [...items];
        for (let index = copy.length - 1; index > 0; index -= 1) {
            const randomIndex = Math.floor(random() * (index + 1));
            [copy[index], copy[randomIndex]] = [copy[randomIndex], copy[index]];
        }
        return copy;
    }

    function generateDistractorValues(correctTerm, otherTerms, random = Math.random) {
        const correctTokenCount = segmentGraphemes(correctTerm).length;
        const desiredDistractorCount = correctTokenCount * 2;
        const sourceCharacters = (otherTerms || [])
            .flatMap(term => segmentGraphemes(term))
            .filter(character => character.trim().length > 0);

        if (!desiredDistractorCount || !sourceCharacters.length) return [];
        const shuffledSource = shuffled(sourceCharacters, random);
        return Array.from(
            { length: desiredDistractorCount },
            (_, index) => shuffledSource[index % shuffledSource.length]
        );
    }

    class ArrangementState {
        constructor(term, options = {}) {
            const random = options.random || Math.random;
            const prefix = options.idPrefix || 'arrangement';
            this.originalTokens = segmentGraphemes(term).map((value, index) => ({
                id: `${prefix}-${index}`,
                value,
                originalIndex: index,
                isDistractor: false
            }));
            this.distractorTokens = (options.distractorValues || []).map((value, index) => ({
                id: `${prefix}-distractor-${index}`,
                value: String(value),
                originalIndex: index,
                isDistractor: true
            }));
            this.allTokens = [...this.originalTokens, ...this.distractorTokens];
            this.initialBankOrder = shuffled(this.allTokens, random).map(token => token.id);
            this.availableTokens = this.initialBankOrder
                .map(id => this.allTokens.find(token => token.id === id));
            this.selectedTokens = [];
            this.draggedTokenId = null;
            this.currentDropIndex = null;
            this.hasUserInteracted = false;
            this.isInstructionVisible = options.isInstructionVisible !== false;
            this.answerStatus = 'idle';
        }

        get answer() {
            return this.selectedTokens.map(token => token.value).join('');
        }

        getToken(tokenId) {
            return this.allTokens.find(token => token.id === tokenId) || null;
        }

        select(tokenId, targetIndex = this.selectedTokens.length) {
            const sourceIndex = this.availableTokens.findIndex(token => token.id === tokenId);
            if (sourceIndex < 0) return false;

            const [token] = this.availableTokens.splice(sourceIndex, 1);
            const insertionIndex = Math.max(0, Math.min(targetIndex, this.selectedTokens.length));
            this.selectedTokens.splice(insertionIndex, 0, token);
            this.recordInteraction();
            return true;
        }

        returnToBank(tokenId) {
            const sourceIndex = this.selectedTokens.findIndex(token => token.id === tokenId);
            if (sourceIndex < 0) return false;

            const [token] = this.selectedTokens.splice(sourceIndex, 1);
            const desiredIndex = this.initialBankOrder.indexOf(token.id);
            const insertionIndex = this.availableTokens.findIndex(
                available => this.initialBankOrder.indexOf(available.id) > desiredIndex
            );
            this.availableTokens.splice(
                insertionIndex === -1 ? this.availableTokens.length : insertionIndex,
                0,
                token
            );
            this.recordInteraction();
            return true;
        }

        move(tokenId, targetIndex) {
            const sourceIndex = this.selectedTokens.findIndex(token => token.id === tokenId);
            if (sourceIndex < 0) return false;

            const [token] = this.selectedTokens.splice(sourceIndex, 1);
            const insertionIndex = Math.max(0, Math.min(targetIndex, this.selectedTokens.length));
            this.selectedTokens.splice(insertionIndex, 0, token);
            this.recordInteraction();
            return true;
        }

        startDrag(tokenId) {
            if (!this.selectedTokens.some(token => token.id === tokenId)) return false;
            this.draggedTokenId = tokenId;
            this.currentDropIndex = this.selectedTokens.findIndex(token => token.id === tokenId);
            return true;
        }

        setDropIndex(index) {
            const maximumIndex = Math.max(0, this.selectedTokens.length - 1);
            this.currentDropIndex = Math.max(0, Math.min(index, maximumIndex));
        }

        finishDrag() {
            if (!this.draggedTokenId) return false;
            const moved = this.move(this.draggedTokenId, this.currentDropIndex);
            this.draggedTokenId = null;
            this.currentDropIndex = null;
            return moved;
        }

        cancelDrag() {
            this.draggedTokenId = null;
            this.currentDropIndex = null;
        }

        recordInteraction() {
            this.hasUserInteracted = true;
            this.isInstructionVisible = false;
        }

        setAnswerStatus(status) {
            this.answerStatus = status;
        }

        hasAllOriginalTokens() {
            const placedOriginalIds = [...this.availableTokens, ...this.selectedTokens]
                .filter(token => !token.isDistractor)
                .map(token => token.id)
                .sort();
            const originalIds = this.originalTokens.map(token => token.id).sort();
            return placedOriginalIds.length === originalIds.length
                && placedOriginalIds.every((id, index) => id === originalIds[index]);
        }

        hasAllTokens() {
            const allIds = [...this.availableTokens, ...this.selectedTokens]
                .map(token => token.id)
                .sort();
            const sourceIds = this.allTokens.map(token => token.id).sort();
            return allIds.length === sourceIds.length
                && allIds.every((id, index) => id === sourceIds[index]);
        }
    }

    globalScope.ArrangementState = ArrangementState;
    globalScope.segmentJapaneseGraphemes = segmentGraphemes;
    globalScope.generateArrangementDistractorValues = generateDistractorValues;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { ArrangementState, segmentGraphemes, generateDistractorValues };
    }
}(typeof window !== 'undefined' ? window : globalThis));
