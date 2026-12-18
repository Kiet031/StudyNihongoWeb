(() => {
    const get = id => document.getElementById(id);
    const api = '/api/jlpt-exams';
    const query = new URLSearchParams(location.search);
    const filterNames = ['level', 'year', 'month'];
    const { skills, outcomes, skillOf, testParts, restoreAttempt, advance, secondsLeft, summarize } = jlptSession;
    const examId = query.get('exam');
    const practice = query.get('mode') !== 'test';
    const formatSession = session => session ? `Kỳ ${session.split('-').reverse().join('/')}` : 'Chưa ghi kỳ';

    const element = (name, text, className) => {
        const node = document.createElement(name);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    const icon = name => {
        const node = element('i', undefined, `fa-solid ${name}`);
        node.setAttribute('aria-hidden', 'true');
        return node;
    };
    const announce = (node, message, kind = '') => {
        node.textContent = message;
        node.dataset.kind = kind;
    };
    const pathWith = params => params.size ? `jlpt.html?${params}` : 'jlpt.html';

    async function request(url, options) {
        const response = await fetch(url, options);
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) throw new Error(data?.message || 'Không tải được dữ liệu JLPT.');
        return data;
    }

    function startCatalog() {
        const form = get('exam-filters');
        const list = get('catalog-items');
        const message = get('catalog-status');
        const count = get('catalog-count');
        const more = get('catalog-more');
        const filterBox = get('catalog-filter-box');
        const chips = get('catalog-filter-chips');
        const wide = matchMedia('(min-width: 64rem)');
        let requestVersion = 0;
        let offset = null;
        for (const name of filterNames) form.elements[name].value = query.get(name) || '';
        // Phones and tablets start with the filters folded; the chips in the summary show what is applied.
        filterBox.open = wide.matches;

        function examRow(exam, filters) {
            const row = element('li', undefined, 'study-exam-row');
            const identity = element('div', undefined, 'study-exam-identity');
            const info = element('div', undefined, 'study-exam-info');
            const actions = element('div', undefined, 'study-actions study-exam-actions');
            for (const [mode, label] of [['practice', 'Ôn tập'], ['test', 'Thi thử']]) {
                const link = element('a', undefined, `study-button${mode === 'practice' ? ' study-primary' : ''}`);
                link.append(icon(mode === 'practice' ? 'fa-pen-to-square' : 'fa-list-check'), label);
                const params = new URLSearchParams(filters);
                params.set('exam', exam.id);
                params.set('mode', mode);
                link.href = pathWith(params);
                link.setAttribute('aria-label', `${label} ${exam.title}`);
                actions.append(link);
            }
            info.append(element('h3', exam.title),
                element('p', `${formatSession(exam.examSession)} · ${exam.questionCount} câu`, 'study-meta'));
            identity.append(element('span', exam.level, 'study-level'), info);
            row.append(identity, actions);
            return row;
        }

        async function load(nextOffset = 0) {
            const version = ++requestVersion;
            const filters = new URLSearchParams();
            for (const name of filterNames) {
                const value = form.elements[name].value;
                if (value) filters.set(name, value);
            }
            if (!nextOffset) {
                chips.replaceChildren(...[...filters].map(([name, value]) =>
                    element('span', name === 'month' ? `Tháng ${Number(value)}` : name === 'year' ? `Năm ${value}` : value, 'study-filter-chip')));
                list.replaceChildren();
                count.textContent = '';
                history.replaceState(null, '', pathWith(filters));
            }
            more.hidden = true;
            list.setAttribute('aria-busy', 'true');
            announce(message, 'Đang tải danh sách đề…', 'loading');
            try {
                const params = new URLSearchParams(filters);
                params.set('offset', nextOffset);
                const data = await request(`${api}?${params}`);
                if (version !== requestVersion) return;
                list.append(...data.exams.map(exam => examRow(exam, filters)));
                offset = data.nextOffset;
                more.hidden = offset === null;
                count.textContent = list.children.length ? `${list.children.length} đề đang hiển thị` : '';
                announce(message, list.children.length ? '' : 'Chưa có đề công khai phù hợp với bộ lọc.', list.children.length ? '' : 'empty');
            } catch (error) {
                if (version !== requestVersion) return;
                more.hidden = !nextOffset;
                announce(message, error.message, 'error');
            } finally {
                if (version === requestVersion) list.setAttribute('aria-busy', 'false');
            }
        }
        form.addEventListener('submit', event => {
            event.preventDefault();
            if (!wide.matches) filterBox.open = false;
            load();
        });
        form.addEventListener('reset', event => {
            event.preventDefault();
            for (const name of filterNames) form.elements[name].value = '';
            load();
        });
        more.addEventListener('click', () => { if (offset !== null) load(offset); });
        load();
    }

    function formatText(parent, string, spans = [], slots = false, bold = []) {
        const chars = Array.from(string || '');
        const append = text => {
            if (!slots) { parent.append(text); return; }
            for (const part of text.split(/(__★__|____|[(（][^\S\r\n]*[)）])/u)) {
                if (/^[(（][^\S\r\n]*[)）]$/u.test(part)) {
                    const blank = element('span', '（　　）', 'study-paren-blank');
                    blank.setAttribute('role', 'img');
                    blank.setAttribute('aria-label', 'Chỗ trống cần điền');
                    parent.append(blank);
                } else if (part === '____' || part === '__★__') {
                    const slot = element('span', part === '____' ? '\u00a0' : '★', 'study-slot');
                    slot.setAttribute('role', 'img');
                    slot.setAttribute('aria-label', part === '____' ? 'Ô trống' : 'Ô trống có dấu sao');
                    parent.append(slot);
                } else parent.append(part);
            }
        };
        // Underline and bold spans may overlap: cut the text at every span edge and mark each run (same as the Admin preview).
        const valid = list => (Array.isArray(list) ? list : []).filter(span => Array.isArray(span) &&
            Number.isInteger(span[0]) && Number.isInteger(span[1]) && span[0] >= 0 && span[0] < span[1] && span[1] <= chars.length);
        const underlines = valid(spans);
        const strong = valid(bold);
        const cuts = [...new Set([0, chars.length, ...underlines.flat(), ...strong.flat()])].sort((a, b) => a - b);
        const covers = (list, at) => list.some(([a, b]) => a <= at && at < b);
        for (let index = 0; index < cuts.length - 1; index++) {
            const text = chars.slice(cuts[index], cuts[index + 1]).join('');
            const [isUnderlined, isBold] = [covers(underlines, cuts[index]), covers(strong, cuts[index])];
            if (!isUnderlined && !isBold) { append(text); continue; }
            let mark = element(isUnderlined ? 'u' : 'strong', text);
            if (isUnderlined && isBold) {
                const wrap = element('strong');
                wrap.append(mark);
                mark = wrap;
            }
            parent.append(mark);
        }
    }

    function appendTable(host, block) {
        const scroll = element('div', undefined, 'study-table');
        scroll.tabIndex = 0;
        scroll.setAttribute('role', 'region');
        scroll.setAttribute('aria-label', 'Bảng trong đoạn đọc');
        const table = element('table');
        const head = table.createTHead().insertRow();
        for (const title of block.headers) {
            const th = element('th', title);
            th.scope = 'col';
            head.append(th);
        }
        const body = table.createTBody();
        for (const row of block.rows) {
            const tr = body.insertRow();
            for (const cell of row) tr.append(element('td', cell));
        }
        scroll.append(table);
        host.append(scroll);
    }

    function questionName(record, index) {
        return [skills[skillOf(record)], record.group && `Nhóm ${record.group}`,
            `Câu ${record.number || index + 1}`].filter(Boolean).join(' · ');
    }

    function renderResults(records, marked, onReview) {
        const { totals, bySkill, questions } = summarize(records, marked);
        const groups = get('test-review-groups');
        get('test-result-note').textContent = `${totals.correct} / ${records.length - totals.ungraded} câu có đáp án được làm đúng.`;
        get('test-totals').replaceChildren(...Object.entries(outcomes).map(([key, label]) => {
            const item = element('div');
            item.dataset.outcome = key;
            item.append(element('dt', label), element('dd', totals[key]));
            return item;
        }));
        get('test-skill-rows').replaceChildren(...Object.entries(skills).filter(([skill]) => bySkill.has(skill)).map(([skill, label]) => {
            const stats = bySkill.get(skill);
            const row = element('tr');
            const heading = element('th', label);
            heading.scope = 'row';
            const graded = stats.correct + stats.incorrect + stats.blank;
            if (graded) {
                const bar = element('progress', undefined, 'study-skill-bar');
                bar.max = graded;
                bar.value = stats.correct;
                bar.setAttribute('aria-hidden', 'true');
                heading.append(bar);
            }
            row.append(heading, ...Object.keys(outcomes).map(key => element('td', stats[key])));
            return row;
        }));

        groups.replaceChildren(...Object.entries(outcomes).map(([outcome, label]) => {
            const matches = questions.filter(question => question.outcome === outcome);
            const group = element('details', undefined, 'nihongo-disclosure study-disclosure study-review-group');
            const summary = element('summary');
            const badge = element('span', `${matches.length} câu`, 'study-outcome');
            badge.dataset.outcome = outcome;
            summary.append(element('span', label), badge);
            group.append(summary);
            group.open = matches.some(({ index }) => marked.get(records[index].id)?.choice != null);

            const list = element('ul', undefined, 'study-review-list');
            list.setAttribute('role', 'list');
            list.append(...matches.map(({ index }) => {
                const item = element('li');
                const button = element('button', questionName(records[index], index), 'study-button study-review-button');
                button.type = 'button';
                button.addEventListener('click', () => onReview(index));
                item.append(button);
                return item;
            }));
            group.append(matches.length ? list : element('p', 'Không có câu nào trong nhóm này.', 'study-meta study-review-empty'));
            return group;
        }));
    }

    async function startExam() {
        get('exam-catalog').hidden = true;
        get('exam-player').hidden = false;
        const status = get('exam-status');
        announce(status, 'Đang mở đề…', 'loading');
        const examApi = `${api}/${encodeURIComponent(examId)}`;
        let exam;
        try { exam = await request(examApi); }
        catch (error) { announce(status, error.message, 'error'); return; }

        get('exam-title').textContent = exam.title;
        const mode = get('exam-mode');
        mode.textContent = practice ? 'Ôn tập' : 'Thi thử';
        mode.dataset.mode = practice ? 'practice' : 'test';
        get('exam-meta').textContent = `${exam.level} · ${formatSession(exam.examSession)} · ${exam.questionCount} câu`;
        announce(status, '');
        if (!exam.records.length) {
            announce(status, 'Đề này chưa có câu hỏi.', 'empty');
            return;
        }

        function image(figure, alt) {
            const img = element('img');
            img.alt = figure.alt || alt;
            img.width = figure.width;
            img.height = figure.height;
            img.src = `${examApi}/media/${encodeURIComponent(figure.assetId)}`;
            return img;
        }

        const storageKey = `nihongo:jlpt-test:${examId}`;
        let saved;
        if (!practice) {
            try { saved = JSON.parse(sessionStorage.getItem(storageKey)); }
            catch { /* Continue when session storage is unavailable. */ }
        }
        const attempt = practice ? null : restoreAttempt(exam, saved);
        const picked = attempt?.picked ?? new Map();
        const marked = new Map();
        const workspace = get('exam-workspace');
        const questionList = get('question-list');
        const questionButtons = new Map();
        const submit = get('answer-submit');
        const previous = get('question-prev');
        const next = get('question-next');
        const feedback = get('answer-feedback');
        const bar = get('exam-progress-bar');
        const allQuestions = exam.records.map((_, index) => index);
        const part = () => attempt?.parts[attempt.partIndex];
        const availableQuestions = () => part()?.questions ?? allQuestions;
        let current = attempt?.current ?? 0;
        let submitted = false;
        let grading = false;
        let visiblePassage;
        let questionAnimation;
        const audio = get('exam-audio');
        const audioBox = get('exam-audio-box');
        const testAudio = get('test-audio');
        const audioStatus = get('test-audio-status');
        const playAudio = get('test-play-audio');
        let audioMode = '';
        function saveAttempt() {
            if (!attempt) return;
            const { partIndex, deadline, audioStartedAt } = attempt;
            try {
                sessionStorage.setItem(storageKey, JSON.stringify({
                    revision: exam.revision, partIndex, deadline, current, audioStartedAt, picked: [...picked], played: [...attempt.played]
                }));
            } catch { /* The in-page attempt remains usable. */ }
        }

        function buildQuestionList() {
            questionButtons.clear();
            questionList.replaceChildren(...availableQuestions().map((index, position) => {
                const item = element('li');
                const button = element('button', undefined, 'study-question-number');
                button.type = 'button';
                button.title = questionName(exam.records[index], index);
                button.append(element('span', position + 1, 'study-question-disc'));
                button.addEventListener('click', () => navigate(index));
                questionButtons.set(index, button);
                item.append(button);
                return item;
            }));
        }

        // Timed listening plays either the exam's single recording ('test') or the question's own clip once ('clip').
        const timedAudio = () => audioMode === 'test' || audioMode === 'clip';
        const ANSWER_SECONDS = 12;
        let audioKey = '';
        let answerTimer = null;
        let clipRecordId = null;

        function playTestAudio() {
            if (!timedAudio() || checkExpired()) return;
            playAudio.hidden = true;
            audioStatus.textContent = 'Đang tải bản nghe…';
            audio.play().catch(error => {
                if (!timedAudio()) return;
                if (error.name === 'NotAllowedError') {
                    playAudio.hidden = false;
                    audioStatus.textContent = 'Chọn Phát bản nghe để bắt đầu. Đồng hồ đang chạy.';
                } else if (error.name !== 'AbortError') {
                    audioStatus.textContent = 'Không phát được bản nghe.';
                }
            });
        }

        // A question with its own clip plays that clip; otherwise the exam's single recording, as before.
        function syncAudio(record) {
            const timedListening = part()?.listening ?? false;
            const clip = record?.audio;
            const canReplay = record && (practice || submitted) && skillOf(record) === 'listening' && (clip || exam.listeningAudio);
            const nextMode = timedListening ? (clip ? 'clip' : exam.listeningAudio ? 'test' : '') : canReplay ? 'replay' : '';
            const source = nextMode === 'clip' || (nextMode === 'replay' && clip) ? clip : nextMode ? exam.listeningAudio : '';
            testAudio.hidden = !timedListening;
            audioBox.hidden = nextMode !== 'replay';
            audioBox.querySelector('summary span').lastChild.textContent = clip ? ' Bản nghe của câu này' : ' Bản nghe của đề';
            if (timedListening && !nextMode) audioStatus.textContent = 'Câu này chưa có tệp nghe.';
            const key = `${nextMode}:${source}`;
            if (audioKey === key) return;
            clearInterval(answerTimer);
            const hadSource = Boolean(audioMode);
            audioMode = nextMode;
            audioKey = key;
            audio.pause();
            audioBox.open = false;
            playAudio.hidden = true;
            if (source) audio.src = `${examApi}/media/${encodeURIComponent(source)}`;
            else if (hadSource) {
                audio.removeAttribute('src');
                audio.load();
            }
            if (nextMode === 'test') playTestAudio();
            if (nextMode === 'clip') {
                // Like the real test, each clip is heard once: a question already heard stays silent.
                if (attempt.played.has(record.id)) audioStatus.textContent = 'Đã phát bản nghe của câu này.';
                else playTestAudio();
            }
        }

        // After a clip: some seconds to answer, then the next question of the part (the last one just waits).
        function countDownToNext(recordId) {
            clearInterval(answerTimer);
            let left = ANSWER_SECONDS;
            const step = () => {
                if (audioMode !== 'clip' || exam.records[current].id !== recordId) return clearInterval(answerTimer);
                const questions = availableQuestions();
                const position = questions.indexOf(current);
                const last = position === questions.length - 1;
                if (left > 0) {
                    audioStatus.textContent = last ? `Còn ${left} giây để chọn đáp án.` : `Còn ${left} giây để chọn đáp án, sau đó tự sang câu tiếp.`;
                    left--;
                    return;
                }
                clearInterval(answerTimer);
                if (last) audioStatus.textContent = 'Đã nghe hết phần này. Kiểm tra lại câu trả lời rồi nộp phần thi.';
                else navigate(questions[position + 1]);
            };
            step();
            answerTimer = setInterval(step, 1000);
        }

        audio.addEventListener('loadedmetadata', () => {
            if (audioMode === 'test' && attempt.audioStartedAt !== null && Number.isFinite(audio.duration)) {
                audio.currentTime = Math.min(audio.duration, Math.max(0, (Date.now() - attempt.audioStartedAt) / 1000));
            }
        });
        audio.addEventListener('playing', () => {
            if (audioMode === 'clip') {
                clipRecordId = exam.records[current].id;
                attempt.played.add(clipRecordId);
                saveAttempt();
                audioStatus.textContent = 'Đang phát bản nghe của câu này.';
                return;
            }
            if (audioMode !== 'test') return;
            if (attempt.audioStartedAt === null) {
                attempt.audioStartedAt = Date.now();
                saveAttempt();
            }
            audioStatus.textContent = 'Đang phát bản nghe.';
        });
        audio.addEventListener('ended', () => {
            if (audioMode === 'test') audioStatus.textContent = 'Bản nghe đã kết thúc.';
            if (audioMode === 'clip' && clipRecordId === exam.records[current].id) countDownToNext(clipRecordId);
        });
        playAudio.addEventListener('click', playTestAudio);

        function renderProgress() {
            const questions = availableQuestions();
            let answered = 0;
            for (const [index, button] of questionButtons) {
                const hasAnswer = picked.has(exam.records[index].id);
                if (hasAnswer) answered++;
                button.toggleAttribute('data-answered', hasAnswer);
                const label = `Câu ${button.textContent}, ${hasAnswer ? 'đã trả lời' : 'chưa trả lời'}`;
                if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
                if (index === current) button.setAttribute('aria-current', 'step');
                else button.removeAttribute('aria-current');
            }
            get('exam-progress').textContent = `Câu ${questions.indexOf(current) + 1}/${questions.length} · Đã chọn ${answered}/${questions.length}`;
            bar.max = questions.length;
            bar.value = answered;
            bar.parentElement.style.setProperty('--study-progress', questions.length ? answered / questions.length : 0);
        }

        function renderFeedback(record) {
            const result = marked.get(record.id);
            for (const option of get('question-options').children) {
                const value = Number(option.querySelector('input').value);
                const correct = result?.correctChoice === value;
                const incorrect = Boolean(result?.correctChoice && result.choice === value && !correct);
                option.dataset.outcome = correct ? 'correct' : incorrect ? 'incorrect' : '';
                option.querySelector('.study-choice-result').textContent = correct ? 'Đáp án đúng' : incorrect ? 'Bạn đã chọn' : '';
            }
            const explanation = get('answer-explanation');
            explanation.hidden = !result?.explanation;
            get('answer-explanation-text').textContent = result?.explanation ?? '';
            if (!result) announce(feedback, record.requiresAudio && !exam.listeningAudio && !record.audio ? 'Câu này cần bản nghe.' : '');
            else if (result.correctChoice === null) announce(feedback, 'Câu này chưa có đáp án để chấm.');
            else if (result.correct) announce(feedback, 'Bạn chọn đúng.', 'correct');
            else announce(feedback, `${result.choice === null ? 'Bạn bỏ trống câu này.' : 'Lựa chọn chưa đúng.'} Đáp án là lựa chọn ${result.correctChoice}.`, 'error');
        }

        function render() {
            const record = exam.records[current];
            const questions = availableQuestions();
            const position = questions.indexOf(current);
            previous.disabled = position === 0;
            next.disabled = position === questions.length - 1;
            submit.hidden = submitted;
            submit.disabled = grading;
            submit.textContent = practice ? 'Kiểm tra đáp án' :
                attempt.partIndex === attempt.parts.length - 1 ? 'Nộp bài thi' : 'Nộp phần thi';
            renderProgress();
            const passage = exam.passages.find(item => item.id === record.passageId);
            const passageBox = get('exam-passage');
            const passageBody = get('passage-content');
            passageBox.hidden = !passage;
            if (passage !== visiblePassage) {
                visiblePassage = passage;
                passageBox.open = Boolean(passage);
                passageBody.replaceChildren();
                if (passage) {
                    for (const block of passage.blocks?.length ? passage.blocks : [{ kind: 'text', text: passage.text }]) {
                        if (block.kind === 'table') appendTable(passageBody, block);
                        else {
                            const paragraph = element('p');
                            formatText(paragraph, block.text, block.underlines);
                            passageBody.append(paragraph);
                        }
                    }
                    for (const figure of passage.figures ?? []) passageBody.append(image(figure, 'Hình trong đoạn đọc'));
                }
            }
            const questionMedia = get('question-media');
            questionMedia.replaceChildren();
            if (record.figure) questionMedia.append(image(record.figure, 'Hình minh họa câu hỏi'));
            if (record.choiceFigure) questionMedia.append(image(record.choiceFigure, 'Các lựa chọn in trên đề'));
            get('question-label').textContent = questionName(record, current);
            const prompt = get('question-prompt');
            prompt.replaceChildren();
            formatText(prompt, record.prompt, record.promptUnderlines, true, record.promptBold);
            const options = get('question-options');
            options.replaceChildren();
            for (const choice of record.choices) {
                const label = element('label', undefined, 'study-option');
                const radio = element('input');
                radio.type = 'radio';
                radio.name = 'choice';
                radio.value = choice.id;
                radio.checked = picked.get(record.id) === choice.id;
                radio.disabled = submitted || grading;
                const text = element('span');
                text.append(element('span', `${choice.id}.`, 'study-choice-number'));
                if (choice.text) {
                    const japanese = element('span');
                    japanese.lang = 'ja';
                    formatText(japanese, choice.text, choice.underlines, false, choice.bold);
                    text.append(japanese);
                } else if (choice.presentation === 'figure') text.append('Xem hình');
                else if (choice.presentation === 'audio') text.append('Trong bản nghe');
                else text.append(`Lựa chọn ${choice.id}`);
                text.append(element('span', '', 'study-choice-result'));
                if (choice.figure) text.append(image(choice.figure, `Hình của lựa chọn ${choice.id}`));
                radio.addEventListener('change', () => {
                    if (checkExpired() || grading || submitted) return;
                    picked.set(record.id, choice.id);
                    marked.delete(record.id);
                    saveAttempt();
                    renderProgress();
                    renderFeedback(record);
                });
                label.append(radio, text);
                options.append(label);
            }
            renderFeedback(record);
            syncAudio(record);
        }

        function navigate(index) {
            if (checkExpired() || !availableQuestions().includes(index)) return;
            const changed = current !== index;
            current = index;
            saveAttempt();
            render();
            get('question-label').focus();
            if (changed && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                questionAnimation?.cancel();
                questionAnimation = get('answer-form').querySelector('fieldset').animate(
                    [{ opacity: 0, transform: 'translateX(0.75rem)' }, { opacity: 1, transform: 'none' }],
                    { duration: 240, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
            }
        }
        previous.addEventListener('click', () => {
            const questions = availableQuestions();
            navigate(questions[questions.indexOf(current) - 1]);
        });
        next.addEventListener('click', () => {
            const questions = availableQuestions();
            navigate(questions[questions.indexOf(current) + 1]);
        });

        function grade(answers) {
            return request(`${examApi}/grade`, { method: 'POST',
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: exam.revision, answers }) });
        }

        async function gradePractice() {
            if (grading || submitted) return;
            const id = exam.records[current].id;
            if (!picked.has(id)) { announce(feedback, 'Chọn một đáp án để kiểm tra.', 'error'); return; }
            grading = true;
            submit.disabled = true;
            submit.textContent = 'Đang kiểm tra…';
            get('question-options').querySelectorAll('input').forEach(input => { input.disabled = true; });
            try {
                const { results } = await grade([{ id, choice: picked.get(id) }]);
                for (const item of results) if (picked.get(item.id) === item.choice) marked.set(item.id, item);
                renderFeedback(exam.records[current]);
            } catch (error) {
                announce(feedback, error.message, 'error');
            } finally {
                grading = false;
                submit.disabled = false;
                submit.textContent = 'Kiểm tra đáp án';
                get('question-options').querySelectorAll('input').forEach(input => { input.disabled = false; });
            }
        }

        const setup = get('test-setup');
        const clock = get('test-clock');
        const clockTime = get('test-time');
        const clockAlert = get('test-time-alert');
        const dialog = get('test-submit-dialog');
        const retry = get('test-retry');
        const resultPanel = get('test-results');
        let ticker;
        let warned = false;
        let confirmationPart = null;

        function checkExpired() {
            if (!part() || Date.now() < attempt.deadline) return false;
            finishPart(true);
            return true;
        }

        function tick() {
            if (!part() || checkExpired()) return;
            const seconds = secondsLeft(attempt.deadline, Date.now());
            const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
            if (clockTime.textContent !== time) clockTime.textContent = time;
            if (seconds <= 60 && !warned) {
                warned = true;
                clockTime.dataset.urgent = 'true';
                clockAlert.textContent = 'Phần thi còn không quá một phút.';
            }
        }

        function watchTimer() {
            clearInterval(ticker);
            tick();
            if (part()) {
                clearInterval(ticker);
                ticker = setInterval(tick, 250);
            }
        }

        function showPart(focus) {
            if (checkExpired()) return;
            const active = part();
            setup.hidden = true;
            clock.hidden = false;
            workspace.hidden = false;
            const partTitle = get('test-part-title');
            partTitle.textContent = active.label;
            get('test-part-count').textContent = `Phần ${attempt.partIndex + 1}/${attempt.parts.length} · ${active.minutes} phút`;
            warned = false;
            delete clockTime.dataset.urgent;
            clockAlert.textContent = '';
            buildQuestionList();
            render();
            watchTimer();
            if (focus && !document.hidden) {
                workspace.closest('.main-content').scrollTo({ top: 0, behavior: 'instant' });
                partTitle.focus({ preventScroll: true });
            }
        }

        function finishPart(expired) {
            clearInterval(ticker);
            confirmationPart = null;
            if (dialog.open) dialog.close('timeout');
            const finished = part();
            const active = advance(attempt, expired ? attempt.deadline : Date.now());
            if (active) current = attempt.current;
            saveAttempt();
            if (active) {
                if (finished) announce(status, expired
                    ? `Hết giờ phần ${finished.label}. Hệ thống đã chốt câu trả lời.`
                    : `Đã nộp phần ${finished.label}.`, 'info');
                showPart(true);
                return;
            }
            clock.hidden = true;
            workspace.hidden = true;
            syncAudio(null);
            gradeFinished();
        }

        function confirmPart() {
            const active = part();
            const unanswered = active.questions.filter(index => !picked.has(exam.records[index].id)).length;
            const isLast = attempt.partIndex === attempt.parts.length - 1;
            get('test-submit-title').textContent = isLast ? 'Nộp bài thi?' : 'Nộp phần thi?';
            get('test-confirm-submit').textContent = isLast ? 'Nộp bài thi' : 'Nộp phần thi';
            const nextStep = isLast ? 'Hệ thống sẽ chấm bài sau khi nộp.' : 'Bài thi sẽ chuyển sang phần tiếp theo.';
            get('test-submit-note').textContent = `${unanswered ? `Còn ${unanswered} câu bỏ trống. ` : ''}${nextStep} Câu trả lời sẽ được khóa.`;
            confirmationPart = attempt.partIndex;
            dialog.returnValue = '';
            dialog.showModal();
        }

        async function gradeFinished() {
            if (grading || submitted) return;
            grading = true;
            retry.hidden = true;
            announce(status, 'Đã chốt bài thi. Đang chấm…', 'loading');
            try {
                const answers = exam.records.map(record => ({ id: record.id, choice: picked.get(record.id) ?? null }));
                const { results } = await grade(answers);
                for (const item of results) marked.set(item.id, item);
                submitted = true;
                get('progress-title').textContent = 'Xem lại bài làm';
                get('review-results').hidden = false;
                buildQuestionList();
                renderResults(exam.records, marked, index => {
                    workspace.hidden = false;
                    navigate(index);
                });
                resultPanel.hidden = false;
                announce(status, '');
                get('test-results-title').focus();
            } catch (error) {
                announce(status, `Đã chốt câu trả lời. ${error.message}`, 'error');
                retry.hidden = false;
                retry.focus();
            } finally {
                grading = false;
            }
        }

        function initTimedTest() {
            if (!attempt.parts.length) {
                announce(status, 'Đề này chưa có cấu hình thời gian thi thử.', 'error');
                return;
            }
            dialog.addEventListener('close', () => {
                if (confirmationPart === attempt.partIndex && dialog.returnValue === 'submit' && !checkExpired()) {
                    finishPart(false);
                }
                confirmationPart = null;
            });
            get('test-start').addEventListener('click', () => { if (attempt.partIndex === -1) finishPart(false); });
            retry.addEventListener('click', gradeFinished);
            get('review-results').addEventListener('click', () => {
                workspace.hidden = true;
                syncAudio(null);
                get('test-results-title').focus();
            });
            get('test-restart').addEventListener('click', () => {
                try { sessionStorage.removeItem(storageKey); } catch { /* Reload creates a new attempt. */ }
                location.reload();
            });
            document.addEventListener('visibilitychange', tick);
            window.addEventListener('pagehide', () => clearInterval(ticker));
            window.addEventListener('pageshow', () => { if (part()) watchTimer(); });

            if (part()) showPart(false);
            else if (attempt.partIndex === attempt.parts.length) gradeFinished();
            else {
                const plan = testParts(exam.level, exam.records);
                get('test-plan').replaceChildren(...attempt.parts.map(({ label, minutes }) => {
                    const item = element('li');
                    item.append(element('span', label), element('strong', `${minutes} phút`));
                    return item;
                }));
                const missing = plan.filter(item => !item.questions.length).map(item => item.label);
                const missingNote = get('test-missing-parts');
                missingNote.hidden = !missing.length;
                missingNote.textContent = `Phần không có câu trong đề này: ${missing.join(', ')}.`;
                setup.hidden = false;
            }
        }

        get('answer-form').addEventListener('submit', event => {
            event.preventDefault();
            if (practice) gradePractice();
            else if (!submitted && !checkExpired() && part()) confirmPart();
        });

        if (practice) {
            buildQuestionList();
            workspace.hidden = false;
            render();
        } else {
            initTimedTest();
        }
    }

    // Below 64rem the question list is a bottom sheet; CSS shows it inline on desktop, so this only toggles a class.
    function initQuestionSheet() {
        const setOpen = window.initBottomSheet(get('question-sheet'), get('question-sheet-toggle'),
            [get('answer-form').closest('.study-question'), document.querySelector('.study-exam-header'), document.querySelector('.top-header')]);
        // Picking a question already navigated (its own listener ran first); just get out of the way.
        get('question-list').addEventListener('click', event => { if (event.target.closest('.study-question-number')) setOpen(false); });
    }

    if (examId) { initQuestionSheet(); startExam(); }
    else startCatalog();
})();
