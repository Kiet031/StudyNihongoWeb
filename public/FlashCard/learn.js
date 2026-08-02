/* =========================================================
   QUIZLET SMART LEARN MODE - STATE MANAGEMENT & LOGIC
   Fully modular implementation for StudyNihongoWeb
========================================================= */

class LearnMode {
    constructor(vocabList, setId, deckTitle) {
        this.originalCards = vocabList || [];
        this.setId = setId;
        this.deckTitle = deckTitle;
        this.studyMode = 'sequential';   // Default study mode: sequential
        // Default keeps the current smart-learning behavior.
        this.questionMode = this.getSavedQuestionMode(); // 'choice', 'write', or 'mixed'

        // Extract raw cards and initialize virtualization levels
        this.cards = this.initializeCards(vocabList);

        // This value is derived from card state before every render. It is never
        // treated as an independent score that can drift after retries or skips.
        this.progressCounter = this.getCompletedCardCount();

        this.batchSize = 7;           // Size of the small study session
        this.streak = 0;              // Current correct streak count
        this.previousStreak = 0;      // Cache previous streak for override restore

        this.sessionQueue = [];       // Active cards in current batch
        this.wrongList = [];          // Cards answered incorrectly in this batch
        this.missedCards = [];        // Spaced repetition missed cards queue
        this.newQuestionsAskedCount = 0; // Spaced repetition new questions counter

        this.currentCard = null;      // Card currently shown
        this.currentMode = null;      // 'choice' (Mode A) or 'write' (Mode B)
        this.isReviewQuestion = false;
        this.hintUsed = false;

        this.isLocked = false;        // Prevents double answering during transitions
        this.isInFeedbackState = false; // Indicates if currently showing feedback screen
        this.arrangementState = null;
        this.arrangementInstructionsSeen = false;
        this.arrangementInstructionTimer = null;
        this.arrangementInstructionCollapseTimer = null;
        this.arrangementPointerHandlers = null;
        this.arrangementSuppressClickUntil = 0;
        this.arrangementDragSession = null;
        this.arrangementMotionVersion = 0;
        this.arrangementActiveAnimations = new Set();
        this.arrangementMotionClones = new Set();
        this.questionAlignmentObserver = null;

        this.initializeUIElements();
        this.bindEvents();

        // Organize the pool initially based on the default shuffle mode
        this.reorderInactiveCards();

        // Start learning!
        this.startNewSession();
    }

    // Strip HTML to extract clean text for cards
    stripHTML(html) {
        if (!html) return "";
        let tmp = document.createElement("DIV");
        tmp.innerHTML = html;
        // Strip out common spacing symbols often present in raw input
        return (tmp.textContent || tmp.innerText || "").trim();
    }

    // Convert deck vocab list to clean structure with ảo levels (0: New, 1: Familiar, 2: Mastered)
    initializeCards(vocabList) {
        return vocabList.map((card, index) => {
            const term = this.stripHTML(card.frontHTML || card.front_html);
            const definition = this.stripHTML(card.backHTML || card.back_html);

            // Map database progress: is_known = 1 means already mastered
            let initialLevel = 0;
            if (card.is_known === 1) {
                initialLevel = 2; // Mastered
            }

            return {
                id: card.id,
                term: term,
                definition: definition,
                level: initialLevel, // 0: New, 1: Familiar, 2: Mastered
                consecutiveErrors: 0, // Track consecutive mistakes for skip triggers
                originalData: card,
                originalIndex: index
            };
        });
    }

    reorderInactiveCards() {
        // 1. Chỉ khóa (giữ nguyên vị trí) thẻ ĐANG trả lời và các thẻ đã trả lời SAI trong phiên hiện tại.
        // Không đưa this.sessionQueue vào đây để các thẻ chưa hỏi tới có thể được sắp xếp lại.
        const activeIds = new Set();
        if (this.currentCard) activeIds.add(this.currentCard.id);
        this.wrongList.forEach(c => activeIds.add(c.id));

        // 2. Tách thẻ thành: đang thao tác (active), chưa học/chưa làm qua (inactive), và đã thuộc (mastered)
        const activeCards = this.cards.filter(c => activeIds.has(c.id));
        let inactiveCards = this.cards.filter(c => c.level < 2 && !activeIds.has(c.id));
        const masteredCards = this.cards.filter(c => c.level === 2);

        // 3. Xử lý sắp xếp các thẻ "chưa học/chưa làm qua" theo đúng chế độ
        if (this.studyMode === 'shuffle') {
            // Xáo trộn ngẫu nhiên
            this.shuffleArray(inactiveCards);
        } else {
            // Trả về đúng thứ tự như danh sách gốc từ database
            inactiveCards.sort((a, b) => a.originalIndex - b.originalIndex);
        }

        // 4. Cấu trúc lại toàn bộ mảng thẻ với trật tự mới
        this.cards = [...activeCards, ...inactiveCards, ...masteredCards];

        // 5. [Quan trọng] Nạp lại hàng đợi phiên (sessionQueue) hiện tại bằng các thẻ vừa được sắp xếp
        if (this.sessionQueue && this.sessionQueue.length > 0) {
            this.sessionQueue = inactiveCards.slice(0, this.sessionQueue.length);
        }
    }

    toggleStudyMode() {
        this.studyMode = this.studyMode === 'shuffle' ? 'sequential' : 'shuffle';
        this.reorderInactiveCards();

        const message = this.studyMode === 'shuffle'
            ? "Đang xáo trộn câu hỏi!"
            : "Đang học tuần tự theo danh sách gốc!";
        const toastType = this.studyMode === 'shuffle' ? "info" : "success";
        window.showToast(message, toastType);

        // Update UI dynamically on DOM without reloading the full view
        const toggleBtns = document.querySelectorAll('#learn-mode-toggle-btn');
        toggleBtns.forEach(btn => {
            btn.setAttribute('title', this.studyMode === 'shuffle' ? 'Đang xáo trộn' : 'Đang học tuần tự');
            const icon = btn.querySelector('i');
            if (icon) {
                icon.className = this.studyMode === 'shuffle' ? 'fa-solid fa-shuffle' : 'fa-solid fa-arrow-down-1-9';
            }
        });
    }

    initializeUIElements() {
        this.wrapper = document.getElementById('learn-wrapper');
        this.cardContainer = document.getElementById('learn-card');
        this.progressLeft = document.getElementById('learn-progress-left');
        this.progressRight = document.getElementById('learn-progress-right');
        this.progressSegments = document.getElementById('learn-progress-segments');

        this.questionModeControls = this.wrapper
            ? this.wrapper.querySelectorAll('[data-question-mode]')
            : [];
        this.questionModeControls.forEach(button => {
            button.onclick = () => this.setQuestionMode(button.dataset.questionMode);
        });
        this.updateQuestionModeControls();
    }

    getQuestionModeStorageKey() {
        return `learn_question_mode_${this.setId}`;
    }

    getSavedQuestionMode() {
        const savedMode = localStorage.getItem(this.getQuestionModeStorageKey());
        return ['choice', 'write', 'mixed'].includes(savedMode) ? savedMode : 'mixed';
    }

    updateQuestionModeControls() {
        this.questionModeControls.forEach(button => {
            const isActive = button.dataset.questionMode === this.questionMode;
            button.classList.toggle('active', isActive);
            button.setAttribute('aria-pressed', String(isActive));
        });
    }

    setQuestionMode(mode) {
        if (!['choice', 'write', 'mixed'].includes(mode) || mode === this.questionMode) return;

        const previousMode = this.questionMode;
        this.clearArrangementLifecycle();
        this.questionMode = mode;
        localStorage.setItem(this.getQuestionModeStorageKey(), mode);
        this.updateQuestionModeControls();

        const labels = {
            choice: 'Chỉ trắc nghiệm',
            write: 'Chỉ tự luận',
            mixed: 'Trộn lẫn trắc nghiệm và tự luận'
        };
        window.showToast(`Đã chọn: ${labels[mode]}.`, 'success');

        // Mixed mode and single modes use different queue strategies. Restart the
        // current pass when crossing that boundary so every remaining card follows
        // the selected mode's rules instead of inheriting a partial old batch.
        if (previousMode === 'mixed' || mode === 'mixed') {
            this.sessionQueue = [];
            this.wrongList = [];
            this.missedCards = [];
            this.newQuestionsAskedCount = 0;
            this.startNewSession();
            return;
        }

        // Apply immediately when the current question has not been answered yet.
        if (this.currentCard && !this.isLocked && !this.isInFeedbackState) {
            this.currentMode = this.resolveQuestionMode(this.currentCard, this.isReviewQuestion);
            this.renderCurrentQuestion();
        }
    }

    resolveQuestionMode(card, isReview) {
        if (this.questionMode === 'choice') return 'choice';
        if (this.questionMode === 'write') return 'write';

        // Mixed mode preserves the existing adaptive learning behavior.
        return isReview || card.level !== 0 ? 'write' : 'choice';
    }

    isMixedQuestionMode() {
        return this.questionMode === 'mixed';
    }

    getCompletedCardCount() {
        return this.cards.filter(card => card.level === 2).length;
    }

    syncProgressCounter() {
        this.progressCounter = this.getCompletedCardCount();
    }

    renderCurrentQuestion() {
        this.clearQuestionAlignmentObserver();
        if (this.currentMode === 'choice') {
            this.renderMultipleChoiceView();
        } else {
            this.renderWriteView();
        }
        this.syncQuestionAlignment();
    }

    bindEvents() {
        // Physical keyboard event listener
        this.keyboardHandler = (e) => {
            if (this.wrapper.style.display === 'none') return;

            // If showing feedback screen, let keypress trigger continue, unless it's in input or textarea
            if (this.isInFeedbackState) {
                if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
                // Handled in setupFeedbackNavigation
                return;
            }

            // If showing the correction screen, pressing any key continues
            const continueBtn = document.getElementById('learn-continue-btn');
            if (continueBtn) {
                if (e.key === 'Enter' || e.code === 'Space') {
                    e.preventDefault();
                    continueBtn.click();
                    return;
                }
            }

            // In Multiple Choice mode, bind keys 1, 2, 3, 4 to corresponding options
            if (this.currentMode === 'choice' && !this.isLocked) {
                if (['1', '2', '3', '4'].includes(e.key)) {
                    e.preventDefault();
                    const optionBtns = this.cardContainer.querySelectorAll('.learn-option-btn');
                    const index = parseInt(e.key) - 1;
                    if (optionBtns[index]) {
                        optionBtns[index].click();
                    }
                }
            }
        };

        // Clear existing and bind
        document.removeEventListener('keydown', this.keyboardHandler);
        document.addEventListener('keydown', this.keyboardHandler);
    }

    // Start or resume a session of cards
    startNewSession() {
        const unmastered = this.cards.filter(c => c.level < 2);

        if (unmastered.length === 0 && this.cards.length > 0) {
            // ALL cards are mastered! Show overall victory screen
            this.showOverallVictoryScreen();
            this.updateProgressBar();
            return;
        }

        if (!this.isMixedQuestionMode()) {
            // Single-mode study is a linear pass: show every remaining card once,
            // then revisit only cards the learner answered incorrectly.
            this.sessionQueue = [...unmastered];
            this.wrongList = [];
            this.missedCards = [];
            this.newQuestionsAskedCount = 0;

            this.updateProgressBar();
            this.loadNextCard();
            return;
        }

        // Mixed mode keeps the existing small-batch, adaptive learning flow.
        this.sessionQueue = unmastered.slice(0, this.batchSize);
        this.wrongList = [];

        this.updateProgressBar();
        this.loadNextCard();
    }

    // Load next card from the active session queue
    loadNextCard() {
        this.clearArrangementLifecycle();
        this.arrangementState = null;
        this.isLocked = false;
        this.hintUsed = false;
        this.isInFeedbackState = false;

        if (this.sessionQueue.length === 0) {
            // End of batch
            if (this.wrongList.length > 0) {
                window.showToast(`Hãy ôn lại ${this.wrongList.length} từ bạn đã trả lời chưa chính xác!`, "warning");
                this.sessionQueue = [...this.wrongList];
                this.wrongList = [];
                this.loadNextCard();
            } else if (!this.isMixedQuestionMode()) {
                // A single-mode pass is complete after all cards, including any
                // incorrect cards that were queued for review, have been answered.
                this.showOverallVictoryScreen();
            } else {
                // Batch completed! Show batch finish screen
                this.showBatchCompletedScreen();
            }
            return;
        }

        // Spaced Repetition Logic: Schedule review of missed cards every 4 new cards
        if (this.isMixedQuestionMode() && this.missedCards.length > 0 && this.newQuestionsAskedCount >= 4) {
            this.newQuestionsAskedCount = 0;

            // Pick a random missed card to re-test
            const randomIndex = Math.floor(Math.random() * this.missedCards.length);
            this.currentCard = this.missedCards[randomIndex];
            this.isReviewQuestion = true;
            this.currentMode = this.resolveQuestionMode(this.currentCard, true);

            window.showToast("💡 Ôn tập: Hãy trả lời lại câu bạn đã làm sai trước đây!", "info");
        } else {
            // Pop regular card
            this.currentCard = this.sessionQueue.shift();
            this.isReviewQuestion = false;
            this.currentMode = this.resolveQuestionMode(this.currentCard, false);
            this.newQuestionsAskedCount++;
        }

        this.renderCurrentQuestion();
    }

    // --- RENDER CHẾ ĐỘ A: TRẮC NGHIỆM ---
    renderMultipleChoiceView() {
        const question = this.currentCard.definition;
        const correctTerm = this.currentCard.term;

        // Generate options (1 correct, 3 distractors)
        const options = this.generateMultipleChoiceOptions(correctTerm);

        this.cardContainer.innerHTML = `
            <div class="learn-question-header">
                <div class="learn-label">Định nghĩa</div>
                <h2 class="learn-question-text">${question}</h2>
            </div>
            
            <div class="learn-options-area">
                <div class="learn-label">Chọn đáp án đúng</div>
                <div class="learn-options-grid">
                    ${options.map((opt, i) => `
                        <button class="learn-option-btn" data-option="${opt}">
                            <span class="learn-option-number">${i + 1}</span>
                            <span class="learn-option-text">${opt}</span>
                        </button>
                    `).join('')}
                </div>
            </div>

            <div class="learn-footer">
                <div class="learn-footer-left">
                    <button class="learn-flag-btn" id="learn-report-btn" title="Báo cáo lỗi câu hỏi"><i class="fa-regular fa-flag"></i></button>
                    <button class="learn-toggle-mode-btn" id="learn-mode-toggle-btn" title="${this.studyMode === 'shuffle' ? 'Đang xáo trộn' : 'Đang học tuần tự'}">
                        <i class="${this.studyMode === 'shuffle' ? 'fa-solid fa-shuffle' : 'fa-solid fa-arrow-down-1-9'}"></i>
                    </button>
                </div>
                <div class="learn-footer-right">
                    <button class="learn-action-link" id="learn-dont-know-btn"><i class="fa-regular fa-circle-question"></i> <span class="hide-mobile-text">Bạn không biết?</span></button>
                </div>
            </div>
        `;

        // Bind option clicks
        const optionBtns = this.cardContainer.querySelectorAll('.learn-option-btn');
        optionBtns.forEach(btn => {
            btn.onclick = () => this.handleChoiceAnswer(btn.getAttribute('data-option'), btn);
        });

        // Bind "Don't know" click
        document.getElementById('learn-dont-know-btn').onclick = () => this.handleIncorrectAnswer("");

        // Bind bug report click
        const reportBtn = document.getElementById('learn-report-btn');
        if (reportBtn) {
            reportBtn.onclick = (e) => {
                e.preventDefault();
                this.triggerBugReport();
            };
        }

        // Bind study mode toggle click
        const toggleBtn = document.getElementById('learn-mode-toggle-btn');
        if (toggleBtn) {
            toggleBtn.onclick = (e) => {
                e.preventDefault();
                this.toggleStudyMode();
            };
        }
    }

    // Generate 4 randomized options
    generateMultipleChoiceOptions(correctTerm) {
        const uniqueTerms = [...new Set(this.cards.map(c => c.term))];
        const distractors = uniqueTerms.filter(t => t !== correctTerm);

        // Shuffle distractors and pick 3
        this.shuffleArray(distractors);
        const chosenDistractors = distractors.slice(0, 3);

        // If not enough unique cards, pad with empty choices or variants (highly unlikely)
        while (chosenDistractors.length < 3) {
            chosenDistractors.push(`Lựa chọn nhiễu ${chosenDistractors.length + 1}`);
        }

        const allOptions = [correctTerm, ...chosenDistractors];
        this.shuffleArray(allOptions);
        return allOptions;
    }

    // Handle user choice selection in Multiple Choice
    handleChoiceAnswer(selectedOption, clickedBtn) {
        if (this.isLocked) return;
        this.isLocked = true;

        const correctTerm = this.currentCard.term;
        const isCorrect = selectedOption === correctTerm;

        const optionBtns = this.cardContainer.querySelectorAll('.learn-option-btn');
        optionBtns.forEach(btn => {
            const optVal = btn.getAttribute('data-option');
            if (optVal === correctTerm) {
                btn.classList.add('correct');
            } else if (btn === clickedBtn && !isCorrect) {
                btn.classList.add('wrong');
            }
        });

        if (isCorrect) {
            // Play Correct Audio-Visual Feedbacks
            this.playAudioFeedback('correct');
            this.cardContainer.classList.add('correct-feedback');

            this.previousStreak = this.streak;
            this.streak++;
            this.currentCard.level = this.isMixedQuestionMode() ? 1 : 2;
            this.currentCard.consecutiveErrors = 0; // Reset errors
            this.updateProgressBar();

            setTimeout(() => {
                this.cardContainer.classList.remove('correct-feedback');
                this.renderCorrectFeedbackView(); // TRANSITION TO HIGH-FIDELITY FEEDBACK SCREEN
            }, 700);
        } else {
            // Play Incorrect Audio-Visual Feedbacks
            this.playAudioFeedback('incorrect');
            this.cardContainer.classList.add('wrong-feedback');

            this.previousStreak = this.streak;
            this.streak = 0;

            // Track consecutive errors
            this.currentCard.consecutiveErrors = (this.currentCard.consecutiveErrors || 0) + 1;

            setTimeout(() => {
                this.cardContainer.classList.remove('wrong-feedback');
                this.handleIncorrectAnswer(selectedOption);
            }, 700);
        }
    }

    // --- RENDER CHẾ ĐỘ B: SẮP XẾP KÝ TỰ ---
    renderWriteView() {
        this.clearArrangementLifecycle();
        const question = this.escapeHTML(this.currentCard.definition);
        const ArrangementState = window.ArrangementState;

        if (!ArrangementState) {
            console.error('ArrangementState is unavailable. Ensure arrangement.js loads before learn.js.');
            return;
        }

        this.arrangementState = new ArrangementState(this.currentCard.term, {
            idPrefix: `card-${this.currentCard.id}-${Date.now()}`,
            isInstructionVisible: !this.arrangementInstructionsSeen,
            distractorValues: this.generateArrangementDistractorValues(this.currentCard)
        });

        this.cardContainer.innerHTML = `
            <div class="learn-question-header">
                <div class="learn-label">Định nghĩa</div>
                <h2 class="learn-question-text">${question}</h2>
            </div>

            <div class="learn-write-area learn-arrangement" id="learn-arrangement">
                <section class="learn-arrangement-section" aria-labelledby="learn-arrangement-answer-label">
                    <div class="learn-arrangement-heading">
                        <div class="learn-label" id="learn-arrangement-answer-label">Đáp án của bạn</div>
                        <p class="learn-arrangement-instruction" id="learn-arrangement-instruction" role="status" aria-live="polite"></p>
                    </div>
                    <div class="learn-arrangement-answer" id="learn-arrangement-answer" role="list" aria-describedby="learn-arrangement-instruction"></div>
                </section>

                <section class="learn-arrangement-section" aria-labelledby="learn-arrangement-bank-label">
                    <div class="learn-label" id="learn-arrangement-bank-label">Ngân hàng ký tự</div>
                    <div class="learn-arrangement-bank" id="learn-arrangement-bank" role="list"></div>
                </section>
                <p class="learn-arrangement-live" id="learn-arrangement-live" aria-live="polite" aria-atomic="true"></p>
            </div>

            <div class="learn-footer">
                <div class="learn-footer-left">
                    <button class="learn-flag-btn" id="learn-report-btn" type="button" title="Báo cáo lỗi câu hỏi" aria-label="Báo cáo lỗi câu hỏi"><i class="fa-regular fa-flag"></i></button>
                    <button class="learn-toggle-mode-btn" id="learn-mode-toggle-btn" type="button" title="${this.studyMode === 'shuffle' ? 'Đang xáo trộn' : 'Đang học tuần tự'}" aria-label="Đổi thứ tự học">
                        <i class="${this.studyMode === 'shuffle' ? 'fa-solid fa-shuffle' : 'fa-solid fa-arrow-down-1-9'}"></i>
                    </button>
                    <button class="learn-action-link" id="learn-show-hint-btn" type="button"><i class="fa-regular fa-lightbulb"></i> <span class="hide-mobile-text">Hiển thị gợi ý</span></button>
                </div>
                <div class="learn-footer-right">
                    <button class="learn-action-link" id="learn-dont-know-btn" type="button"><i class="fa-regular fa-circle-question"></i> <span class="hide-mobile-text">Bạn không biết?</span></button>
                    <button class="learn-submit-btn" id="learn-submit-btn" type="button" disabled>Kiểm tra</button>
                </div>
            </div>
        `;

        this.renderArrangementTokens();

        document.getElementById('learn-submit-btn').onclick = () => {
            if (!this.isLocked && this.arrangementState.answer) {
                this.handleWriteSubmit(this.arrangementState.answer);
            }
        };
        document.getElementById('learn-show-hint-btn').onclick = () => this.revealArrangementHint();
        document.getElementById('learn-dont-know-btn').onclick = () => this.handleIncorrectAnswer('');

        const reportBtn = document.getElementById('learn-report-btn');
        if (reportBtn) reportBtn.onclick = () => this.triggerBugReport();
        const toggleBtn = document.getElementById('learn-mode-toggle-btn');
        if (toggleBtn) toggleBtn.onclick = () => this.toggleStudyMode();

        if (this.arrangementState.isInstructionVisible) {
            this.arrangementInstructionTimer = setTimeout(() => {
                if (this.arrangementState && !this.arrangementState.hasUserInteracted) {
                    this.arrangementState.isInstructionVisible = false;
                    this.arrangementInstructionsSeen = true;
                    this.renderArrangementTokens();
                }
            }, 4000);
        }
    }

    generateArrangementDistractorValues(currentCard) {
        const otherTerms = this.cards
            .filter(card => card.id !== currentCard.id)
            .map(card => card.term);
        if (typeof window.generateArrangementDistractorValues !== 'function') {
            console.warn('Unable to generate arrangement distractors because no other card characters are available.');
            return [];
        }
        const distractors = window.generateArrangementDistractorValues(
            currentCard.term,
            otherTerms
        );
        if (!distractors.length) {
            console.warn('Unable to generate arrangement distractors because no other card characters are available.');
        }
        return distractors;
    }

    escapeHTML(value) {
        const node = document.createElement('span');
        node.textContent = String(value || '');
        return node.innerHTML;
    }

    clearArrangementLifecycle() {
        if (this.arrangementInstructionTimer) {
            clearTimeout(this.arrangementInstructionTimer);
            this.arrangementInstructionTimer = null;
        }
        if (this.arrangementInstructionCollapseTimer) {
            clearTimeout(this.arrangementInstructionCollapseTimer);
            this.arrangementInstructionCollapseTimer = null;
        }
        if (this.arrangementPointerHandlers) {
            window.removeEventListener('pointermove', this.arrangementPointerHandlers.move);
            window.removeEventListener('pointerup', this.arrangementPointerHandlers.end);
            window.removeEventListener('pointercancel', this.arrangementPointerHandlers.cancel);
            window.removeEventListener('resize', this.arrangementPointerHandlers.cancel);
            window.removeEventListener('orientationchange', this.arrangementPointerHandlers.cancel);
            this.arrangementPointerHandlers = null;
        }
        this.clearArrangementMotions();
        if (this.arrangementState) this.arrangementState.cancelDrag();
        this.arrangementDragSession = null;
        document.body.classList.remove('learn-arrangement-is-dragging');
    }

    prefersReducedArrangementMotion() {
        return typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    clearArrangementMotions() {
        this.arrangementMotionVersion += 1;
        if (this.arrangementDragSession && this.arrangementDragSession.previewFrame) {
            cancelAnimationFrame(this.arrangementDragSession.previewFrame);
            this.arrangementDragSession.previewFrame = null;
        }
        this.arrangementActiveAnimations.forEach(animation => animation.cancel());
        this.arrangementActiveAnimations.clear();
        this.arrangementMotionClones.forEach(clone => clone.remove());
        this.arrangementMotionClones.clear();
        if (this.cardContainer) {
            this.cardContainer.querySelectorAll('.is-motion-target, .is-drag-placeholder, .learn-arrangement-token.is-dragging').forEach(element => {
                element.classList.remove('is-motion-target', 'is-drag-placeholder', 'is-dragging');
            });
        }
    }

    runArrangementAnimation(element, keyframes, options) {
        if (!element || this.prefersReducedArrangementMotion() || typeof element.animate !== 'function') {
            return null;
        }
        const animation = element.animate(keyframes, options);
        this.arrangementActiveAnimations.add(animation);
        const finalize = () => this.arrangementActiveAnimations.delete(animation);
        animation.addEventListener('finish', finalize, { once: true });
        animation.addEventListener('cancel', finalize, { once: true });
        return animation;
    }

    captureArrangementTokenRects() {
        const rects = new Map();
        if (!this.cardContainer) return rects;
        this.cardContainer.querySelectorAll('.learn-arrangement-token-item').forEach(item => {
            const button = item.querySelector('[data-token-id]');
            if (button) rects.set(button.dataset.tokenId, item.getBoundingClientRect());
        });
        return rects;
    }

    playArrangementFlip(previousRects, excludedTokenId = null) {
        if (this.prefersReducedArrangementMotion()) return;
        this.cardContainer.querySelectorAll('.learn-arrangement-token-item').forEach(item => {
            const button = item.querySelector('[data-token-id]');
            if (!button || button.dataset.tokenId === excludedTokenId) return;
            const firstRect = previousRects.get(button.dataset.tokenId);
            if (!firstRect) return;
            const lastRect = item.getBoundingClientRect();
            const translateX = firstRect.left - lastRect.left;
            const translateY = firstRect.top - lastRect.top;
            if (Math.abs(translateX) < 0.5 && Math.abs(translateY) < 0.5) return;
            this.runArrangementAnimation(item, [
                { transform: `translate3d(${translateX}px, ${translateY}px, 0)` },
                { transform: 'translate3d(0, 0, 0)' }
            ], {
                duration: 260,
                easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
            });
        });
    }

    createArrangementMotionClone(sourceButton) {
        if (!sourceButton || this.prefersReducedArrangementMotion()) return null;
        const rect = sourceButton.getBoundingClientRect();
        const clone = sourceButton.cloneNode(true);
        clone.classList.add('learn-arrangement-motion-clone');
        clone.removeAttribute('id');
        clone.setAttribute('aria-hidden', 'true');
        clone.tabIndex = -1;
        clone.style.left = `${rect.left}px`;
        clone.style.top = `${rect.top}px`;
        clone.style.width = `${rect.width}px`;
        clone.style.height = `${rect.height}px`;
        document.body.appendChild(clone);
        this.arrangementMotionClones.add(clone);
        return clone;
    }

    removeArrangementMotionClone(clone) {
        if (!clone) return;
        this.arrangementMotionClones.delete(clone);
        clone.remove();
    }

    findArrangementTokenButton(tokenId, location) {
        return [...this.cardContainer.querySelectorAll(`.learn-arrangement-token--${location}`)]
            .find(button => button.dataset.tokenId === tokenId) || null;
    }

    focusArrangementToken(tokenId, location) {
        requestAnimationFrame(() => {
            const button = this.findArrangementTokenButton(tokenId, location);
            if (button) button.focus({ preventScroll: true });
        });
    }

    animateArrangementCloneToTarget(clone, target, version, onComplete) {
        if (!clone || !target || this.prefersReducedArrangementMotion()) {
            if (target) target.classList.remove('is-motion-target');
            this.removeArrangementMotionClone(clone);
            if (onComplete) onComplete();
            return;
        }
        const from = clone.getBoundingClientRect();
        const to = target.getBoundingClientRect();
        const scaleX = from.width ? to.width / from.width : 1;
        const scaleY = from.height ? to.height / from.height : 1;
        const animation = this.runArrangementAnimation(clone, [
            { transform: 'translate3d(0, 0, 0) scale(1)' },
            { transform: `translate3d(${to.left - from.left}px, ${to.top - from.top}px, 0) scale(${scaleX}, ${scaleY})` }
        ], {
            duration: 280,
            easing: 'cubic-bezier(0.2, 0.85, 0.25, 1)'
        });
        const complete = () => {
            if (version !== this.arrangementMotionVersion) return;
            target.classList.remove('is-motion-target');
            this.removeArrangementMotionClone(clone);
            if (onComplete) onComplete();
        };
        if (animation) {
            animation.addEventListener('finish', complete, { once: true });
            animation.addEventListener('cancel', () => {
                if (version === this.arrangementMotionVersion) complete();
            }, { once: true });
        } else {
            complete();
        }
    }

    setArrangementInstructionVisibility(instruction, isVisible) {
        const text = 'Chạm ký tự để xếp đáp án. Kéo ký tự trong đáp án để đổi vị trí; dùng Alt + mũi tên trái/phải khi dùng bàn phím.';
        if (this.arrangementInstructionCollapseTimer) {
            clearTimeout(this.arrangementInstructionCollapseTimer);
            this.arrangementInstructionCollapseTimer = null;
        }
        if (isVisible) {
            instruction.textContent = text;
            requestAnimationFrame(() => instruction.classList.add('is-visible'));
            return;
        }
        instruction.classList.remove('is-visible');
        if (instruction.textContent) {
            this.arrangementInstructionCollapseTimer = setTimeout(() => {
                if (!instruction.classList.contains('is-visible')) instruction.textContent = '';
                this.arrangementInstructionCollapseTimer = null;
            }, 240);
        }
    }

    clearQuestionAlignmentObserver() {
        if (this.questionAlignmentObserver) {
            this.questionAlignmentObserver.disconnect();
            this.questionAlignmentObserver = null;
        }
    }

    syncQuestionAlignment() {
        const question = this.cardContainer && this.cardContainer.querySelector('.learn-question-text');
        if (!question) return;

        const updateAlignment = () => {
            const lineHeight = Number.parseFloat(window.getComputedStyle(question).lineHeight);
            const isSingleLine = Number.isFinite(lineHeight)
                && question.getBoundingClientRect().height <= lineHeight * 1.5;
            question.classList.toggle('learn-question-text--single-line', isSingleLine);
        };

        requestAnimationFrame(updateAlignment);
        if (typeof ResizeObserver === 'function') {
            this.questionAlignmentObserver = new ResizeObserver(updateAlignment);
            this.questionAlignmentObserver.observe(question);
        }
    }

    destroy() {
        this.clearArrangementLifecycle();
        this.clearQuestionAlignmentObserver();
        if (this.feedbackCleanup) this.feedbackCleanup();
        if (this.autoAdvanceTimeout) {
            clearTimeout(this.autoAdvanceTimeout);
            this.autoAdvanceTimeout = null;
        }
        if (this.keyboardHandler) document.removeEventListener('keydown', this.keyboardHandler);
    }

    renderArrangementTokens() {
        const state = this.arrangementState;
        if (!state || !this.cardContainer) return;

        const answer = this.cardContainer.querySelector('#learn-arrangement-answer');
        const bank = this.cardContainer.querySelector('#learn-arrangement-bank');
        const instruction = this.cardContainer.querySelector('#learn-arrangement-instruction');
        const submitBtn = this.cardContainer.querySelector('#learn-submit-btn');
        if (!answer || !bank || !instruction || !submitBtn) return;

        this.setArrangementInstructionVisibility(instruction, state.isInstructionVisible);
        answer.setAttribute('aria-label', state.selectedTokens.length
            ? `Đáp án hiện tại: ${state.answer}`
            : 'Đáp án hiện tại đang trống');
        answer.innerHTML = this.createArrangementAnswerMarkup(state);
        bank.innerHTML = state.availableTokens.length
            ? state.availableTokens.map(token => this.createArrangementTokenMarkup(token, 'bank')).join('')
            : '<p class="learn-arrangement-empty">Tất cả ký tự đã được chọn.</p>';
        submitBtn.disabled = state.selectedTokens.length === 0;

        this.bindArrangementTokenControls();
        if (state.hasUserInteracted) {
            this.arrangementInstructionsSeen = true;
            if (this.arrangementInstructionTimer) {
                clearTimeout(this.arrangementInstructionTimer);
                this.arrangementInstructionTimer = null;
            }
        }
    }

    createArrangementAnswerMarkup(state) {
        return state.selectedTokens.map(token => this.createArrangementTokenMarkup(token, 'answer')).join('')
            || '<p class="learn-arrangement-empty">Chọn các ký tự theo đúng thứ tự.</p>';
    }

    createArrangementTokenMarkup(token, location) {
        const value = this.escapeHTML(token.value);
        const isAnswerToken = location === 'answer';
        const label = isAnswerToken
            ? `Ký tự ${token.value} đã chọn. Nhấn để trả về ngân hàng ký tự. Dùng Alt cộng mũi tên trái hoặc phải để đổi vị trí.`
            : `Thêm ký tự ${token.value} vào đáp án`;
        return `
            <span class="learn-arrangement-token-item" role="listitem">
                <button class="learn-arrangement-token learn-arrangement-token--${location}" type="button"
                    data-token-id="${token.id}" aria-label="${this.escapeHTML(label)}" draggable="false">
                    <span aria-hidden="true">${value}</span>
                </button>
            </span>`;
    }

    bindArrangementTokenControls() {
        const state = this.arrangementState;
        if (!state) return;

        this.cardContainer.querySelectorAll('.learn-arrangement-token--bank').forEach(button => {
            button.onclick = () => {
                const token = state.getToken(button.dataset.tokenId);
                if (this.transferArrangementToken(button, 'answer')) {
                    this.announceArrangement(`Đã thêm ký tự ${token.value}. Đáp án hiện tại: ${state.answer || 'trống'}.`);
                }
            };
        });

        this.cardContainer.querySelectorAll('.learn-arrangement-token--answer').forEach(button => {
            button.onclick = () => {
                if (Date.now() < this.arrangementSuppressClickUntil) return;
                const token = state.getToken(button.dataset.tokenId);
                if (this.transferArrangementToken(button, 'bank')) {
                    this.announceArrangement(`Đã trả ký tự ${token.value} về ngân hàng. Đáp án hiện tại: ${state.answer || 'trống'}.`);
                }
            };
            button.onpointerdown = event => this.handleArrangementPointerDown(event, button.dataset.tokenId);
            button.onkeydown = event => this.handleArrangementKeyboardReorder(event, button.dataset.tokenId);
        });
    }

    handleArrangementKeyboardReorder(event, tokenId) {
        if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        const state = this.arrangementState;
        const fromIndex = state.selectedTokens.findIndex(token => token.id === tokenId);
        const toIndex = event.key === 'ArrowLeft' ? fromIndex - 1 : fromIndex + 1;
        if (fromIndex < 0 || toIndex < 0 || toIndex >= state.selectedTokens.length) return;
        event.preventDefault();
        this.clearArrangementMotions();
        const previousRects = this.captureArrangementTokenRects();
        state.move(tokenId, toIndex);
        this.announceArrangement(`Đã chuyển ký tự ${state.getToken(tokenId).value} tới vị trí ${toIndex + 1}. Đáp án hiện tại: ${state.answer}.`);
        this.renderArrangementTokens();
        this.playArrangementFlip(previousRects);
        this.focusArrangementToken(tokenId, 'answer');
    }

    transferArrangementToken(sourceButton, destination) {
        const state = this.arrangementState;
        if (!state || !sourceButton) return false;
        this.clearArrangementMotions();
        const version = this.arrangementMotionVersion;
        const tokenId = sourceButton.dataset.tokenId;
        const previousRects = this.captureArrangementTokenRects();
        const clone = this.createArrangementMotionClone(sourceButton);
        const changed = destination === 'answer'
            ? state.select(tokenId)
            : state.returnToBank(tokenId);
        if (!changed) {
            this.removeArrangementMotionClone(clone);
            return false;
        }
        this.renderArrangementTokens();
        this.playArrangementFlip(previousRects, tokenId);
        const target = this.findArrangementTokenButton(tokenId, destination);
        if (target && clone) target.classList.add('is-motion-target');
        this.animateArrangementCloneToTarget(clone, target, version);
        this.focusArrangementToken(tokenId, destination);
        return true;
    }

    handleArrangementPointerDown(event, tokenId) {
        if (event.button !== undefined && event.button !== 0) return;
        const state = this.arrangementState;
        if (!state || this.arrangementPointerHandlers) return;

        const sourceButton = event.currentTarget;
        const startX = event.clientX;
        const startY = event.clientY;
        const pointerId = event.pointerId;
        let hasDragged = false;
        const cleanup = () => {
            if (!this.arrangementPointerHandlers) return;
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', cancel);
            window.removeEventListener('resize', cancel);
            this.arrangementPointerHandlers = null;
            document.body.classList.remove('learn-arrangement-is-dragging');
            if (sourceButton.hasPointerCapture && sourceButton.hasPointerCapture(pointerId)) {
                sourceButton.releasePointerCapture(pointerId);
            }
        };
        const move = moveEvent => {
            if (moveEvent.pointerId !== pointerId) return;
            const distance = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
            if (!hasDragged && distance < 8) return;
            if (!hasDragged) {
                hasDragged = this.startArrangementDrag(sourceButton, tokenId, pointerId, startX, startY);
                if (!hasDragged) return;
                document.body.classList.add('learn-arrangement-is-dragging');
            }
            moveEvent.preventDefault();
            this.queueArrangementDragPreview(moveEvent.clientX, moveEvent.clientY);
            const dropIndex = this.getArrangementDropIndex(moveEvent.clientX, moveEvent.clientY, tokenId);
            if (dropIndex !== state.currentDropIndex) {
                state.setDropIndex(dropIndex);
                this.moveArrangementDragPlaceholder(dropIndex);
            }
        };
        const end = endEvent => {
            if (endEvent.pointerId !== pointerId) return;
            if (hasDragged) {
                this.finishArrangementDrag();
                this.arrangementSuppressClickUntil = Date.now() + 250;
                this.announceArrangement(`Đã đổi vị trí ký tự. Đáp án hiện tại: ${state.answer}.`);
                cleanup();
            } else {
                cleanup();
            }
        };
        const cancel = cancelEvent => {
            if (cancelEvent && cancelEvent.pointerId !== undefined && cancelEvent.pointerId !== pointerId) return;
            if (hasDragged) this.cancelArrangementDrag();
            cleanup();
        };

        if (sourceButton.setPointerCapture) {
            try {
                sourceButton.setPointerCapture(pointerId);
            } catch (error) {
                // Browsers that do not retain a capture still use the window listeners.
            }
        }
        this.arrangementPointerHandlers = { move, end, cancel };
        window.addEventListener('pointermove', move, { passive: false });
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', cancel);
        window.addEventListener('resize', cancel);
        window.addEventListener('orientationchange', cancel);
    }

    startArrangementDrag(sourceButton, tokenId, pointerId, startX, startY) {
        const state = this.arrangementState;
        if (!state || !state.startDrag(tokenId)) return false;
        this.clearArrangementMotions();
        // clearArrangementMotions increments the version but does not alter state.
        const item = sourceButton.closest('.learn-arrangement-token-item');
        const rect = sourceButton.getBoundingClientRect();
        const clone = this.createArrangementMotionClone(sourceButton);
        this.arrangementDragSession = {
            tokenId,
            pointerId,
            sourceButton,
            item,
            clone,
            originalIndex: state.selectedTokens.findIndex(token => token.id === tokenId),
            pointerOffsetX: startX - rect.left,
            pointerOffsetY: startY - rect.top,
            previewX: rect.left,
            previewY: rect.top,
            previewFrame: null,
            version: this.arrangementMotionVersion
        };
        if (item) item.classList.add('is-drag-placeholder');
        sourceButton.classList.add('is-dragging');
        return true;
    }

    queueArrangementDragPreview(clientX, clientY) {
        const session = this.arrangementDragSession;
        if (!session || !session.clone) return;
        session.previewX = clientX - session.pointerOffsetX;
        session.previewY = clientY - session.pointerOffsetY;
        if (session.previewFrame) return;
        session.previewFrame = requestAnimationFrame(() => {
            session.previewFrame = null;
            if (!session.clone || !session.clone.isConnected) return;
            const initialRect = session.clone.getBoundingClientRect();
            const baseLeft = Number.parseFloat(session.clone.style.left) || initialRect.left;
            const baseTop = Number.parseFloat(session.clone.style.top) || initialRect.top;
            session.clone.style.transform = `translate3d(${session.previewX - baseLeft}px, ${session.previewY - baseTop}px, 0) scale(1.06)`;
        });
    }

    moveArrangementDragPlaceholder(dropIndex) {
        const session = this.arrangementDragSession;
        const answer = this.cardContainer && this.cardContainer.querySelector('#learn-arrangement-answer');
        if (!session || !session.item || !answer) return;
        const previousRects = this.captureArrangementTokenRects();
        const otherItems = [...answer.querySelectorAll('.learn-arrangement-token-item')]
            .filter(item => item !== session.item);
        answer.insertBefore(session.item, otherItems[dropIndex] || null);
        this.playArrangementFlip(previousRects, session.tokenId);
    }

    settleArrangementDragClone(session, target) {
        if (!session || !session.clone) return;
        if (session.previewFrame) cancelAnimationFrame(session.previewFrame);
        const clone = session.clone;
        const currentRect = clone.getBoundingClientRect();
        clone.style.transform = 'none';
        clone.style.left = `${currentRect.left}px`;
        clone.style.top = `${currentRect.top}px`;
        const version = session.version;
        if (target) target.classList.add('is-motion-target');
        this.animateArrangementCloneToTarget(clone, target, version);
    }

    finishArrangementDrag() {
        const state = this.arrangementState;
        const session = this.arrangementDragSession;
        if (!state || !session) return;
        state.finishDrag();
        this.arrangementDragSession = null;
        this.renderArrangementTokens();
        const target = this.findArrangementTokenButton(session.tokenId, 'answer');
        this.settleArrangementDragClone(session, target);
    }

    cancelArrangementDrag() {
        const state = this.arrangementState;
        const session = this.arrangementDragSession;
        if (!state || !session) return;
        const previousRects = this.captureArrangementTokenRects();
        state.cancelDrag();
        this.arrangementDragSession = null;
        this.renderArrangementTokens();
        this.playArrangementFlip(previousRects, session.tokenId);
        const target = this.findArrangementTokenButton(session.tokenId, 'answer');
        this.settleArrangementDragClone(session, target);
        this.announceArrangement('Đã hủy kéo. Thứ tự đáp án được giữ nguyên.');
    }

    getArrangementDropIndex(clientX, clientY, draggedTokenId) {
        const buttons = [...this.cardContainer.querySelectorAll('.learn-arrangement-token--answer')]
            .filter(button => button.dataset.tokenId !== draggedTokenId);
        for (let index = 0; index < buttons.length; index += 1) {
            const rect = buttons[index].getBoundingClientRect();
            const isAboveMiddle = clientY < rect.top + (rect.height / 2);
            const isBeforeOnSameRow = clientY <= rect.bottom && clientX < rect.left + (rect.width / 2);
            if (isAboveMiddle || isBeforeOnSameRow) return index;
        }
        return buttons.length;
    }

    announceArrangement(message) {
        const liveRegion = this.cardContainer.querySelector('#learn-arrangement-live');
        if (liveRegion) liveRegion.textContent = message;
    }

    revealArrangementHint() {
        const state = this.arrangementState;
        if (!state) return;
        if (this.hintUsed) {
            window.showToast('Gợi ý đã được hiển thị!', 'warning');
            return;
        }
        this.hintUsed = true;
        const firstToken = state.originalTokens[0];
        if (!firstToken) return;
        if (state.availableTokens.some(token => token.id === firstToken.id)) {
            state.select(firstToken.id, 0);
        } else {
            state.move(firstToken.id, 0);
        }
        this.announceArrangement(`Gợi ý: đáp án bắt đầu bằng ký tự ${firstToken.value}.`);
        this.renderArrangementTokens();
        window.showToast(`Gợi ý: Từ bắt đầu bằng kí tự "${firstToken.value}"`, 'info');
    }

    // Handle Write answer submission
    handleWriteSubmit(userText) {
        if (this.isLocked) return;
        this.isLocked = true;

        const correctTerm = this.currentCard.term;
        const isCorrect = userText.trim().toLowerCase() === correctTerm.trim().toLowerCase();

        const submitBtn = document.getElementById('learn-submit-btn');

        if (isCorrect) {
            if (this.arrangementState) this.arrangementState.setAnswerStatus('correct');
            // Play Correct Audio-Visual Feedbacks
            this.playAudioFeedback('correct');
            this.cardContainer.classList.add('correct-feedback');

            this.previousStreak = this.streak;
            this.streak++;
            this.currentCard.level = 2; // Mastered!
            this.currentCard.consecutiveErrors = 0; // Reset errors
            this.updateProgressBar();

            // Remove from missed lists if it was answered correctly in Write mode
            this.missedCards = this.missedCards.filter(c => c.id !== this.currentCard.id);

            // Keep the existing transient success state without rebuilding the question.
            if (submitBtn) {
                submitBtn.style.backgroundColor = 'var(--learn-success)';
                submitBtn.style.color = '#0b0a26';
                submitBtn.textContent = "Chính xác!";
            }

            window.showToast("Tuyệt vời! Bạn đã viết đúng.", "success");

            // Sync mastered progress to DB
            this.syncProgressToDatabase(this.currentCard.id, 1);

            setTimeout(() => {
                this.cardContainer.classList.remove('correct-feedback');
                this.renderCorrectFeedbackView(); // TRANSITION TO HIGH-FIDELITY FEEDBACK SCREEN
            }, 700);
        } else {
            if (this.arrangementState) this.arrangementState.setAnswerStatus('incorrect');
            // Play Incorrect Audio-Visual Feedbacks
            this.playAudioFeedback('incorrect');
            this.cardContainer.classList.add('wrong-feedback');

            this.previousStreak = this.streak;
            this.streak = 0;

            // Track consecutive errors
            this.currentCard.consecutiveErrors = (this.currentCard.consecutiveErrors || 0) + 1;

            setTimeout(() => {
                this.cardContainer.classList.remove('wrong-feedback');
                this.handleIncorrectAnswer(userText);
            }, 700);
        }
    }

    // --- LOGIC KHI TRẢ LỜI SAI HOẶC BẤM KHÔNG BIẾT ---
    handleIncorrectAnswer(userEnteredText) {
        if (this.arrangementState) this.arrangementState.setAnswerStatus('incorrect');
        // Play error warning if clicked "Bạn không biết?" directly without passing through submitBtn flow
        if (userEnteredText === "") {
            this.playAudioFeedback('incorrect');
            this.cardContainer.classList.add('wrong-feedback');

            this.previousStreak = this.streak;
            this.streak = 0;

            this.currentCard.consecutiveErrors = (this.currentCard.consecutiveErrors || 0) + 1;

            setTimeout(() => {
                this.cardContainer.classList.remove('wrong-feedback');
                this.executeIncorrectFlow(userEnteredText);
            }, 700);
        } else {
            this.executeIncorrectFlow(userEnteredText);
        }
    }

    // Separation of state demotion and correction rendering
    executeIncorrectFlow(userEnteredText) {
        this.isLocked = true;
        this.currentCard.level = 0; // Demote level to 0
        this.updateProgressBar();

        // Push card to review list for the current batch
        if (!this.wrongList.some(c => c.id === this.currentCard.id)) {
            this.wrongList.push(this.currentCard);
        }

        // Spaced repetition is part of mixed mode only. Single modes re-queue
        // incorrect cards through wrongList after the linear pass ends.
        if (this.isMixedQuestionMode() && !this.missedCards.some(c => c.id === this.currentCard.id)) {
            this.missedCards.push(this.currentCard);
        }

        this.syncProgressToDatabase(this.currentCard.id, 0); // Sync DB
        this.renderIncorrectFeedbackView(userEnteredText); // Render high-fidelity correction view
    }

    // --- HIGH-FIDELITY FEEDBACK VIEWS (MÀN HÌNH PHẢN HỒI ĐÚNG / SAI) ---

    renderCorrectFeedbackView() {
        this.isInFeedbackState = true;
        this.clearQuestionAlignmentObserver();
        const question = this.currentCard.definition;
        const correctTerm = this.currentCard.term;

        this.cardContainer.innerHTML = `
            <div class="learn-question-header">
                <div class="learn-label">Định nghĩa</div>
                <h2 class="learn-question-text">${question}</h2>
            </div>
            
            <div style="flex-grow: 1; display: flex; flex-direction: column; justify-content: center; gap: 10px;">
                <div class="feedback-correct-title">
                    🎉 ${this.streak} lần đúng liên tiếp!
                </div>

                <!-- Nét liền màu xanh lá bo góc kèm icon Checkmark -->
                <div class="feedback-box-correct">
                    <div class="feedback-icon-circle correct">✓</div>
                    <span class="feedback-word-value">${correctTerm}</span>
                </div>
            </div>

            <div class="feedback-footer-nav" style="justify-content: center;">
                <span class="feedback-instruction-text" style="text-align: center;">
                    Đang chuyển sang câu tiếp theo... Nhấp vào thẻ hoặc nhấn phím bất kỳ để tiếp tục ngay
                </span>
            </div>

            <!-- Thanh tiến trình tự động đếm ngược -->
            <div class="learn-auto-advance-bar"></div>
        `;

        this.syncQuestionAlignment();
        this.setupFeedbackNavigation();
    }

    renderIncorrectFeedbackView(userEnteredText) {
        this.isInFeedbackState = true;
        this.clearQuestionAlignmentObserver();
        const question = this.currentCard.definition;
        const correctTerm = this.currentCard.term;
        const displayWrong = userEnteredText || "Bạn đã bấm 'Bạn không biết?'";

        this.cardContainer.innerHTML = `
            <div class="learn-question-header">
                <div class="learn-label">Định nghĩa</div>
                <h2 class="learn-question-text">${question}</h2>
            </div>
            
            <div style="flex-grow: 1; display: flex; flex-direction: column; justify-content: center; gap: 15px;">
                <div class="feedback-wrong-title">
                    <span style="color: #ff9f43;">Đừng lo, bạn vẫn đang học mà!</span>
                </div>

                <!-- Ô nhập cũ viền đỏ cam, có icon chữ X -->
                <div class="feedback-box-wrong">
                    <div class="feedback-icon-circle wrong">✕</div>
                    <span class="feedback-word-value">${displayWrong}</span>
                </div>

                <!-- Phân vùng "Đáp án đúng" nét đứt xanh lá và checkmark -->
                <div class="feedback-section-title-correct">
                    <span>Đáp án đúng</span>
                </div>
                <div class="feedback-box-dashed-correct">
                    <div class="feedback-icon-circle correct">✓</div>
                    <span class="feedback-word-value">${correctTerm}</span>
                </div>

                <!-- Nút Bỏ qua chống ức chế (Anti-Frustration Skip) -->
                ${this.currentCard.consecutiveErrors >= 3 ? `
                    <button class="feedback-skip-btn" id="feedback-skip-btn">
                        <i class="fa-solid fa-eye-slash"></i> Bỏ qua từ này và học lại sau
                    </button>
                ` : ''}
            </div>

            <div class="feedback-footer-nav">
                <span class="feedback-instruction-text">
                    Nhấp vào câu trả lời đúng hoặc nhấn phím bất kỳ để tiếp tục
                </span>
                <button class="feedback-continue-btn" id="feedback-continue-btn">Tiếp tục</button>
            </div>
        `;

        // Bind Ghi đè (Override) click
        const overrideBtn = document.getElementById('feedback-override-link');
        if (overrideBtn) {
            overrideBtn.onclick = (e) => {
                e.stopPropagation();
                e.preventDefault();
                this.handleOverride();
            };
        }

        // Bind Bỏ qua (Anti-Frustration Skip) click
        const skipBtn = document.getElementById('feedback-skip-btn');
        if (skipBtn) {
            skipBtn.onclick = (e) => {
                e.stopPropagation();
                e.preventDefault();
                this.handleAntiFrustrationSkip();
            };
        }

        this.syncQuestionAlignment();
        this.setupFeedbackNavigation();
    }

    // Set up continuous keyboard/mouse click triggers to proceed
    setupFeedbackNavigation() {
        this.isInFeedbackState = true;

        const handleContinue = (e) => {
            if (e) {
                e.stopPropagation();
                e.preventDefault();
            }
            // Clear the auto-advance timeout
            if (this.autoAdvanceTimeout) {
                clearTimeout(this.autoAdvanceTimeout);
                this.autoAdvanceTimeout = null;
            }
            // Clean/Unbind
            document.removeEventListener('keydown', keypressHandler);
            if (this.cardContainer) {
                this.cardContainer.onclick = null;
            }
            this.isInFeedbackState = false;
            this.loadNextCard();
        };

        const keypressHandler = (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            handleContinue();
        };

        // Start auto-advance if it's the correct feedback screen
        if (this.cardContainer.querySelector('.learn-auto-advance-bar')) {
            if (this.autoAdvanceTimeout) {
                clearTimeout(this.autoAdvanceTimeout);
            }
            this.autoAdvanceTimeout = setTimeout(() => {
                handleContinue();
            }, 1500);
        }

        // Bind continue button
        const contBtn = document.getElementById('feedback-continue-btn');
        if (contBtn) {
            contBtn.onclick = handleContinue;
        }

        // Bind clicking anywhere inside the learn card box
        this.cardContainer.onclick = (e) => {
            // Prevent triggers when clicking buttons
            if (e.target.id === 'feedback-override-link' || e.target.id === 'feedback-skip-btn' || e.target.closest('#feedback-skip-btn')) {
                return;
            }
            handleContinue();
        };

        // Bind pressing any key
        document.removeEventListener('keydown', keypressHandler);
        document.addEventListener('keydown', keypressHandler);

        // Keep a cleanup handler reference if override breaks the screen
        this.feedbackCleanup = () => {
            if (this.autoAdvanceTimeout) {
                clearTimeout(this.autoAdvanceTimeout);
                this.autoAdvanceTimeout = null;
            }
            document.removeEventListener('keydown', keypressHandler);
            this.cardContainer.onclick = null;
            this.isInFeedbackState = false;
        };
    }

    // --- TÍNH NĂNG GHI ĐÈ & BỎ QUA ---

    handleOverride() {
        if (this.feedbackCleanup) {
            this.feedbackCleanup();
        }

        // Restore the streak. Progress is derived from each card's final state.
        this.streak = this.previousStreak + 1;

        // Overwrite Level
        const prevLevel = this.currentCard.level;
        this.currentCard.level = this.isMixedQuestionMode()
            ? Math.min(2, prevLevel + 1)
            : 2;
        this.updateProgressBar();

        // Reset errors
        this.currentCard.consecutiveErrors = 0;

        // If promoted to level 2, sync database
        if (this.currentCard.level === 2) {
            this.syncProgressToDatabase(this.currentCard.id, 1);
        }

        // Remove from missed card lists
        this.missedCards = this.missedCards.filter(c => c.id !== this.currentCard.id);
        this.wrongList = this.wrongList.filter(c => c.id !== this.currentCard.id);

        // Play Correct Audio-Visual Feedbacks again
        this.playAudioFeedback('correct');
        this.cardContainer.classList.add('correct-feedback');

        setTimeout(() => {
            this.cardContainer.classList.remove('correct-feedback');
        }, 1000);

        // Transition immediately to the Correct screen
        this.renderCorrectFeedbackView();
        window.showToast("Đã ghi đè đáp án thành công!", "success");
    }

    handleAntiFrustrationSkip() {
        if (this.feedbackCleanup) {
            this.feedbackCleanup();
        }

        const cardId = this.currentCard.id;

        // Remove from all active batch and spaced repetition queues
        this.sessionQueue = this.sessionQueue.filter(c => c.id !== cardId);
        this.missedCards = this.missedCards.filter(c => c.id !== cardId);
        this.wrongList = this.wrongList.filter(c => c.id !== cardId);

        // Bypass and virtualize as mastered to avoid future frustration
        this.currentCard.level = 2;
        this.currentCard.consecutiveErrors = 0;
        this.updateProgressBar();

        // Sync with database
        this.syncProgressToDatabase(cardId, 1);

        window.showToast("Đã bỏ qua từ này. Bạn sẽ ôn tập lại sau!", "info");

        this.loadNextCard();
    }

    // --- VICTORY & COMPLETED VIEWS ---
    showBatchCompletedScreen() {
        this.isLocked = true;
        this.cardContainer.innerHTML = `
            <div class="learn-correction-panel" style="text-align: center; align-items: center; justify-content: center; min-height: 350px;">
                <div style="font-size: 64px; margin-bottom: 20px;"><i class="fa-solid fa-trophy" style="color: gold;"></i></div>
                <h2 style="font-size: 28px; font-weight: 700; margin: 0 0 10px 0; color: var(--learn-text-primary);">Hoàn thành chặng học!</h2>
                <p style="color: var(--learn-text-secondary); font-size: 16px; margin: 0 0 30px 0; max-width: 450px;">
                    Bạn đã học xong và thành thạo nhóm từ này. Tiếp tục duy trì phong độ để chinh phục các từ tiếp theo nhé!
                </p>
                <button class="learn-continue-btn" id="learn-batch-continue-btn" style="padding: 18px 40px; min-width: 200px;">
                    <span>Học chặng tiếp theo</span> <i class="fa-solid fa-graduation-cap"></i>
                </button>
            </div>
        `;

        document.getElementById('learn-batch-continue-btn').onclick = () => {
            this.startNewSession();
        };
    }

    showOverallVictoryScreen() {
        this.isLocked = true;
        this.updateProgressBar();
        this.cardContainer.innerHTML = `
            <div class="learn-correction-panel" style="text-align: center; align-items: center; justify-content: center; min-height: 400px;">
                <div style="font-size: 80px; margin-bottom: 20px; animation: victoryBounce 1s infinite alternate;">🎉</div>
                <h2 style="font-size: 32px; font-weight: 800; margin: 0 0 10px 0; color: var(--learn-success);">Chúc mừng!</h2>
                <p style="color: var(--learn-text-secondary); font-size: 18px; margin: 0 0 30px 0; max-width: 500px;">
                    Bạn đã học thuộc và hoàn thành 100% tất cả các từ trong bộ thẻ <strong>"${this.deckTitle}"</strong> này!
                </p>
                <div class="learn-victory-actions">
                    <button class="learn-continue-btn learn-victory-action learn-victory-action--secondary" id="learn-reset-study-btn" type="button">
                        <i class="fa-solid fa-rotate-right"></i> Học lại từ đầu
                    </button>
                    <button class="learn-continue-btn learn-victory-action" id="learn-back-sets-btn" type="button">
                        <i class="fa-solid fa-book"></i> Danh sách bộ thẻ
                    </button>
                </div>
            </div>
        `;

        // Handle study again
        document.getElementById('learn-reset-study-btn').onclick = async () => {
            const confirmed = await window.showConfirm("Xác nhận học lại", "Bạn có chắc chắn muốn đặt lại tiến trình học và bắt đầu lại từ đầu không?");
            if (confirmed) {
                try {
                    const response = await fetchWithAuth(`/api/flashcards/set/${this.setId}/reset-progress`, {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                    });

                    if (response.ok) {
                        window.showToast("Đã đặt lại tiến độ! Bắt đầu học lại...", "success");

                        // Reset level array on client
                        this.cards.forEach(c => {
                            c.level = 0;
                            c.consecutiveErrors = 0;
                        });
                        this.progressCounter = 0;
                        this.streak = 0;
                        this.missedCards = [];
                        this.newQuestionsAskedCount = 0;
                        this.reorderInactiveCards();
                        this.startNewSession();
                    }
                } catch (e) {
                    window.showToast("Lỗi kết nối máy chủ!", "error");
                }
            }
        };

        // Go back to sets view
        document.getElementById('learn-back-sets-btn').onclick = () => {
            window.location.href = 'flashcard.html';
        };
    }

    // --- PROGRESS BAR RENDER SYSTEM ---
    updateProgressBar() {
        const total = this.cards.length;
        this.syncProgressCounter();

        // Render segment bar capsules based on the real-time progressCounter
        const numSegments = 6;
        const progressPercent = total > 0 ? (this.progressCounter / total) * 100 : 0;

        this.progressLeft.textContent = this.progressCounter;
        this.progressRight.textContent = total;

        let segmentsHTML = "";

        // Each segment covers (100 / numSegments)%
        const segmentShare = 100 / numSegments;

        for (let i = 0; i < numSegments; i++) {
            const minBound = i * segmentShare;
            const maxBound = (i + 1) * segmentShare;

            let fillWidth = 0;
            if (progressPercent >= maxBound) {
                fillWidth = 100;
            } else if (progressPercent <= minBound) {
                fillWidth = 0;
            } else {
                fillWidth = ((progressPercent - minBound) / segmentShare) * 100;
            }

            segmentsHTML += `
                <div class="learn-progress-segment">
                    <div class="learn-progress-fill-bar" style="width: ${fillWidth}%"></div>
                </div>
            `;
        }

        // Add the Floating flame badge if streak > 0
        if (this.streak > 0) {
            // Position the flame smoothly at the exact overall progress location
            segmentsHTML += `
                <div class="learn-streak-flame" style="left: ${progressPercent}%" title="Chuỗi trả lời đúng liên tục!">
                    <span class="learn-streak-flame-count">${this.streak}</span>
                </div>
            `;
        }

        this.progressSegments.innerHTML = segmentsHTML;
    }

    // --- AUDIO FEEDBACK (ACTUAL MP3 & WEB AUDIO API AS BACKUP) ---
    playAudioFeedback(type) {
        // Try paths with fallback: actual folder, parent, and root paths
        const paths = type === 'correct'
            ? ['../sounds/tich_done.mp3', '/sounds/tich_done.mp3', 'sounds/tich_done.mp3']
            : ['../sounds/fail.mp3', '/sounds/fail.mp3', 'sounds/fail.mp3'];

        let played = false;

        const playNext = (index) => {
            if (index >= paths.length) {
                // If all file paths fail, fallback to Web Audio API synthesis
                this.synthesizeAudioTone(type);
                return;
            }

            try {
                const audio = new Audio(paths[index]);
                audio.play()
                    .then(() => {
                        played = true;
                    })
                    .catch(() => {
                        // Try the next path in sequence
                        playNext(index + 1);
                    });
            } catch (err) {
                playNext(index + 1);
            }
        };

        playNext(0);
    }

    synthesizeAudioTone(type) {
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return;
            const ctx = new AudioContextClass();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);

            const now = ctx.currentTime;
            if (type === 'correct') {
                // Double pleasant high tone (C5 then E5)
                osc.type = 'sine';
                osc.frequency.setValueAtTime(523.25, now);
                gain.gain.setValueAtTime(0.08, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

                osc.frequency.setValueAtTime(659.25, now + 0.12);
                gain.gain.setValueAtTime(0.08, now + 0.12);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

                osc.start(now);
                osc.stop(now + 0.35);
            } else {
                // Low buzzing alarm tone (130Hz sawtooth)
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(130, now);
                gain.gain.setValueAtTime(0.08, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

                osc.start(now);
                osc.stop(now + 0.3);
            }
        } catch (e) {
            console.error("Lỗi tổng hợp âm thanh bằng Web Audio API:", e);
        }
    }

    // --- SCREENSHOT CAPTURING & BUG REPORT SYSTEM ---
    async triggerBugReport() {
        if (typeof html2canvas === 'undefined') {
            window.showToast("Thư viện chụp ảnh màn hình chưa được tải thành công!", "error");
            return;
        }

        window.showToast("Đang chụp ảnh màn hình lỗi...", "info");

        // We capture the study layout card (#learn-card)
        const targetElement = document.getElementById('learn-card') || document.body;

        try {
            const canvas = await html2canvas(targetElement, {
                backgroundColor: '#2e3856',
                logging: false,
                useCORS: true
            });
            const base64Image = canvas.toDataURL("image/png");

            // Open the bug report modal preview overlay
            this.showBugReportModal(base64Image);

        } catch (error) {
            console.error("Lỗi html2canvas:", error);
            window.showToast("Không thể chụp ảnh màn hình lúc này!", "error");
        }
    }

    showBugReportModal(base64Image) {
        // Create modal overlay node
        const overlay = document.createElement('div');
        overlay.className = 'report-modal-overlay';
        overlay.id = 'bug-report-modal';

        overlay.innerHTML = `
            <div class="report-modal-box">
                <h3 class="report-modal-title">
                    <i class="fa-solid fa-bug" style="color: var(--primary);"></i> Báo Cáo Lỗi & Góp Ý
                </h3>
                
                <p style="margin: 0; color: var(--learn-text-secondary); font-size: 13px;">
                    Ảnh chụp khung bài học hiện tại đã được nạp tự động bên dưới:
                </p>

                <!-- Thumbnail -->
                <div class="report-thumbnail-container">
                    <img src="${base64Image}" alt="Ảnh xem trước lỗi" class="report-thumbnail" />
                </div>

                <!-- Text Description -->
                <div style="display: flex; flex-direction: column; gap: 6px;">
                    <label style="font-size: 12px; font-weight: bold; color: var(--learn-text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                        Mô tả chi tiết lỗi gặp phải
                    </label>
                    <textarea class="report-textarea" id="report-description" placeholder="Mô tả cụ thể lỗi để admin hỗ trợ bạn (ví dụ: đáp án bị dịch sai, ký tự pad bị thiếu...)"></textarea>
                </div>

                <!-- Buttons -->
                <div class="report-modal-buttons">
                    <button class="report-btn-cancel" id="report-cancel-btn">Hủy bỏ</button>
                    <button class="report-btn-send" id="report-send-btn">Gửi báo cáo</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const descArea = document.getElementById('report-description');
        const cancelBtn = document.getElementById('report-cancel-btn');
        const sendBtn = document.getElementById('report-send-btn');

        descArea.focus();

        // Close report modal
        cancelBtn.onclick = () => {
            overlay.remove();
        };

        // Submit report to Backend
        sendBtn.onclick = async () => {
            const description = descArea.value.trim();
            if (!description) {
                window.showToast("Vui lòng nhập mô tả lỗi gặp phải!", "warning");
                descArea.focus();
                return;
            }

            sendBtn.disabled = true;
            sendBtn.textContent = "Đang gửi...";

            try {
                const response = await fetchWithAuth('/api/flashcards/report-bug', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${localStorage.getItem('token')}`
                    },
                    body: JSON.stringify({
                        description: description,
                        screenshot: base64Image
                    })
                });

                const data = await response.json();
                if (response.ok && data.success) {
                    window.showToast(data.message, "success");
                    overlay.remove();
                } else {
                    window.showToast(data.error || "Gửi báo cáo lỗi thất bại!", "error");
                    sendBtn.disabled = false;
                    sendBtn.textContent = "Gửi báo cáo";
                }
            } catch (err) {
                console.error("Lỗi khi gửi API report-bug:", err);
                window.showToast("Lỗi kết nối tới máy chủ!", "error");
                sendBtn.disabled = false;
                sendBtn.textContent = "Gửi báo cáo";
            }
        };
    }

    // --- SYNC PROGRESS TO THE DATABASE ---
    async syncProgressToDatabase(cardId, isKnownVal) {
        if (!cardId || !localStorage.getItem('token')) return;

        try {
            // Call express server endpoint
            fetchWithAuth('/api/flashcards/update-progress', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({ cardId: cardId, isKnown: isKnownVal })
            });

            // Keep the local cache of flashcard.js updated in case the user switches back to flashcards tab
            if (window.currentVocabList) {
                const matchedCard = window.currentVocabList.find(c => c.id === cardId);
                if (matchedCard) {
                    matchedCard.is_known = isKnownVal;
                    matchedCard.sessionState = isKnownVal === 1 ? 'known' : 'learning';
                }
            }
        } catch (e) {
            console.error("Lỗi đồng bộ DB:", e);
        }
    }

    // --- HELPER METHODS ---
    shuffleArray(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
    }
}

/* =========================================================
   INTEGRATION MANAGER & TAB EVENT HANDLERS
========================================================= */
document.addEventListener("DOMContentLoaded", () => {
    const tabFlashcard = document.getElementById('tab-flashcard');
    const tabLearn = document.getElementById('tab-learn');
    const tabListening = document.getElementById('tab-listening');

    // Sử dụng tham chiếu an toàn từ window.fcComponents
    const learnWrapper = window.fcComponents?.learnWrapper || document.getElementById('learn-wrapper');
    const listeningWrapper = document.getElementById('listening-wrapper');
    const fcHeader = window.fcComponents?.header || document.querySelector('#flashcard-wrapper .qz-header');
    const fcStats = window.fcComponents?.stats || document.querySelector('#flashcard-wrapper .qz-stats');
    const fcScene = window.fcComponents?.scene || document.querySelector('#flashcard-wrapper .fc-scene');
    const fcControls = window.fcComponents?.controls || document.querySelector('#flashcard-wrapper .qz-controls');

    let learnInstance = null;
    let listeningInstance = null;

    function destroyListening() {
        if (listeningInstance && typeof listeningInstance.destroy === 'function') {
            listeningInstance.destroy();
        }
        listeningInstance = null;
        if (listeningWrapper) listeningWrapper.remove();
    }

    function destroyLearning() {
        if (learnInstance && typeof learnInstance.destroy === 'function') {
            learnInstance.destroy();
        }
        learnInstance = null;
    }

    function setActiveTab(activeTab) {
        [tabFlashcard, tabLearn, tabListening].forEach(tab => {
            if (tab) {
                const isActive = tab === activeTab;
                tab.classList.toggle('active', isActive);
                tab.setAttribute('aria-pressed', String(isActive));
            }
        });
    }

    function switchTab(mode) {
        const wrapper = document.getElementById('flashcard-wrapper') || window.fcComponents?.wrapper;
        if (!wrapper) return;

        if (mode === 'flashcard') {
            setActiveTab(tabFlashcard);
            destroyListening();
            destroyLearning();

            // Gỡ bỏ hoàn toàn (Unmount) chế độ Học thông minh ra khỏi cây DOM
            if (learnWrapper) {
                learnWrapper.remove();
            }

            // Gắn lại (Mount) các thành phần của chế độ Thẻ ghi nhớ vào DOM
            if (fcHeader && !fcHeader.isConnected) wrapper.appendChild(fcHeader);
            if (fcStats && !fcStats.isConnected) wrapper.appendChild(fcStats);
            if (fcScene && !fcScene.isConnected) wrapper.appendChild(fcScene);
            if (fcControls && !fcControls.isConnected) wrapper.appendChild(fcControls);

            // Đảm bảo hiển thị CSS đúng
            if (fcHeader) fcHeader.style.display = 'flex';
            if (fcStats) fcStats.style.display = 'flex';
            if (fcScene) fcScene.style.display = 'block';
            if (fcControls) fcControls.style.display = 'flex';

            // Reset and trigger auto-hide shortcut bar after 2 seconds
            if (fcScene) {
                fcScene.classList.remove('hide-shortcut');
                if (window.shortcutTimeout) clearTimeout(window.shortcutTimeout);
                window.shortcutTimeout = setTimeout(() => {
                    fcScene.classList.add('hide-shortcut');
                }, 2000);
            }

            // Remove the smart-learning layout state from both scrolling roots.
            document.body.classList.remove('learn-active-page');
            document.documentElement.classList.remove('learn-active-page');
            document.body.classList.remove('listening-active-page');
            document.documentElement.classList.remove('listening-active-page');

            // Sync counts on flashcard stats view
            if (window.currentVocabList) {
                const elLearning = document.getElementById('count-learning');
                const elKnown = document.getElementById('count-known');
                if (elLearning && elKnown) {
                    elLearning.textContent = window.currentVocabList.filter(c => c.sessionState === 'learning').length;
                    elKnown.textContent = window.currentVocabList.filter(c => c.sessionState === 'known').length;
                }
            }
        } else if (mode === 'learn') {
            destroyListening();
            destroyLearning();
            const cardsLength = window.currentVocabList ? window.currentVocabList.length : 0;
            if (cardsLength < 4) {
                window.showToast("Chế độ Học thông minh yêu cầu bộ thẻ phải có tối thiểu từ 4 từ trở lên để tạo các đáp án trắc nghiệm. Vui lòng bổ sung thêm thẻ hoặc chọn chế độ học khác!", "warning");
                setActiveTab(tabFlashcard);
                return;
            }

            setActiveTab(tabLearn);

            // Gỡ bỏ hoàn toàn (Unmount) chế độ Thẻ ghi nhớ ra khỏi cây DOM
            if (fcHeader) fcHeader.remove();
            if (fcStats) fcStats.remove();
            if (fcScene) fcScene.remove();
            if (fcControls) fcControls.remove();

            // Gắn lại (Mount) chế độ Học thông minh vào DOM
            if (learnWrapper && !learnWrapper.isConnected) {
                wrapper.appendChild(learnWrapper);
            }

            if (learnWrapper) learnWrapper.style.display = 'flex';

            // Mark both scrolling roots so mobile CSS can allow Smart Learn to grow
            // beyond the viewport without changing the fixed Flashcard layout.
            document.body.classList.add('learn-active-page');
            document.documentElement.classList.add('learn-active-page');
            document.body.classList.remove('listening-active-page');
            document.documentElement.classList.remove('listening-active-page');

            // Launch LearnMode instance
            if (window.currentVocabList && window.currentVocabList.length > 0) {
                learnInstance = new LearnMode(
                    window.currentVocabList,
                    window.currentSetId,
                    window.currentDeckTitle
                );
            } else {
                const learnCard = document.getElementById('learn-card');
                if (learnCard) {
                    learnCard.innerHTML = `<p style="color: var(--learn-text-secondary); text-align: center;">Chưa tải được dữ liệu bộ thẻ. Vui lòng bấm vào danh sách bộ thẻ bên dưới để tải lại.</p>`;
                }
            }
        } else if (mode === 'listening') {
            const cards = window.currentVocabList || [];
            setActiveTab(tabListening);
            destroyLearning();
            if (fcHeader) fcHeader.remove();
            if (fcStats) fcStats.remove();
            if (fcScene) fcScene.remove();
            if (fcControls) fcControls.remove();
            if (learnWrapper) learnWrapper.remove();
            destroyListening();
            if (listeningWrapper && !listeningWrapper.isConnected) wrapper.appendChild(listeningWrapper);
            if (listeningWrapper) listeningWrapper.hidden = false;
            document.body.classList.remove('learn-active-page');
            document.documentElement.classList.remove('learn-active-page');
            document.body.classList.add('listening-active-page');
            document.documentElement.classList.add('listening-active-page');
            listeningInstance = new window.ListeningMode(cards, window.currentSetId, () => switchTab('flashcard'));
        }
    }

    if (tabFlashcard && tabLearn) {
        tabFlashcard.onclick = () => switchTab('flashcard');
        tabLearn.onclick = () => switchTab('learn');
        if (tabListening) tabListening.onclick = () => switchTab('listening');
    }

    // Expose hook to initialize Learn Mode when a deck is loaded/reloaded
    window.onDeckLoaded = (vocabList, setId, deckTitle) => {
        // If the user is currently on the learn tab, auto-reload the learn session
        if (tabLearn && tabLearn.classList.contains('active')) {
            if (vocabList && vocabList.length < 4) {
                window.showToast("Chế độ Học thông minh yêu cầu bộ thẻ phải có tối thiểu từ 4 từ trở lên để tạo các đáp án trắc nghiệm. Vui lòng bổ sung thêm thẻ hoặc chọn chế độ học khác!", "warning");
                switchTab('flashcard');
            } else {
                destroyLearning();
                learnInstance = new LearnMode(vocabList, setId, deckTitle);
            }
        } else if (tabListening && tabListening.classList.contains('active')) {
            switchTab('listening');
        } else {
            // Auto switch back to default flashcard tab when a completely new deck is loaded
            switchTab('flashcard');
        }
    };
});
