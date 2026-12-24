/* Listening Practice: runtime TTS only. No database audio field is read or written. */
(function () {
    const TYPE_AUDIO_TO_MEANING = 'audio-to-meaning';
    const TYPE_MEANING_TO_AUDIO = 'meaning-to-audio';

    const shuffle = (items) => {
        const copy = [...items];
        for (let index = copy.length - 1; index > 0; index -= 1) {
            const swapIndex = Math.floor(Math.random() * (index + 1));
            [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
        }
        return copy;
    };

    const wave = n => `<span class="ls-wave" aria-hidden="true">${'<i></i>'.repeat(n)}</span>`;
    const letter = index => String.fromCharCode(65 + index);
    const SEAL = '<span class="ls-seal" lang="ja" aria-hidden="true">正</span>';
    const flag = right => `<span class="ls-flag ${right ? 'ls-flag--right' : 'ls-flag--wrong'}"><i class="fa-solid ${right ? 'fa-check' : 'fa-xmark'}" aria-hidden="true"></i> ${right ? 'Đáp án' : 'Bạn chọn'}</span>`;

    const stripHtml = (value) => {
        if (!value) return '';
        if (typeof document === 'undefined') return String(value).replace(/<[^>]*>/g, '').trim();
        const template = document.createElement('template');
        template.innerHTML = String(value);
        return template.content.textContent.trim();
    };

    class ListeningSession {
        constructor(cards, targetIds = null) {
            this.cards = (cards || []).map(card => ({
                id: card.id,
                term: stripHtml(card.frontHTML || card.front_html || card.term),
                meaning: stripHtml(card.backHTML || card.back_html || card.definition || card.meaning),
                reading: stripHtml(card.reading || '')
            })).filter(card => card.term && card.meaning).map(card => ({
                ...card,
                // What the voice says: the reading written on the card (開く → あく), not the kanji it would guess.
                speech: globalThis.NihongoCardSpeech?.cardSpeech(card.term, card.meaning) ?? card.term
            }));
            this.targetIds = targetIds ? new Set(targetIds.map(String)) : null;
            this.questions = [];
        }

        isReady() {
            return this.cards.length >= 4;
        }

        buildQuestions() {
            if (!this.isReady()) return [];
            let previousId = null;
            const targets = this.targetIds
                ? this.cards.filter(card => this.targetIds.has(String(card.id)))
                : this.cards;
            this.questions = targets.map((card, index) => {
                const type = index % 2 === 0 ? TYPE_AUDIO_TO_MEANING : TYPE_MEANING_TO_AUDIO;
                const answerValue = type === TYPE_AUDIO_TO_MEANING ? 'meaning' : 'term';
                const alternatives = this.cards.filter(candidate => candidate.id !== card.id && candidate[answerValue] !== card[answerValue]);
                const pool = previousId && alternatives.some(candidate => candidate.id === previousId)
                    ? alternatives.filter(candidate => candidate.id !== previousId)
                    : alternatives;
                const uniqueChoices = [];
                const seen = new Set([card[answerValue]]);
                shuffle(pool).forEach(candidate => {
                    if (!seen.has(candidate[answerValue]) && uniqueChoices.length < 3) {
                        seen.add(candidate[answerValue]);
                        uniqueChoices.push(candidate);
                    }
                });
                if (uniqueChoices.length < 3) return null;
                const choices = shuffle([card, ...uniqueChoices]);
                previousId = card.id;
                return {
                    id: `${card.id}-${index}`,
                    type,
                    card,
                    choices,
                    submitted: false,
                    selectedId: null,
                    isCorrect: null
                };
            }).filter(Boolean);
            return this.questions;
        }
    }

    class ListeningMode {
        constructor(cards, setId, onExit) {
            this.setId = setId;
            this.onExit = onExit;
            this.root = document.getElementById('listening-content');
            this.session = new ListeningSession(cards);
            this.index = 0;
            this.correct = 0;
            this.incorrect = [];
            this.speechVersion = 0;
            this.correctAdvanceTimeout = null;
            this.feedbackAudio = null;
            this.destroyed = false;
            this.onKey = event => this.handleKey(event);
            document.addEventListener('keydown', this.onKey);
            // A new screen size refits from scratch; content that grows on its own (a web font arriving) only shrinks it.
            this.onResize = () => { cancelAnimationFrame(this.fitFrame); this.fitFrame = requestAnimationFrame(() => this.fit()); };
            window.addEventListener('resize', this.onResize);
            if (this.root && typeof ResizeObserver !== 'undefined') {
                this.fitObserver = new ResizeObserver(() => { cancelAnimationFrame(this.fitFrame); this.fitFrame = requestAnimationFrame(() => this.fit({ reset: false })); });
                this.fitObserver.observe(this.root);
            }
            this.render();
        }

        get question() {
            return this.session.questions[this.index];
        }

        stopSpeech() {
            this.speechVersion += 1;
            if (typeof window.stopSpeaking === 'function') window.stopSpeaking();
        }

        clearCorrectAdvanceTimeout() {
            if (this.correctAdvanceTimeout !== null) {
                clearTimeout(this.correctAdvanceTimeout);
                this.correctAdvanceTimeout = null;
            }
        }

        stopFeedbackSound() {
            if (!this.feedbackAudio) return;
            this.feedbackAudio.pause();
            this.feedbackAudio.currentTime = 0;
            this.feedbackAudio = null;
        }

        playFeedbackSound(isCorrect) {
            this.stopFeedbackSound();
            if (typeof Audio === 'undefined') return;
            const filename = isCorrect ? 'tich_done.mp3' : 'fail.mp3';
            const paths = [`/sounds/${filename}`, `../sounds/${filename}`, `sounds/${filename}`];
            const playNextPath = (index) => {
                if (index >= paths.length || this.destroyed) return;
                const audio = new Audio(paths[index]);
                this.feedbackAudio = audio;
                const recover = () => {
                    if (this.feedbackAudio !== audio) return;
                    this.feedbackAudio = null;
                    playNextPath(index + 1);
                };
                audio.onended = () => {
                    if (this.feedbackAudio === audio) this.feedbackAudio = null;
                };
                audio.onerror = recover;
                const playback = audio.play();
                if (playback && typeof playback.catch === 'function') playback.catch(recover);
            };
            playNextPath(0);
        }

        scheduleCorrectAdvance(questionId) {
            this.clearCorrectAdvanceTimeout();
            this.correctAdvanceTimeout = setTimeout(() => {
                if (!this.destroyed && this.question && this.question.id === questionId && this.question.submitted && this.question.isCorrect) {
                    this.next();
                }
            }, 2600);
        }

        speak(text, owner, options = {}) {
            if (!text || !text.trim()) {
                this.announce('Không có nội dung tiếng Nhật để phát âm.');
                return false;
            }
            const version = this.speechVersion + 1;
            this.stopSpeech();
            this.speechVersion = version;
            this.setPlaying(owner, true);
            this.setLoading(owner, true);
            if (typeof window.speakText !== 'function') {
                this.setPlaying(owner, false);
                this.announce('Trình duyệt chưa hỗ trợ phát âm.');
                return false;
            }
            this.markHeard(owner);
            const utterance = window.speakText(text, 'ja-JP', {
                rate: options.rate,
                onstart: () => { if (!this.destroyed && version === this.speechVersion) this.setLoading(owner, false); },
                onend: () => { if (!this.destroyed && version === this.speechVersion) this.setPlaying(owner, false); },
                onerror: () => {
                    if (!this.destroyed && version === this.speechVersion) {
                        this.setPlaying(owner, false);
                        this.announce('Không thể phát âm lúc này. Bạn có thể thử lại.');
                    }
                }
            });
            if (!utterance) {
                this.setPlaying(owner, false);
                this.announce('Không thể khởi động phát âm trên trình duyệt này.');
                return false;
            }
            return true;
        }

        // "đã nghe" on a tape once its sound has been asked for; kept on the question so a re-render keeps it.
        markHeard(owner) {
            const question = this.root && String(owner).startsWith('choice-') ? this.question : null;
            if (!question) return;
            question.heard ||= new Set();
            const id = owner.slice('choice-'.length);
            if (question.heard.has(id)) return;
            question.heard.add(id);
            const tape = [...this.root.querySelectorAll('[data-listening-owner]')].find(element => element.dataset.listeningOwner === owner);
            tape?.querySelector('.ls-heard')?.removeAttribute('hidden');
            tape?.setAttribute('aria-label', `${tape.getAttribute('aria-label')}, đã nghe`);
        }

        setPlaying(owner, isPlaying) {
            if (!this.root) return;
            this.root.querySelectorAll('[data-listening-owner]').forEach(element => {
                const active = isPlaying && element.dataset.listeningOwner === owner;
                element.classList.toggle('is-playing', active);
                if (!active) element.classList.remove('is-loading');
                element.setAttribute('aria-busy', String(active));
            });
        }

        // Display only: "waiting for the voice" between the tap and the first spoken sound.
        setLoading(owner, isLoading) {
            if (!this.root) return;
            this.root.querySelectorAll('[data-listening-owner]').forEach(element => {
                element.classList.toggle('is-loading', isLoading && element.dataset.listeningOwner === owner);
            });
        }

        announce(message) {
            const live = this.root && this.root.querySelector('[data-listening-live]');
            if (live) live.textContent = message;
        }

        persist(card, isKnown) {
            if (!card || !card.id || typeof window.fetchWithAuth !== 'function' || !window.authSession.isSignedIn()) return;
            window.fetchWithAuth('/api/flashcards/update-progress', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ cardId: card.id, isKnown: isKnown ? 1 : 0 })   // the server takes 0 or 1, not a boolean
            }).catch(() => { /* Learning continues even if persistence is unavailable. */ });
        }

        grade(choiceId) {
            const question = this.question;
            if (!question || question.submitted) return;
            const choice = question.choices.find(item => String(item.id) === String(choiceId));
            if (!choice) return;
            question.submitted = true;
            question.selectedId = choice.id;
            question.isCorrect = choice.id === question.card.id;
            if (question.isCorrect) this.correct += 1;
            else this.incorrect.push(question.card);
            this.playFeedbackSound(question.isCorrect);
            this.persist(question.card, question.isCorrect);
            this.stopSpeech();
            this.renderQuestion();
            if (question.isCorrect) this.celebrate();
            const card = question.card;
            if (this.root) setTimeout(() => { const result = this.root.querySelector('[data-listening-result]'); if (result && !this.destroyed && this.question === question) result.textContent = (`${question.isCorrect ? 'Chính xác' : 'Chưa đúng, đáp án là'}: ${card.term}${card.reading ? `, ${card.reading}` : ''}, ${card.meaning}.`); }, 150);   // set after the re-render so the fresh live region announces it
        }

        // Right answer only: the stamp's "cộp" (same sound as Đã biết) and a few sparks round 正. A wrong answer gets neither.
        celebrate() {
            if (!this.root || typeof window === 'undefined') return;
            const fcfx = window.FcFx, fx = window.SakugaFX;
            fcfx?.prime();
            const seal = this.root.querySelector('.listening-answer.is-correct .ls-seal');
            if (!seal || !fx || fx.calm) return;
            fcfx?.theme();
            setTimeout(() => {
                if (this.destroyed || !seal.isConnected) return;
                fcfx?.tone({ from: 190, to: 58, length: 0.15, gain: 1, click: 0.45 });
                const c = fx.at(seal);
                fx.ticks(c.x, c.y, { n: 3, r: c.w * 0.75, len: 11, dir: -2.3, fan: 0.4, life: 0.34 });
                fx.ticks(c.x, c.y, { n: 2, r: c.w * 0.75, len: 10, dir: -0.5, fan: 0.4, life: 0.32 });
                fx.kira(c.x + c.w * 0.7, c.y - c.h * 0.55, { r: 8, life: 0.5 });
            }, 200);   // the seal's ds-stamp lands about here (80 ms delay + the fall)
        }

        selectAudio(choiceId) {
            const question = this.question;
            if (!question || question.submitted) return;
            const choice = question.choices.find(item => String(item.id) === String(choiceId));
            if (!choice || !choice.term) return;
            question.selectedId = choice.id;
            this.renderQuestion();
            this.speak(choice.speech ?? choice.term, `choice-${choice.id}`);
        }

        next() {
            if (!this.question || !this.question.submitted) return;
            this.clearCorrectAdvanceTimeout();
            this.stopFeedbackSound();
            this.stopSpeech();
            this.index += 1;
            this.render();
        }

        restart(cards, targetIds = null) {
            this.clearCorrectAdvanceTimeout();
            this.stopFeedbackSound();
            this.stopSpeech();
            this.session = new ListeningSession(cards || this.session.cards, targetIds);
            this.index = 0;
            this.correct = 0;
            this.incorrect = [];
            this.session.buildQuestions();
            this.render();
        }

        render() {
            if (!this.root || this.destroyed) return;
            const active = document.activeElement;
            const hadFocus = this.root.contains(active);
            const tapeId = active?.dataset?.listeningAudioChoice;
            if (!this.session.isReady() || (!this.session.questions.length && !this.session.buildQuestions().length)) {
                this.root.innerHTML = `<main class="listening-shell"><section class="listening-state" aria-labelledby="listening-state-title"><h1 id="listening-state-title">Chưa đủ thẻ để luyện nghe</h1><p>Cần ít nhất bốn thẻ có cả nội dung tiếng Nhật và nghĩa để tạo các đáp án khác nhau.</p><button class="listening-button" type="button" data-listening-exit>Quay lại bộ thẻ</button></section></main>`;
                this.bind();
                this.fit();
                return;
            }
            if (this.index >= this.session.questions.length) {
                this.renderComplete();
                this.fit();
                this.refocus(hadFocus);
                return;
            }
            const question = this.question;
            this.root.innerHTML = `<main class="listening-shell">${this.headMarkup()}<section class="listening-exercise${question.submitted ? ' is-answered' : ''}" aria-labelledby="${question.submitted ? 'ls-verdict' : 'listening-question'}">${this.questionMarkup()}</section><p class="listening-live" aria-live="polite" data-listening-live></p><p class="ds-visually-hidden" aria-live="polite" data-listening-result></p></main>`;
            // Sakuga (fc-sakuga.js): a puff at the bar's edge each time a new question is reached.
            if (this.index > (this.shownIndex ?? this.index)) window.FcFx?.edge(this.root.querySelector('.listening-progress'), this.index / this.session.questions.length);
            this.shownIndex = this.index;
            // The whole view re-renders on every pick; only a new question plays the entrance motion.
            if (this.enteredQuestion !== question) {
                this.enteredQuestion = question;
                this.root.querySelector('.listening-exercise').classList.add('is-entering');
            }
            this.bind();
            // Sizes are chosen once per question: picking a tape or grading may shrink them, never makes them jump back up.
            this.fit({ reset: this.fittedQuestion !== question });
            this.fittedQuestion = question;
            this.refocus(hadFocus, tapeId);
            if (question.submitted && question.isCorrect) {
                this.scheduleCorrectAdvance(question.id);
            }
            if (question.type === TYPE_AUDIO_TO_MEANING && !question.submitted) {
                setTimeout(() => { if (!this.destroyed && this.question && !this.question.submitted) this.speak(this.question.card.speech ?? this.question.card.term, 'question'); }, 0);
            }
        }

        // The largest --fit (0.7–1.5) at which the view ends above the bottom of the screen, so it never scrolls and never looks cramped.
        fit({ reset = true } = {}) {
            const view = this.root?.closest('.listening-view');
            const shell = this.root?.querySelector('.listening-shell');
            if (this.destroyed || !view || !shell || !view.isConnected || view.hidden) return;
            const main = view.closest('.main-content');
            // What would scroll: the page on phones, the page frame (.main-content) on desktop.
            const over = () => Math.max(document.scrollingElement.scrollHeight - window.innerHeight, main ? main.scrollHeight - main.clientHeight : 0);
            const set = value => view.style.setProperty('--fit', String(value));
            view.classList.add('is-fitting');
            let low = 0.7;
            let high = reset ? 1.5 : Math.min(1.5, Number(view.style.getPropertyValue('--fit')) || 1.5);
            set(high);
            if (over() > 0.5) {
                while (high - low > 0.02) {
                    const mid = Math.round((low + high) * 50) / 100;
                    set(mid);
                    if (over() > 0.5) high = mid; else low = mid;
                }
                set(low);
            }
            view.getBoundingClientRect();
            view.classList.remove('is-fitting');
        }

        // innerHTML drops the focused button; a keyboard user lands on the same tape, the next step, or the first action.
        refocus(hadFocus, tapeId) {
            if (!hadFocus || this.root.contains(document.activeElement)) return;
            const question = this.question;
            const tape = tapeId !== undefined && question && !question.submitted
                ? [...this.root.querySelectorAll('[data-listening-audio-choice]')].find(element => element.dataset.listeningAudioChoice === tapeId)
                : null;
            const target = tape
                || (question?.submitted && this.root.querySelector('[data-listening-next]'))
                || this.root.querySelector('.listening-actions button, .listening-exercise button:not(:disabled), .listening-state button');
            target?.focus({ preventScroll: true });
        }

        headMarkup() {
            const total = this.session.questions.length;
            return `<header class="ls-head"><p class="ls-count">Câu <strong>${this.index + 1}</strong>/${total}</p><progress class="listening-progress" value="${this.index}" max="${total}" aria-label="Câu ${this.index + 1} trên ${total}">Tiến độ</progress><p class="ls-score"><span class="ls-score-mark" lang="ja" aria-hidden="true">正</span><strong>${this.correct}</strong> đúng</p></header>`;
        }

        keysMarkup(type) {
            const audio = type === TYPE_MEANING_TO_AUDIO;
            return `<p class="ls-keys"><kbd>1</kbd>–<kbd>4</kbd> ${audio ? 'chọn và nghe' : 'chọn'} · <kbd>R</kbd> nghe lại${audio ? ' · <kbd>Enter</kbd> xác nhận' : ''}</p>`;
        }

        questionMarkup() {
            const question = this.question;
            if (question.submitted) return this.feedbackMarkup(question);
            if (question.type === TYPE_AUDIO_TO_MEANING) {
                return `<p class="ls-task" id="listening-question">Nghe và chọn nghĩa đúng</p><div class="listening-prompt" data-listening-owner="question"><button class="listening-speaker" type="button" data-listening-speak="question" data-listening-owner="question" aria-label="Nghe lại câu hỏi"><svg class="ls-speaker-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="ls-cone" d="M3.6 9.2h3.2l4.8-4.1v13.8l-4.8-4.1H3.6a.9.9 0 0 1-.9-.9V10.1a.9.9 0 0 1 .9-.9z"/><path class="ls-arc" d="M15.2 9.2a4 4 0 0 1 0 5.6"/><path class="ls-arc ls-arc-2" d="M18 6.4a8 8 0 0 1 0 11.2"/></svg></button><div class="ls-speaker-row">${wave(15)}<button class="ls-slow" type="button" data-listening-speak-slow><span class="ls-rate">0,7×</span> Nghe chậm</button></div></div><div class="listening-answer-grid listening-answer-grid--text">${question.choices.map((choice, index) => this.textChoiceMarkup(question, choice, index)).join('')}</div>${this.keysMarkup(question.type)}`;
            }
            const picked = question.selectedId !== null;
            return `<p class="listening-meaning" id="listening-question"><small>Chọn âm thanh đúng nghĩa</small><strong><span>${this.escape(question.card.meaning)}</span></strong></p><div class="listening-answer-grid listening-answer-grid--audio">${question.choices.map((choice, index) => this.audioChoiceMarkup(question, choice, index)).join('')}</div><div class="ls-confirm-bar"><button class="listening-button listening-confirm" type="button" data-listening-confirm${picked ? '' : ' disabled'}>Xác nhận <i class="fa-solid fa-arrow-right" aria-hidden="true"></i><kbd class="ls-key-hint" aria-hidden="true">Enter</kbd></button></div>${this.keysMarkup(question.type)}`;
        }

        // Graded tiles keep their size: only the frame changes and a small tab (or 正) says why.
        choiceResult(question, choice) {
            const selected = String(question.selectedId) === String(choice.id);
            if (selected && question.isCorrect) return { cls: 'is-correct', inner: SEAL, label: ', đúng' };
            if (selected) return { cls: 'is-incorrect', inner: flag(false), label: ', bạn chọn, chưa đúng' };
            if (choice.id === question.card.id) return { cls: 'is-revealed-correct', inner: flag(true), label: ', đáp án đúng' };
            return { cls: 'is-dim', inner: '', label: '' };
        }

        textChoiceMarkup(question, choice, index = 0) {
            const result = question.submitted ? this.choiceResult(question, choice) : { cls: '', inner: '' };
            return `<button class="listening-answer ${result.cls}" type="button" data-listening-text-choice="${this.escapeAttribute(choice.id)}"${question.submitted ? ' disabled' : ''}><kbd class="ls-key" aria-hidden="true">${index + 1}</kbd><span class="ls-answer-text">${this.escape(choice.meaning)}</span>${result.inner}</button>`;
        }

        audioChoiceMarkup(question, choice, index) {
            const selected = String(question.selectedId) === String(choice.id);
            const heard = Boolean(question.heard?.has(String(choice.id)));
            const result = question.submitted
                ? this.choiceResult(question, choice)
                : { cls: selected ? 'is-selected' : '', inner: '', label: selected ? ', đã chọn' : '' };
            const id = this.escapeAttribute(choice.id);
            const label = `${question.submitted ? 'Nghe lại đáp án' : 'Nghe đáp án'} ${letter(index)}${result.label}${heard ? ', đã nghe' : ''}`;
            return `<button class="listening-answer listening-audio-answer ${result.cls}" type="button" data-listening-audio-choice="${id}" data-listening-owner="choice-${id}" aria-label="${label}"${question.submitted ? '' : ` aria-pressed="${selected}"`}><span class="ls-tape-letter" aria-hidden="true">${letter(index)}</span><span class="ls-tape-reels" aria-hidden="true"><span class="ls-reels"><span></span><span></span></span><span class="ls-heard"${heard ? '' : ' hidden'}><i class="fa-solid fa-ear-listen"></i> đã nghe</span></span><span class="ls-tape-label" aria-hidden="true"><i class="fa-solid fa-volume-high"></i>${wave(14)}</span><span class="ls-picked" aria-hidden="true"><i class="fa-solid fa-check"></i> Đã chọn</span>${result.inner}</button>`;
        }

        // After grading the answer card takes the prompt's place and "Câu tiếp theo" the confirm's, so nothing grows below.
        feedbackMarkup(question) {
            const audio = question.type === TYPE_MEANING_TO_AUDIO;
            const selectedIndex = question.choices.findIndex(choice => String(choice.id) === String(question.selectedId));
            const selected = question.choices[selectedIndex];
            const card = question.card;
            const replay = audio && !question.isCorrect && selected
                ? `<button class="ls-icon-btn ls-icon-btn--wide" type="button" data-listening-choice-replay="${this.escapeAttribute(selected.id)}" data-listening-owner="selected" aria-label="Nghe lại lựa chọn ${letter(selectedIndex)}"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> ${letter(selectedIndex)}</button>`
                : '';
            const answer = `<section class="ls-answer-card ${question.isCorrect ? 'is-correct' : 'is-incorrect'}" aria-labelledby="ls-verdict"><p class="ls-verdict" id="ls-verdict"><i class="fa-solid ${question.isCorrect ? 'fa-circle-check' : 'fa-circle-xmark'}" aria-hidden="true"></i> ${question.isCorrect ? 'Chính xác!' : 'Chưa đúng · đáp án là'}</p><div class="ls-answer-body"><p class="ls-word"><b lang="ja">${this.escape(card.term)}</b>${card.reading ? `<small lang="ja">${this.escape(card.reading)}</small>` : ''}<span>${this.escape(card.meaning)}</span></p><div class="ls-answer-tools">${replay}<button class="ls-icon-btn" type="button" data-listening-speak="correct" data-listening-owner="correct" aria-label="Nghe đáp án đúng"><i class="fa-solid fa-volume-high" aria-hidden="true"></i></button></div></div></section>`;
            const tiles = audio
                ? `<div class="listening-answer-grid listening-answer-grid--audio">${question.choices.map((choice, index) => this.audioChoiceMarkup(question, choice, index)).join('')}</div>`
                : `<div class="listening-answer-grid listening-answer-grid--text">${question.choices.map((choice, index) => this.textChoiceMarkup(question, choice, index)).join('')}</div>`;
            // A right answer moves on by itself (the bar under the label runs out); the button skips the wait.
            return `${answer}${tiles}${question.isCorrect ? this.nextBar(true) : this.nextMarkup()}`;
        }

        nextBar(auto) {
            return `<div class="ls-confirm-bar"><button class="listening-button ls-next${auto ? ' is-auto' : ''}" type="button" data-listening-next>Câu tiếp theo <i class="fa-solid fa-arrow-right" aria-hidden="true"></i><kbd class="ls-key-hint" aria-hidden="true">Enter</kbd>${auto ? '<span class="ls-next-timer listening-auto-advance-track" aria-hidden="true"></span>' : ''}</button></div>`;
        }

        nextMarkup() {
            return this.nextBar(false);
        }

        renderQuestion() { this.render(); }

        renderComplete() {
            const total = this.session.questions.length;
            const incorrect = total - this.correct;
            const accuracy = total ? Math.round((this.correct / total) * 100) : 0;
            const missed = this.incorrect.map((card, index) => `<li><p class="ls-word"><b lang="ja">${this.escape(card.term)}</b>${card.reading ? `<small lang="ja">${this.escape(card.reading)}</small>` : ''}<span>${this.escape(card.meaning)}</span></p><button class="ls-play-word" type="button" data-listening-word-speak="${index}" data-listening-owner="missed-${index}" aria-label="Nghe ${this.escapeAttribute(card.term)}"><i class="fa-solid fa-volume-high" aria-hidden="true"></i></button></li>`).join('');
            this.root.innerHTML = `<main class="listening-shell"><section class="listening-state listening-complete" aria-labelledby="listening-done-title"><h1 id="listening-done-title">Hoàn thành luyện nghe</h1><div class="ls-score-frame"><strong>${accuracy}%</strong><small>chính xác</small><span class="ls-seal" lang="ja" aria-hidden="true">完</span></div><p class="ls-tally"><span><i class="fa-solid fa-circle-check" aria-hidden="true"></i> ${this.correct} đúng</span><span><i class="fa-solid fa-circle-xmark" aria-hidden="true"></i> ${incorrect} chưa đúng</span></p>${missed ? `<div class="ls-missed"><h2 id="ls-missed-title">Từ cần nghe lại</h2><ul aria-labelledby="ls-missed-title">${missed}</ul></div>` : ''}<div class="listening-actions">${incorrect ? '<button class="listening-button" type="button" data-listening-retry>Luyện lại câu sai</button>' : ''}<button class="listening-button${incorrect ? ' listening-button--secondary' : ''}" type="button" data-listening-restart>Học lại từ đầu</button><button class="listening-button listening-button--secondary" type="button" data-listening-exit>Danh sách bộ thẻ</button></div></section><p class="listening-live" aria-live="polite" data-listening-live></p></main>`;
            this.bind();
        }

        bind() {
            if (!this.root) return;
            this.root.querySelectorAll('[data-listening-exit]').forEach(button => button.onclick = () => { this.destroy(); if (this.onExit) this.onExit(); });
            this.root.querySelectorAll('[data-listening-speak]').forEach(button => button.onclick = () => this.speak(this.question.card.speech ?? this.question.card.term, button.dataset.listeningOwner));
            this.root.querySelectorAll('[data-listening-speak-slow]').forEach(button => button.onclick = () => this.speak(this.question.card.speech ?? this.question.card.term, 'question', { rate: 0.7 }));
            this.root.querySelectorAll('[data-listening-word-speak]').forEach(button => button.onclick = () => {
                const card = this.incorrect[Number(button.dataset.listeningWordSpeak)];
                if (card) this.speak(card.speech ?? card.term, button.dataset.listeningOwner);
            });
            this.root.querySelectorAll('[data-listening-choice-replay]').forEach(button => button.onclick = () => {
                const choice = this.question && this.question.choices.find(item => String(item.id) === String(button.dataset.listeningChoiceReplay));
                if (choice) this.speak(choice.speech ?? choice.term, button.dataset.listeningOwner);
            });
            this.root.querySelectorAll('[data-listening-text-choice]').forEach(button => button.onclick = () => this.grade(button.dataset.listeningTextChoice));
            this.root.querySelectorAll('[data-listening-audio-choice]').forEach(button => button.onclick = () => {
                const choice = this.question && this.question.choices.find(item => String(item.id) === String(button.dataset.listeningAudioChoice));
                if (this.question && this.question.submitted) {
                    if (choice) this.speak(choice.speech ?? choice.term, button.dataset.listeningOwner);
                    return;
                }
                this.selectAudio(button.dataset.listeningAudioChoice);
            });
            const confirm = this.root.querySelector('[data-listening-confirm]');
            if (confirm) confirm.onclick = () => { if (this.question && this.question.selectedId !== null) this.grade(this.question.selectedId); };
            this.root.querySelectorAll('[data-listening-next]').forEach(button => button.onclick = () => this.next());
            this.root.querySelectorAll('[data-listening-restart]').forEach(button => button.onclick = () => this.restart());
            this.root.querySelectorAll('[data-listening-retry]').forEach(button => button.onclick = () => {
                this.restart(this.session.cards, this.incorrect.map(card => card.id));
            });
        }

        // 1–4 / A–D pick (a tape also plays), R or Space replays, Enter confirms or moves on. Never while typing,
        // never with a modifier, and Space/Enter on a focused button keep their own click.
        handleKey(event) {
            if (this.destroyed || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
            if (!this.root || !this.root.isConnected || this.root.closest('[hidden]')) return;
            const target = event.target instanceof Element ? event.target : null;
            if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
            const question = this.question;
            if (!question || this.index >= this.session.questions.length) return;
            const key = event.key.toLowerCase();
            // The Luyện nghe tab keeps focus after it is clicked; re-clicking it would restart the round, so it does not count.
            const onButton = Boolean(target?.closest('button, a, summary')) && !target.closest('#tab-listening');
            let pick = '1234'.indexOf(key);
            if (pick < 0) pick = 'abcd'.indexOf(key);
            if (key.length === 1 && pick >= 0) {
                const choice = question.choices[pick];
                if (!choice || event.repeat) return;
                event.preventDefault();
                if (question.type === TYPE_AUDIO_TO_MEANING) { if (!question.submitted) this.grade(choice.id); }
                else if (question.submitted) this.speak(choice.speech ?? choice.term, `choice-${choice.id}`);
                else this.selectAudio(choice.id);
                return;
            }
            if (key === 'r' || (key === ' ' && !onButton)) {
                event.preventDefault();
                if (event.repeat) return;
                const chosen = question.choices.find(choice => String(choice.id) === String(question.selectedId));
                if (question.submitted || question.type === TYPE_AUDIO_TO_MEANING) this.speak(question.card.speech ?? question.card.term, question.submitted ? 'correct' : 'question');
                else if (chosen) this.speak(chosen.speech ?? chosen.term, `choice-${chosen.id}`);
                return;
            }
            // Enter on a tape confirms the tape already chosen (Space on it still picks and plays).
            const onTape = Boolean(target?.closest('[data-listening-audio-choice]')) && question.selectedId !== null && !question.submitted;
            if (key === 'enter' && (!onButton || onTape) && !event.repeat) {
                if (question.submitted) { event.preventDefault(); this.next(); }
                else if (question.type === TYPE_MEANING_TO_AUDIO && question.selectedId !== null) { event.preventDefault(); this.grade(question.selectedId); }
            }
        }

        escape(value) { const element = document.createElement('div'); element.textContent = value == null ? '' : String(value); return element.innerHTML; }
        escapeAttribute(value) { return this.escape(value).replace(/"/g, '&quot;'); }

        destroy() {
            this.destroyed = true;
            this.clearCorrectAdvanceTimeout();
            this.stopFeedbackSound();
            this.stopSpeech();
            if (this.onKey) document.removeEventListener('keydown', this.onKey);
            window.removeEventListener('resize', this.onResize);
            cancelAnimationFrame(this.fitFrame);
            this.fitObserver?.disconnect();
            this.root?.closest('.listening-view')?.style.removeProperty('--fit');
            if (this.root) this.root.replaceChildren();
        }
    }

    if (typeof window !== 'undefined') {
        window.ListeningMode = ListeningMode;
        window.ListeningSession = ListeningSession;
    }
    if (typeof module !== 'undefined') module.exports = { ListeningMode, ListeningSession, TYPE_AUDIO_TO_MEANING, TYPE_MEANING_TO_AUDIO };
}());
