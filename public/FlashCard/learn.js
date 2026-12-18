/* =========================================================
   QUIZLET SMART LEARN MODE - STATE MANAGEMENT & LOGIC
   Fully modular implementation for StudyNihongoWeb
========================================================= */

// Keeps the view that innerHTML just replaced on screen for one short exit slide (no ids, inert, not clickable).
function slideOutReplacedView(card, records) {
    // A graded view replaces its own question in place: no slide.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || card.classList.contains('is-graded')) return;
    const removed = records.flatMap(record => [...record.removedNodes]).filter(node => node.nodeType === 1);
    if (!removed.length || !card.isConnected || !card.childElementCount || !card.offsetWidth) return;
    card.parentElement.querySelectorAll(':scope > .learn-card-ghost').forEach(old => old.remove());
    const ghost = card.cloneNode(false);
    ghost.removeAttribute('id');
    ghost.removeAttribute('data-exit-motion');
    ghost.classList.remove('correct-feedback', 'wrong-feedback', 'is-graded');
    ghost.classList.add('learn-card-ghost');
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.append(...removed);
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    Object.assign(ghost.style, {
        top: `${card.offsetTop}px`, left: `${card.offsetLeft}px`,
        width: `${card.offsetWidth}px`, height: `${card.offsetHeight}px`
    });
    card.after(ghost);
    setTimeout(() => ghost.remove(), 160);
}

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

        // Display only (summary screens): never read by the queue or level logic.
        this.longestStreak = 0;
        this.errorCounts = new Map();     // card id -> times wrong this visit
        this.roundMissed = new Map();     // card id -> card, wrong in the current round
        this.roundFirstTry = new Set();   // card ids right on the first try this round
        this.roundNumber = 0;
        this.choiceGraded = false;        // the tiles were already graded on click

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
        return window.textFromHtml(html);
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
        document.querySelectorAll('#learn-mode-toggle-btn').forEach(btn => { btn.outerHTML = this.studyToggleMarkup(); });
        const toggleBtn = document.getElementById('learn-mode-toggle-btn');
        if (toggleBtn) { toggleBtn.onclick = () => this.toggleStudyMode(); toggleBtn.focus(); }
    }

    // --- SHARED VIEW PIECES ---
    icon(name) {
        return `<svg class="learn-ic" aria-hidden="true" focusable="false"><use href="#lm-i-${name}"/></svg>`;
    }

    studyToggleMarkup() {
        const shuffled = this.studyMode === 'shuffle';
        const label = shuffled ? 'Thứ tự: xáo trộn. Bấm để học tuần tự' : 'Thứ tự: tuần tự. Bấm để xáo trộn';
        return `<button type="button" class="learn-tool" id="learn-mode-toggle-btn" aria-label="${label}" title="${label}">${this.icon(shuffled ? 'shuffle' : 'order')}<span>${shuffled ? 'Xáo trộn' : 'Tuần tự'}</span></button>`;
    }

    directionMarkup() {
        const review = this.isReviewQuestion ? '<span class="learn-dir-review">Ôn lại</span>' : '';
        return `<p class="learn-dir">${review}Nghĩa ${this.icon('arrow')} Từ tiếng Nhật</p>`;
    }

    promptMarkup() {
        return `<h2 class="learn-question-text"><span>${window.escapeHtml(this.currentCard.definition)}</span></h2>`;
    }

    sayButtonMarkup(term) {
        const safe = window.escapeHtml(term);
        return `<button type="button" class="learn-say" data-say="${safe}" aria-label="Nghe ${safe}" title="Nghe phát âm">${this.icon('speak')}</button>`;
    }

    // Tools row: labelled on wide screens, icons with aria-labels on phones; "Không biết" always keeps its words.
    toolsMarkup({ hint = false } = {}) {
        return `
            <div class="learn-footer">
                <button type="button" class="learn-tool" id="learn-report-btn" aria-label="Báo lỗi câu hỏi" title="Báo lỗi câu hỏi">${this.icon('flag')}<span>Báo lỗi</span></button>
                ${this.studyToggleMarkup()}
                ${hint ? `<button type="button" class="learn-tool" id="learn-show-hint-btn" aria-label="Gợi ý chữ đầu" title="Gợi ý chữ đầu">${this.icon('bulb')}<span>Gợi ý</span></button>` : ''}
                <button type="button" class="learn-tool learn-tool--dk" id="learn-dont-know-btn">${this.icon('dk')}<span>Không biết</span></button>
            </div>`;
    }

    sealMarkup() {
        return '<span class="learn-seal" lang="ja" aria-hidden="true">正</span>';
    }

    loopMarkup() {
        return '<svg class="learn-loop" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path pathLength="1" vector-effect="non-scaling-stroke" d="M8 21C6 9 30 3 52 3s42 5 43 16c1 12-24 17-48 17S3 32 4 18C5 10 18 6 30 5"/></svg>';
    }

    // Every card view goes through here. A graded view stays in place (no slide) and, when settled, replays nothing.
    setCardView(html, { graded = false, settled = false } = {}) {
        this.cardContainer.classList.toggle('is-graded', graded);
        this.cardContainer.classList.toggle('is-settled', settled);
        this.cardContainer.innerHTML = html;
        this.cardContainer.querySelectorAll('.learn-say').forEach(btn => {
            btn.onclick = (e) => { e.stopPropagation(); this.speak(btn.dataset.say, btn); };
        });
        this.fitToScreen();
    }

    // Display only: while the view runs past the screen, lower --fit (room and type; tap targets keep 2.75rem,
    // see learn.css) until it fits. reset=false only shrinks, so slips never grow under the finger mid-word.
    fitToScreen({ reset = true } = {}) {
        const wrap = this.wrapper;
        if (!wrap || !wrap.isConnected || wrap.style.display === 'none') return;
        const main = wrap.closest('.main-content');
        const box = main && /auto|scroll|hidden/.test(getComputedStyle(main).overflowY) ? main : null;   // desktop scrolls .main-content, phones the page
        // The wrapper stretches with the page, so measure what it holds: the card plus the wrapper's bottom padding.
        const overflow = () => {
            const bottom = this.cardContainer.getBoundingClientRect().bottom + parseFloat(getComputedStyle(wrap).paddingBottom);
            return box
                ? bottom - box.getBoundingClientRect().top + box.scrollTop - box.clientHeight
                : bottom + window.scrollY - window.innerHeight;
        };
        // Sizes must land at once to be measured: any transition (even the 0.01ms reduced-motion one) would report the old size.
        wrap.classList.add('is-fitting');
        let fit = reset ? 1 : Number(wrap.style.getPropertyValue('--fit')) || 1;
        wrap.style.setProperty('--fit', String(fit));
        while (overflow() > 0.5 && fit > 0.5) {
            fit = Math.round((fit - 0.05) * 100) / 100;
            wrap.style.setProperty('--fit', String(fit));
        }
        wrap.getBoundingClientRect();   // settle before transitions come back, so nothing animates to the new size
        wrap.classList.remove('is-fitting');
    }

    speak(text, btn) {
        if (!text || typeof window.speakText !== 'function') return;
        btn?.classList.add('is-playing');
        const stop = () => btn?.classList.remove('is-playing');
        if (!window.speakText(text, 'ja-JP', { onend: stop, onerror: stop })) stop();
    }

    announce(message) {
        const live = document.getElementById('learn-live');
        if (!live) return;
        live.textContent = '';
        setTimeout(() => { live.textContent = message; }, 120);   // after the re-render, so it is read once
    }

    // The 正 stamp's "cộp" (the same sound as Đã biết in Thẻ ghi nhớ) and a few sakuga ticks round the seal.
    celebrate(seal) {
        const fcfx = window.FcFx, fx = window.SakugaFX;
        fcfx?.prime();
        if (!seal || !fx || fx.calm) return;
        fcfx?.theme();
        setTimeout(() => {
            if (!seal.isConnected) return;
            fcfx?.tone({ from: 190, to: 58, length: 0.15, gain: 1, click: 0.45 });
            const c = fx.at(seal);
            fx.ticks(c.x, c.y, { n: 3, r: c.w * 0.75, len: 11, dir: -2.3, fan: 0.4, life: 0.34 });
            fx.ticks(c.x, c.y, { n: 2, r: c.w * 0.75, len: 10, dir: -0.5, fan: 0.4, life: 0.32 });
            fx.kira(c.x + c.w * 0.7, c.y - c.h * 0.55, { r: 8, life: 0.5 });
        }, 200);   // the seal's stamp lands about here
    }

    initializeUIElements() {
        this.wrapper = document.getElementById('learn-wrapper');
        this.cardContainer = document.getElementById('learn-card');
        // Display only: each replaced view slides out as a ghost while the new one slides in. One observer per element.
        if (this.cardContainer && !this.cardContainer.dataset.exitMotion) {
            this.cardContainer.dataset.exitMotion = 'on';
            const card = this.cardContainer;
            new MutationObserver(records => slideOutReplacedView(card, records)).observe(card, { childList: true });
        }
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

        // Re-fit after rotation, window resizes and the phone toolbar showing or hiding (one pass per frame).
        this.resizeHandler = () => {
            if (this.resizeFrame) return;
            this.resizeFrame = requestAnimationFrame(() => { this.resizeFrame = null; this.fitToScreen(); });
        };
        window.addEventListener('resize', this.resizeHandler);
        // The card can still grow after a render (a web font arriving, a line re-wrapping): shrink again, never grow.
        if (typeof ResizeObserver === 'function' && this.cardContainer) {
            this.fitObserver = new ResizeObserver(() => {
                if (this.fitFrame) return;
                this.fitFrame = requestAnimationFrame(() => { this.fitFrame = null; this.fitToScreen({ reset: false }); });
            });
            this.fitObserver.observe(this.cardContainer);
            const top = document.getElementById('learn-top');
            if (top) this.fitObserver.observe(top);
        }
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

        this.roundMissed = new Map();
        this.roundFirstTry = new Set();
        this.roundNumber += 1;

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
        this.choiceGraded = false;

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
        this.currentOptions = options;
        this.selectedOption = null;

        this.setCardView(`
            ${this.directionMarkup()}
            ${this.promptMarkup()}
            <div class="learn-options-grid" role="group" aria-label="Chọn từ đúng">
                ${options.map((opt, i) => `
                    <button type="button" class="learn-option-btn" data-option="${window.escapeHtml(opt)}">
                        <span class="learn-option-number" aria-hidden="true">${i + 1}</span>
                        <span class="learn-option-text" lang="ja">${window.escapeHtml(opt)}</span>
                    </button>
                `).join('')}
            </div>
            <p class="learn-keys"><kbd>1</kbd>–<kbd>4</kbd> chọn đáp án</p>
            ${this.toolsMarkup()}
        `);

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

        this.selectedOption = selectedOption;
        this.choiceGraded = true;
        const grid = this.cardContainer.querySelector('.learn-options-grid');
        grid?.classList.add('is-graded');
        const optionBtns = this.cardContainer.querySelectorAll('.learn-option-btn');
        optionBtns.forEach(btn => {
            const optVal = btn.getAttribute('data-option');
            btn.setAttribute('aria-disabled', 'true');
            if (optVal === correctTerm) {
                btn.classList.add('correct');
                if (isCorrect) btn.insertAdjacentHTML('beforeend', this.sealMarkup());
                else btn.querySelector('.learn-option-text')?.insertAdjacentHTML('beforeend', this.loopMarkup());
            } else if (btn === clickedBtn && !isCorrect) {
                btn.classList.add('wrong');
            } else {
                btn.classList.add('is-dim');
            }
        });
        if (isCorrect) this.celebrate(this.cardContainer.querySelector('.learn-option-btn.correct .learn-seal'));

        if (isCorrect) {
            // Play Correct Audio-Visual Feedbacks
            this.playAudioFeedback('correct');
            this.cardContainer.classList.add('correct-feedback');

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
            // The how-to sits in the empty answer line and, for screen readers, in a hidden description;
            // a block that shows then collapses would push the card past the screen and jump the layout.
            isInstructionVisible: false,
            distractorValues: this.generateArrangementDistractorValues(this.currentCard)
        });

        this.setCardView(`
            ${this.directionMarkup()}
            ${this.promptMarkup()}
            <div class="learn-write-area learn-arrangement" id="learn-arrangement">
                <section class="learn-arrangement-section" aria-labelledby="learn-arrangement-answer-label">
                    <div class="learn-arrangement-heading">
                        <h3 class="learn-arrangement-title" id="learn-arrangement-answer-label">Đáp án của bạn</h3>
                        <p class="ds-visually-hidden" id="learn-arrangement-instruction">Chạm ký tự để xếp đáp án. Kéo ký tự trong đáp án để đổi vị trí; dùng Alt + mũi tên trái/phải khi dùng bàn phím.</p>
                    </div>
                    <div class="learn-arrangement-answer" id="learn-arrangement-answer" role="list" aria-describedby="learn-arrangement-instruction"></div>
                </section>

                <section class="learn-arrangement-section" aria-labelledby="learn-arrangement-bank-label">
                    <h3 class="learn-arrangement-title" id="learn-arrangement-bank-label">Mảnh chữ</h3>
                    <div class="learn-arrangement-bank" id="learn-arrangement-bank" role="list"></div>
                </section>
                <p class="learn-arrangement-live" id="learn-arrangement-live" aria-live="polite" aria-atomic="true"></p>
            </div>
            ${this.toolsMarkup({ hint: true })}
            <div class="learn-actions">
                <button class="learn-btn learn-submit-btn" id="learn-submit-btn" type="button" disabled>Kiểm tra <kbd>Enter</kbd></button>
            </div>
        `);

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
        if (this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
        if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
        if (this.fitFrame) cancelAnimationFrame(this.fitFrame);
        this.fitObserver?.disconnect();
        this.wrapper?.style.removeProperty('--fit');
    }

    renderArrangementTokens() {
        const state = this.arrangementState;
        if (!state || !this.cardContainer) return;

        const answer = this.cardContainer.querySelector('#learn-arrangement-answer');
        const bank = this.cardContainer.querySelector('#learn-arrangement-bank');
        const submitBtn = this.cardContainer.querySelector('#learn-submit-btn');
        if (!answer || !bank || !submitBtn) return;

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
        this.fitToScreen({ reset: false });   // a slip moving between rows can change the height
    }

    createArrangementAnswerMarkup(state) {
        return state.selectedTokens.map(token => this.createArrangementTokenMarkup(token, 'answer')).join('')
            || `<p class="learn-arrangement-empty">${window.matchMedia('(pointer: coarse)').matches
                ? 'Chạm ký tự theo đúng thứ tự, kéo để đổi chỗ.'
                : 'Bấm ký tự theo đúng thứ tự; kéo hoặc Alt + ←/→ để đổi chỗ.'}</p>`;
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
                    <span aria-hidden="true" lang="ja">${value}</span>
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
            // Within a slip's row only x decides; a hand that wobbles above the slip's middle is still on that row.
            const isOnRow = clientY >= rect.top && clientY <= rect.bottom;
            if (isOnRow ? clientX < rect.left + (rect.width / 2) : clientY < rect.top) return index;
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

            this.streak++;
            this.currentCard.level = 2; // Mastered!
            this.currentCard.consecutiveErrors = 0; // Reset errors
            this.updateProgressBar();

            // Remove from missed lists if it was answered correctly in Write mode
            this.missedCards = this.missedCards.filter(c => c.id !== this.currentCard.id);

            // Keep the existing transient success state without rebuilding the question.
            if (submitBtn) {
                submitBtn.classList.add('is-right');
                submitBtn.textContent = "Chính xác!";
            }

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
        this.roundMissed.set(this.currentCard.id, this.currentCard);
        this.errorCounts.set(this.currentCard.id, (this.errorCounts.get(this.currentCard.id) || 0) + 1);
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

    // The answer area of a feedback view: the question's own tiles (or slip lines), graded where they stand.
    gradedAnswerMarkup(isRight, userEnteredText = '') {
        const term = this.currentCard.term;
        const say = this.sayButtonMarkup(term);
        if (this.currentMode === 'choice' && this.currentOptions) {
            const tiles = this.currentOptions.map((opt, i) => {
                const text = window.escapeHtml(opt);
                const num = `<span class="learn-option-number" aria-hidden="true">${i + 1}</span>`;
                if (opt === term) {
                    return isRight
                        ? `<div class="learn-option-btn correct">${num}<span class="learn-option-text" lang="ja">${text}</span>${this.sealMarkup()}${say}</div>`
                        : `<div class="learn-option-btn correct">${num}<span class="learn-option-text" lang="ja">${text}${this.loopMarkup()}</span>${say}</div>`;
                }
                if (!isRight && opt === this.selectedOption) {
                    return `<div class="learn-option-btn wrong">${num}<span class="learn-option-text" lang="ja">${text}</span><span class="learn-flag">Bạn chọn</span></div>`;
                }
                return `<div class="learn-option-btn is-dim">${num}<span class="learn-option-text" lang="ja">${text}</span></div>`;
            }).join('');
            return `<div class="learn-options-grid is-graded">${tiles}</div>`;
        }
        const state = this.arrangementState;
        const slips = values => values.map(value => `<span class="learn-slip" lang="ja">${window.escapeHtml(value)}</span>`).join('');
        const right = state?.originalTokens?.length ? state.originalTokens.map(token => token.value) : Array.from(term);
        const mine = state?.selectedTokens?.length ? state.selectedTokens.map(token => token.value) : Array.from(userEnteredText);
        const mineLine = !isRight && mine.length
            ? `<section class="learn-arrangement-section"><h3 class="learn-arrangement-title">Bạn xếp</h3><div class="learn-slot-line is-wrong">${slips(mine)}</div></section>`
            : '';
        return `<div class="learn-arrangement is-graded">${mineLine}
            <section class="learn-arrangement-section"><h3 class="learn-arrangement-title">Đáp án đúng</h3><div class="learn-slot-line is-right">${slips(right)}${isRight ? this.sealMarkup() : ''}${say}</div></section>
        </div>`;
    }

    renderCorrectFeedbackView() {
        this.isInFeedbackState = true;
        this.clearQuestionAlignmentObserver();
        // Choice tiles were already graded and stamped on click; the view only adds the actions.
        const settled = this.currentMode === 'choice' && this.choiceGraded;
        this.longestStreak = Math.max(this.longestStreak, this.streak);
        if (!this.roundMissed.has(this.currentCard.id)) this.roundFirstTry.add(this.currentCard.id);

        this.setCardView(`
            <p class="learn-verdict is-right">${this.icon('check')} Chính xác!</p>
            ${this.promptMarkup()}
            ${this.gradedAnswerMarkup(true)}
            <p class="learn-keys">Bấm phím bất kỳ để sang câu ngay</p>
            <div class="learn-footer learn-footer--act">
                <button type="button" class="learn-btn" id="feedback-continue-btn">Câu tiếp theo ${this.icon('arrow')} <kbd>Enter</kbd><span class="learn-auto-advance-bar" aria-hidden="true"></span></button>
            </div>
        `, { graded: true, settled });

        if (!settled) this.celebrate(this.cardContainer.querySelector('.learn-seal'));
        this.announce(`Chính xác: ${this.currentCard.term}.`);
        this.syncQuestionAlignment();
        this.setupFeedbackNavigation();
    }

    renderIncorrectFeedbackView(userEnteredText) {
        this.isInFeedbackState = true;
        this.clearQuestionAlignmentObserver();
        const term = window.escapeHtml(this.currentCard.term);
        const dontKnow = !userEnteredText;
        const isChoice = this.currentMode === 'choice';
        const settled = isChoice && this.choiceGraded;
        const verdict = dontKnow ? `Đáp án là <span lang="ja">${term}</span>`
            : isChoice ? `Chưa đúng, đáp án là <span lang="ja">${term}</span>` : 'Chưa đúng';

        this.setCardView(`
            <p class="learn-verdict is-wrong">${this.icon('x')} ${verdict}</p>
            ${this.promptMarkup()}
            ${this.gradedAnswerMarkup(false, userEnteredText)}
            <div class="learn-footer learn-footer--act">
                <button type="button" class="learn-btn" id="feedback-continue-btn">Tiếp tục <kbd>Enter</kbd></button>
                ${this.currentCard.consecutiveErrors >= 3 ? '<button type="button" class="learn-btn learn-btn--skip" id="feedback-skip-btn">Sai 3 lần liền: bỏ qua từ này, học lại sau</button>' : ''}
            </div>
        `, { graded: true, settled });
        this.announce(`${dontKnow ? 'Đáp án là' : 'Chưa đúng. Đáp án là'} ${this.currentCard.term}.`);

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
            if (['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
            if (e.target.closest?.('button') && (e.key === 'Enter' || e.key === ' ')) return;   // the button's own click runs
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
            if (e.target.closest('#feedback-skip-btn, .learn-say')) {
                return;
            }
            handleContinue();
        };

        // Bind pressing any key
        document.removeEventListener('keydown', keypressHandler);
        document.addEventListener('keydown', keypressHandler);

        // Keep a cleanup handler so skipping or a new render can tear this screen down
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

    // --- TÍNH NĂNG BỎ QUA ---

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
    // A list of words with a listen button each (summary screens).
    wordListMarkup(title, cards, tag = () => '') {
        if (!cards.length) return '';
        return `
            <div class="learn-missed">
                <h3>${title}</h3>
                <ul>${cards.map(card => `
                    <li><p class="learn-word"><b lang="ja">${window.escapeHtml(card.term)}</b><span>${window.escapeHtml(card.definition)}</span>${tag(card)}</p>${this.sayButtonMarkup(card.term)}</li>`).join('')}
                </ul>
            </div>`;
    }

    figureMarkup(value, label, { of = null, tone = '' } = {}) {
        return `<div class="learn-figure${tone ? ` is-${tone}` : ''}"><strong><span data-count-to="${value}">${value}</span>${of === null ? '' : `<small> / ${of}</small>`}</strong><small>${label}</small></div>`;
    }

    showBatchCompletedScreen() {
        this.isLocked = true;
        this.syncProgressCounter();
        const left = this.cards.filter(card => card.level < 2).length;
        const missed = [...this.roundMissed.values()];
        this.setCardView(`
            <div class="learn-summary">
                <div class="learn-bigseal is-pass" lang="ja" aria-hidden="true">合格</div>
                <h2 class="learn-summary-title">Xong lượt ${this.roundNumber}</h2>
                <p class="learn-summary-text">Lượt tới còn ${left} từ chưa thuộc, gồm cả các từ bạn vừa sai.</p>
                <div class="learn-big">
                    ${this.figureMarkup(this.progressCounter, 'Đã thuộc', { of: this.cards.length })}
                    ${this.figureMarkup(this.roundFirstTry.size, 'Đúng ngay lần đầu', { tone: 'moss' })}
                    ${this.figureMarkup(missed.length, 'Phải làm lại', { tone: 'shu' })}
                </div>
                ${this.wordListMarkup('Từ bạn đã sai trong lượt này', missed)}
                <div class="learn-actions">
                    <button type="button" class="learn-btn" id="learn-batch-continue-btn">Học lượt tiếp theo ${this.icon('arrow')} <kbd>Enter</kbd></button>
                </div>
            </div>
        `);
        this.announce(`Xong lượt ${this.roundNumber}. Đã thuộc ${this.progressCounter} trên ${this.cards.length} từ.`);

        const next = document.getElementById('learn-batch-continue-btn');
        next.onclick = () => {
            this.startNewSession();
        };
        next.focus({ preventScroll: true });
        this.celebrateSummary();
    }

    // Count the figures up from 0, stamp the seal with its "cộp" and a few ticks. Display only; skipped under reduced motion.
    celebrateSummary() {
        const panel = this.cardContainer.querySelector('.learn-summary');
        if (!panel || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        panel.querySelectorAll('[data-count-to]').forEach(el => {
            const target = Number(el.dataset.countTo) || 0;
            const start = performance.now();
            const step = (now) => {
                if (!el.isConnected) return;
                const t = Math.min(1, (now - start) / 800);
                el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3)));
                if (t < 1) requestAnimationFrame(step);
            };
            el.textContent = '0';
            requestAnimationFrame(step);
        });
        this.celebrate(panel.querySelector('.learn-bigseal'));
    }

    showOverallVictoryScreen() {
        this.isLocked = true;
        this.updateProgressBar();
        const hardest = [...this.errorCounts.entries()]
            .sort((a, b) => b[1] - a[1]).slice(0, 5)
            .map(([id]) => this.cards.find(card => card.id === id)).filter(Boolean);
        const title = this.deckTitle ? ` “${window.escapeHtml(this.deckTitle)}”` : '';
        this.setCardView(`
            <div class="learn-summary learn-summary--victory">
                <div class="learn-bigseal" lang="ja" aria-hidden="true">完</div>
                <h2 class="learn-summary-title">Bạn đã thuộc cả bộ${title}</h2>
                <p class="learn-summary-text">${this.cards.length} từ. Sau vài ngày hãy ôn lại để nhớ lâu.</p>
                <div class="learn-big">
                    ${this.figureMarkup(this.cards.length, 'Đã thuộc', { of: this.cards.length, tone: 'moss' })}
                    ${this.figureMarkup(this.longestStreak, 'Chuỗi đúng dài nhất')}
                </div>
                ${this.wordListMarkup('Từ khó nhất (sai nhiều lần)', hardest, card => ` <span class="learn-word-tag">sai ${this.errorCounts.get(card.id)}</span>`)}
                <div class="learn-actions" style="--cols: 2">
                    <button type="button" class="learn-btn learn-btn--2" id="learn-reset-study-btn">${this.icon('redo')} Học lại từ đầu</button>
                    <button type="button" class="learn-btn" id="learn-back-sets-btn">${this.icon('deck')} Về danh sách bộ thẻ</button>
                </div>
            </div>
        `);
        this.announce(`Bạn đã thuộc cả bộ, ${this.cards.length} từ.`);
        this.celebrateSummary();

        // Handle study again
        document.getElementById('learn-reset-study-btn').onclick = async () => {
            const confirmed = await window.showConfirm("Xác nhận học lại", "Bạn có chắc chắn muốn đặt lại tiến trình học và bắt đầu lại từ đầu không?");
            if (confirmed) {
                try {
                    const response = await fetchWithAuth(`/api/flashcards/set/${this.setId}/reset-progress`, {
                        method: 'POST',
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
    // One segment per lượt (batch of 7), each as wide as its number of words, filled in order.
    updateProgressBar() {
        const total = this.cards.length;
        this.syncProgressCounter();
        const known = this.progressCounter;
        const progressPercent = total > 0 ? (known / total) * 100 : 0;

        this.progressLeft.textContent = known;
        this.progressRight.textContent = total;

        const sizes = [];
        for (let left = total; left > 0; left -= this.batchSize) sizes.push(Math.min(this.batchSize, left));
        if (this.progressSegments.children.length !== sizes.length) {
            this.progressSegments.innerHTML = sizes.map(n => `<span class="learn-progress-segment" style="--n: ${n}"></span>`).join('');
        }

        let rest = known;
        let now = -1;
        sizes.forEach((n, i) => {
            const segment = this.progressSegments.children[i];
            const filled = Math.max(0, Math.min(n, rest));
            rest -= filled;
            const wasComplete = segment.classList.contains('is-complete');
            segment.style.setProperty('--fill', filled / n);
            segment.classList.toggle('is-complete', filled === n);
            if (filled < n && now < 0) now = i;
            segment.classList.toggle('is-now', i === now);
            if (filled === n && !wasComplete) {
                // One-shot flash when this segment fills up; restarted cleanly on repeat.
                segment.classList.remove('just-completed');
                void segment.offsetWidth;
                segment.classList.add('just-completed');
            }
        });

        const round = document.getElementById('learn-round');
        if (round) round.textContent = this.isMixedQuestionMode() && sizes.length > 1 ? `· lượt ${now < 0 ? sizes.length : now + 1}/${sizes.length}` : '';
        this.progressSegments.setAttribute('aria-label', `Đã thuộc ${known} trên ${total} từ`);

        // Sakuga (fc-sakuga.js): a puff at the leading edge when progress grows, a burst when the bar is full.
        const previousPercent = this.shownProgressPercent ?? progressPercent;
        this.shownProgressPercent = progressPercent;
        if (progressPercent > previousPercent) {
            window.FcFx?.edge(this.progressSegments, progressPercent / 100);
            if (progressPercent >= 100) window.FcFx?.done(this.progressSegments, () => {});
        }

        this.renderStreak();
    }

    // Display only: mirrors this.streak into the 連 badge. Shown from 2 in a row; 5 and every 10 get a small burst.
    renderStreak() {
        const box = document.getElementById('learn-streak');
        if (!box) return;
        const previous = Number(box.dataset.count) || 0;
        const next = this.streak;
        if (previous === next) return;

        box.dataset.count = String(next);
        box.hidden = next < 2;
        box.querySelector('.learn-streak-count').textContent = next;
        box.querySelector('[data-streak-sr]').textContent = `${next} câu đúng liên tiếp`;
        if (next < 2) return;

        const milestone = next > previous && (next === 5 || next % 10 === 0);
        box.classList.remove('is-up', 'is-milestone');
        void box.offsetWidth; // restart the one-shot animation
        box.classList.add(milestone ? 'is-milestone' : 'is-up');

        const fx = window.SakugaFX;
        if (milestone && fx && !fx.calm) {
            window.FcFx?.theme();
            const c = fx.at(box);
            fx.ticks(c.x, c.y, { n: 5, r: c.w * 0.6, len: 12, dir: -Math.PI / 2, fan: 0.55, life: 0.4 });
            fx.kira(c.x + c.w * 0.45, c.y - c.h * 0.5, { r: 9, life: 0.55 });
        }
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
                backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--ds-surface').trim(),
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
            <div class="report-modal-box" role="dialog" aria-modal="true" aria-labelledby="report-modal-title">
                <h3 class="report-modal-title" id="report-modal-title">
                    <svg class="learn-ic" aria-hidden="true" focusable="false"><use href="#lm-i-flag"/></svg> Báo lỗi câu hỏi
                </h3>

                <p class="report-modal-note">
                    Ảnh chụp khung bài học hiện tại đã được nạp tự động bên dưới:
                </p>

                <!-- Thumbnail -->
                <div class="report-thumbnail-container">
                    <img src="${base64Image}" alt="Ảnh xem trước lỗi" class="report-thumbnail" />
                </div>

                <!-- Text Description -->
                <div class="report-field">
                    <label for="report-description">
                        Mô tả chi tiết lỗi gặp phải
                    </label>
                    <textarea class="report-textarea" id="report-description" placeholder="Mô tả cụ thể lỗi để admin hỗ trợ bạn (ví dụ: đáp án bị dịch sai, ký tự pad bị thiếu...)"></textarea>
                </div>

                <!-- Buttons -->
                <div class="report-modal-buttons">
                    <button type="button" class="learn-btn learn-btn--2" id="report-cancel-btn">Hủy bỏ</button>
                    <button type="button" class="learn-btn" id="report-send-btn">Gửi báo cáo</button>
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
                        'Content-Type': 'application/json'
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
        if (!cardId || !window.authSession.isSignedIn()) return;

        try {
            // Call express server endpoint
            fetchWithAuth('/api/flashcards/update-progress', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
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
document.addEventListener("DOMContentLoaded", async () => {
    await window.authSession.ready;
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

    // Fewer than 4 cards: a multiple-choice question needs 1 right answer and 3 distractors from the deck.
    function showTooFewCards(cards) {
        const learnCard = document.getElementById('learn-card');
        if (!learnCard) return;
        const cells = [0, 1, 2, 3].map(i => cards[i]
            ? `<span>${window.escapeHtml([...window.textFromHtml(cards[i].frontHTML || cards[i].front_html || '').trim()][0] || '?')}</span>`
            : '<span class="is-empty">+</span>').join('');
        const title = window.currentDeckTitle ? `Bộ “${window.escapeHtml(window.currentDeckTitle)}”` : 'Bộ này';
        learnCard.className = 'learn-card';
        learnCard.innerHTML = `
            <div class="learn-summary">
                <div class="learn-cells" lang="ja" aria-hidden="true">${cells}</div>
                <h2 class="learn-summary-title">Cần ít nhất 4 thẻ để học thông minh</h2>
                <p class="learn-summary-text">${title} mới có ${cards.length} thẻ. Mỗi câu trắc nghiệm cần 1 đáp án đúng và 3 đáp án nhiễu lấy từ chính bộ thẻ.</p>
                <div class="learn-actions">
                    <button type="button" class="learn-btn" id="learn-too-few-back-btn"><svg class="learn-ic" aria-hidden="true" focusable="false"><use href="#lm-i-deck"/></svg> Về thẻ ghi nhớ</button>
                </div>
            </div>`;
        document.getElementById('learn-too-few-back-btn').onclick = () => switchTab('flashcard');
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
            const learnTop = document.getElementById('learn-top');
            if (learnTop) learnTop.hidden = cardsLength > 0 && cardsLength < 4;
            if (cardsLength > 0 && cardsLength < 4) {
                showTooFewCards(window.currentVocabList);
            } else if (window.currentVocabList && window.currentVocabList.length > 0) {
                learnInstance = new LearnMode(
                    window.currentVocabList,
                    window.currentSetId,
                    window.currentDeckTitle
                );
            } else {
                const learnCard = document.getElementById('learn-card');
                if (learnCard) {
                    learnCard.innerHTML = `<p class="learn-summary-text">Chưa tải được dữ liệu bộ thẻ. Vui lòng bấm vào danh sách bộ thẻ bên dưới để tải lại.</p>`;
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
                switchTab('learn');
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
