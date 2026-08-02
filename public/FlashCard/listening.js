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

    const stripHtml = (value) => {
        if (!value) return '';
        if (typeof document === 'undefined') return String(value).replace(/<[^>]*>/g, '').trim();
        const element = document.createElement('div');
        element.innerHTML = String(value);
        return (element.textContent || element.innerText || '').trim();
    };

    class ListeningSession {
        constructor(cards, targetIds = null) {
            this.cards = (cards || []).map(card => ({
                id: card.id,
                term: stripHtml(card.frontHTML || card.front_html || card.term),
                meaning: stripHtml(card.backHTML || card.back_html || card.definition || card.meaning),
                reading: stripHtml(card.reading || '')
            })).filter(card => card.term && card.meaning);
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

        speak(text, owner) {
            if (!text || !text.trim()) {
                this.announce('Không có nội dung tiếng Nhật để phát âm.');
                return false;
            }
            const version = this.speechVersion + 1;
            this.stopSpeech();
            this.speechVersion = version;
            this.setPlaying(owner, true);
            if (typeof window.speakText !== 'function') {
                this.setPlaying(owner, false);
                this.announce('Trình duyệt chưa hỗ trợ phát âm.');
                return false;
            }
            const utterance = window.speakText(text, 'ja-JP', {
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

        setPlaying(owner, isPlaying) {
            if (!this.root) return;
            this.root.querySelectorAll('[data-listening-owner]').forEach(element => {
                element.classList.toggle('is-playing', isPlaying && element.dataset.listeningOwner === owner);
                element.setAttribute('aria-busy', String(isPlaying && element.dataset.listeningOwner === owner));
            });
        }

        announce(message) {
            const live = this.root && this.root.querySelector('[data-listening-live]');
            if (live) live.textContent = message;
        }

        persist(card, isKnown) {
            if (!card || !card.id || typeof window.fetchWithAuth !== 'function' || !localStorage.getItem('token')) return;
            window.fetchWithAuth('/api/flashcards/update-progress', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('token')}`
                },
                body: JSON.stringify({ cardId: card.id, isKnown })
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
        }

        selectAudio(choiceId) {
            const question = this.question;
            if (!question || question.submitted) return;
            const choice = question.choices.find(item => String(item.id) === String(choiceId));
            if (!choice || !choice.term) return;
            question.selectedId = choice.id;
            this.renderQuestion();
            this.speak(choice.term, `choice-${choice.id}`);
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
            if (!this.session.isReady() || (!this.session.questions.length && !this.session.buildQuestions().length)) {
                this.root.innerHTML = `<main class="listening-shell"><section class="listening-state" aria-labelledby="listening-state-title"><h1 id="listening-state-title">Chưa đủ thẻ để luyện nghe</h1><p>Cần ít nhất bốn thẻ có cả nội dung tiếng Nhật và nghĩa để tạo các đáp án khác nhau.</p><button class="listening-button" type="button" data-listening-exit>Quay lại bộ thẻ</button></section></main>`;
                this.bind();
                return;
            }
            if (this.index >= this.session.questions.length) {
                this.renderComplete();
                return;
            }
            this.root.innerHTML = `<main class="listening-shell"><progress class="listening-progress" value="${this.index}" max="${this.session.questions.length}" aria-label="Câu ${this.index + 1} trên ${this.session.questions.length}">Tiến độ</progress><section class="listening-exercise" aria-labelledby="listening-question">${this.questionMarkup()}</section><p class="listening-live" aria-live="polite" data-listening-live></p></main>`;
            this.bind();
            if (this.question.submitted && this.question.isCorrect) {
                this.scheduleCorrectAdvance(this.question.id);
            }
            if (this.question.type === TYPE_AUDIO_TO_MEANING && !this.question.submitted) {
                setTimeout(() => { if (!this.destroyed && this.question && !this.question.submitted) this.speak(this.question.card.term, 'question'); }, 0);
            }
        }

        questionMarkup() {
            const question = this.question;
            if (question.submitted) return this.feedbackMarkup(question);
            if (question.type === TYPE_AUDIO_TO_MEANING) {
                return `<div class="listening-prompt"><button class="listening-speaker" type="button" data-listening-speak="question" data-listening-owner="question" aria-label="Nghe lại câu hỏi"><i class="fa-solid fa-volume-high"></i><span>Nghe lại</span></button></div><div class="listening-answer-grid listening-answer-grid--text">${question.choices.map(choice => this.textChoiceMarkup(question, choice)).join('')}</div>`;
            }
            return `<p class="listening-meaning" id="listening-question">${this.escape(question.card.meaning)}</p><div class="listening-answer-grid listening-answer-grid--audio">${question.choices.map((choice, index) => this.audioChoiceMarkup(question, choice, index)).join('')}</div><button class="listening-button listening-confirm" type="button" data-listening-confirm disabled>Xác nhận</button>`;
        }

        textChoiceMarkup(question, choice) {
            const selected = String(question.selectedId) === String(choice.id);
            const correct = choice.id === question.card.id;
            const classes = ['listening-answer'];
            if (question.submitted && selected) classes.push(question.isCorrect ? 'is-correct' : 'is-incorrect');
            if (question.submitted && correct) classes.push('is-revealed-correct');
            return `<button class="${classes.join(' ')}" type="button" data-listening-text-choice="${this.escapeAttribute(choice.id)}" ${question.submitted ? 'disabled' : ''}>${this.escape(choice.meaning)}${question.submitted && selected ? `<span class="listening-state-label"><i class="fa-solid ${question.isCorrect ? 'fa-circle-check' : 'fa-circle-xmark'}"></i>${question.isCorrect ? ' Chính xác' : ' Chưa đúng'}</span>` : ''}${question.submitted && !selected && correct ? '<span class="listening-state-label"><i class="fa-solid fa-circle-check"></i> Đáp án đúng</span>' : ''}</button>`;
        }

        audioChoiceMarkup(question, choice, index) {
            const selected = String(question.selectedId) === String(choice.id);
            const correct = choice.id === question.card.id;
            const classes = ['listening-answer', 'listening-audio-answer'];
            if (selected) classes.push('is-selected');
            if (question.submitted && selected) classes.push(question.isCorrect ? 'is-correct' : 'is-incorrect');
            if (question.submitted && correct) classes.push('is-revealed-correct');
            return `<button class="${classes.join(' ')}" type="button" data-listening-audio-choice="${this.escapeAttribute(choice.id)}" data-listening-owner="choice-${this.escapeAttribute(choice.id)}" aria-label="Nghe đáp án ${String.fromCharCode(65 + index)}" aria-pressed="${selected}" ${question.submitted ? '' : ''}><span>${String.fromCharCode(65 + index)}</span><i class="fa-solid fa-volume-high"></i>${question.submitted && selected ? `<strong><i class="fa-solid ${question.isCorrect ? 'fa-circle-check' : 'fa-circle-xmark'}"></i>${question.isCorrect ? ' Chính xác' : ' Chưa đúng'}</strong>` : ''}${question.submitted && !selected && correct ? '<strong><i class="fa-solid fa-circle-check"></i> Đáp án đúng</strong>' : ''}</button>`;
        }

        feedbackMarkup(question) {
            const selected = question.choices.find(choice => String(choice.id) === String(question.selectedId));
            const selectedValue = selected
                ? (question.type === TYPE_AUDIO_TO_MEANING ? selected.meaning : selected.term)
                : '';
            const statusIcon = question.isCorrect ? 'fa-circle-check' : 'fa-circle-xmark';
            const selectedPanel = !question.isCorrect && selected
                ? `<div class="listening-feedback-answer is-incorrect"><span>Bạn đã chọn</span><strong>${this.escape(selectedValue)}</strong>${question.type === TYPE_MEANING_TO_AUDIO ? `<button class="listening-replay-text" type="button" data-listening-choice-replay="${this.escapeAttribute(selected.id)}" data-listening-owner="selected"><i class="fa-solid fa-volume-high"></i> Nghe lại lựa chọn</button>` : ''}</div>`
                : '';
            const continuation = question.isCorrect
                ? `<p class="listening-auto-advance-message" role="status">Đang chuyển sang câu tiếp theo…</p><div class="listening-auto-advance-track" aria-hidden="true"><span class="listening-auto-advance-fill"></span></div>`
                : this.nextMarkup();
            return `<section class="listening-feedback-screen ${question.isCorrect ? 'is-correct' : 'is-incorrect'}" aria-labelledby="listening-feedback-title"><div class="listening-feedback-status"><i class="fa-solid ${statusIcon}"></i><h2 id="listening-feedback-title">${question.isCorrect ? 'Chính xác!' : 'Đừng lo, bạn vẫn đang học mà!'}</h2></div>${selectedPanel}<p class="listening-feedback-label">${question.isCorrect ? 'Đáp án của bạn' : 'Đáp án đúng'}</p><div class="listening-feedback-answer is-correct"><span lang="ja">${this.escape(question.card.term)}</span>${question.card.reading ? `<small>${this.escape(question.card.reading)}</small>` : ''}<strong>${this.escape(question.card.meaning)}</strong><button class="listening-replay-text" type="button" data-listening-speak="correct" data-listening-owner="correct"><i class="fa-solid fa-volume-high"></i> Nghe đáp án đúng</button></div>${continuation}</section>`;
        }

        nextMarkup() {
            return `<button class="listening-button" type="button" data-listening-next>Câu tiếp theo <i class="fa-solid fa-arrow-right"></i></button>`;
        }

        renderQuestion() { this.render(); }

        renderComplete() {
            const total = this.session.questions.length;
            const incorrect = total - this.correct;
            const accuracy = total ? Math.round((this.correct / total) * 100) : 0;
            this.root.innerHTML = `<main class="listening-shell"><section class="listening-state listening-complete"><p class="listening-eyebrow">Hoàn thành luyện nghe</p><h1>${accuracy}% chính xác</h1><dl><div><dt>Đúng</dt><dd>${this.correct}</dd></div><div><dt>Chưa đúng</dt><dd>${incorrect}</dd></div></dl><div class="listening-actions">${incorrect ? '<button class="listening-button" type="button" data-listening-retry>Luyện lại câu sai</button>' : ''}<button class="listening-button listening-button--secondary" type="button" data-listening-restart>Học lại từ đầu</button><button class="listening-button" type="button" data-listening-exit>Danh sách bộ thẻ</button></div></section></main>`;
            this.bind();
        }

        bind() {
            if (!this.root) return;
            this.root.querySelectorAll('[data-listening-exit]').forEach(button => button.onclick = () => { this.destroy(); if (this.onExit) this.onExit(); });
            this.root.querySelectorAll('[data-listening-speak]').forEach(button => button.onclick = () => this.speak(this.question.card.term, button.dataset.listeningOwner));
            this.root.querySelectorAll('[data-listening-choice-replay]').forEach(button => button.onclick = () => {
                const choice = this.question && this.question.choices.find(item => String(item.id) === String(button.dataset.listeningChoiceReplay));
                if (choice) this.speak(choice.term, button.dataset.listeningOwner);
            });
            this.root.querySelectorAll('[data-listening-text-choice]').forEach(button => button.onclick = () => this.grade(button.dataset.listeningTextChoice));
            this.root.querySelectorAll('[data-listening-audio-choice]').forEach(button => button.onclick = () => {
                const choice = this.question && this.question.choices.find(item => String(item.id) === String(button.dataset.listeningAudioChoice));
                if (this.question && this.question.submitted) {
                    if (choice) this.speak(choice.term, button.dataset.listeningOwner);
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
            if (confirm && this.question && this.question.selectedId !== null) confirm.disabled = false;
        }

        escape(value) { const element = document.createElement('div'); element.textContent = value == null ? '' : String(value); return element.innerHTML; }
        escapeAttribute(value) { return this.escape(value).replace(/"/g, '&quot;'); }

        destroy() {
            this.destroyed = true;
            this.clearCorrectAdvanceTimeout();
            this.stopFeedbackSound();
            this.stopSpeech();
            if (this.root) this.root.replaceChildren();
        }
    }

    if (typeof window !== 'undefined') {
        window.ListeningMode = ListeningMode;
        window.ListeningSession = ListeningSession;
    }
    if (typeof module !== 'undefined') module.exports = { ListeningMode, ListeningSession, TYPE_AUDIO_TO_MEANING, TYPE_MEANING_TO_AUDIO };
}());
