// Ôn tập hôm nay: the cards due across all sets, shown one at a time and graded Quên / Khó / Nhớ / Dễ
// (services/flashcardReview.js sets the next review from the grade). The session is a book: the word is on the left
// page, the answer is written on the right page by a pen (and rubbed out by an eraser), the grade is circled in red.
(() => {
    const byId = id => document.getElementById('review-' + id);
    const status = byId('status');
    const progress = byId('progress');
    const card = byId('card');
    const front = byId('front');
    const back = byId('back');
    const term = byId('term');
    const readingEl = byId('reading');
    const speak = byId('speak');
    const grades = byId('grades');
    const done = byId('done');
    const deck = byId('deck');
    const sheet = byId('sheet');
    const marks = byId('stamp');
    const cells = byId('cells');
    const slips = byId('notes');
    const count = byId('count');
    const live = byId('live');
    const backButton = byId('turnback');
    const forwardButton = byId('turnforward');
    const historyNote = byId('history');
    const entry = deck.querySelector('.review-entry');
    const frontLeaf = deck.querySelector('.review-leaf-front');
    const backLeaf = deck.querySelector('.review-leaf-back');
    const desk = matchMedia('(min-width: 64rem)');   // two pages open; below it the book shows one page
    const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Unified_Ideograph}]/u;
    const MAX_CELLS = 60;   // past this a plain bar under the book stands in for the index tabs
    const GRADES = ['again', 'hard', 'good', 'easy'];
    let queue = [];
    let total = 0;       // cards due when the page opened (or since the last batch)
    let reviewed = new Set();
    let tomorrow = 0;
    let saving = false;
    let revealed = false;   // the answer has been written once for this card: grading is open
    let shown = false;      // the answer is on the page now (Space rubs it out and writes it again)
    let view = 0;           // which show/hide is current, so a late eraser does not undo a newer write
    let speech = '';
    // This session's latest grade and interval (days) per card, in the order first graded: the tabs and the summary.
    const graded = new Map();
    let startedAt = 0;
    let streak = 0;      // grades in a row without Quên
    // The cards graded this session, in order, each as it was answered: turning back shows them again, and the
    // latest answer of a card can be changed (regraded) the same day.
    const past = [];
    let look = -1;       // -1: the card in play; otherwise which of `past` lies open
    const NAMES = { again: 'Quên', hard: 'Khó', good: 'Nhớ', easy: 'Dễ' };
    const streakOf = () => { let n = 0; for (let i = past.length - 1; i >= 0 && past[i].grade !== 'again'; i--) n++; return n; };
    const latestOf = i => past.findLastIndex(entry => entry.card.id === past[i].card.id) === i;
    // The reading written on the card (あく for 開く), so the voice does not guess another reading of the kanji.
    const spoken = () => window.NihongoCardSpeech?.cardSpeech(front.textContent, back.textContent) ?? front.textContent;

    function say(message, kind = '') {
        status.textContent = message;
        status.dataset.kind = kind;
    }

    // 0 days: back in a few minutes; then days, months, years.
    function when(days) {
        if (days === 0) return '10 phút';
        if (days < 30) return `${days} ngày`;
        if (days < 365) return `${Math.round(days / 30)} tháng`;
        return `${Math.round(days / 365 * 10) / 10} năm`.replace('.', ',');
    }

    function renderFace(face, html) {
        face.innerHTML = window.safeFlashcardHtml(html || '');
        // Sensei saves plain text: show it as one field, as the set view does.
        if (face.childElementCount === 0 && face.textContent.trim()) {
            const field = document.createElement('p');
            field.textContent = face.textContent;
            face.replaceChildren(field);
        }
    }

    // The back as a dictionary entry: the reading already stands in 【】 after the word, so a meaning written as
    // "あく — mở" starts after it; a later field in Japanese is an example (例), with the word marked in it.
    function shapeEntry(word, reading) {
        const first = back.firstElementChild;
        if (first && reading) {
            if (first.textContent.trim() === reading && back.childElementCount > 1) first.remove();
            else {
                const node = document.createTreeWalker(first, NodeFilter.SHOW_TEXT).nextNode();
                const lead = node && node.data.match(new RegExp(`^\\s*${reading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-–—:：|｜/／,，、]\\s*`, 'u'));
                if (lead && node.data.length > lead[0].length) node.data = node.data.slice(lead[0].length);
            }
        }
        for (const field of [...back.children].slice(1)) {
            if (!JAPANESE.test(field.textContent)) continue;
            field.classList.add('is-example');
            const text = document.createElement('span');   // one grid cell beside the 例 mark, however the field is built
            text.append(...field.childNodes);
            field.append(text);
            if (!word) continue;
            const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                const at = node.data.indexOf(word);
                if (at < 0) continue;
                const mark = document.createElement('mark');
                const rest = node.splitText(at);
                rest.splitText(word.length);
                mark.append(rest.cloneNode());
                rest.replaceWith(mark);
                break;
            }
        }
    }

    // A long word or a sentence gets a smaller size than a two-kanji word.
    const sizeFor = text => (Array.from(text.trim()).length <= 4 ? '' : Array.from(text.trim()).length <= 8 ? 'lg' : 'md');
    const againCount = () => [...graded.values()].filter(item => item.grade === 'again').length;

    function updateProgress() {
        const left = Math.max(0, total - reviewed.size);
        progress.max = Math.max(total, 1);
        progress.value = reviewed.size;
        // the page number: this card's place in today's book
        count.firstElementChild.textContent = Math.min(reviewed.size + 1, Math.max(total, 1));
        count.lastElementChild.textContent = total;
        backLeaf.querySelector('.review-folio-copy').textContent = count.textContent;
        // the stacks either side of the open book
        deck.style.setProperty('--review-left', total ? (left / total).toFixed(3) : '0');
        deck.style.setProperty('--review-read', total ? (reviewed.size / total).toFixed(3) : '0');
        // one index tab per graded card, inked with its latest grade
        const useTabs = total > 0 && total <= MAX_CELLS;
        progress.hidden = total === 0 || useTabs;
        cells.hidden = !useTabs || graded.size === 0;
        if (useTabs) {
            const order = [...graded.entries()];
            while (cells.childElementCount < order.length) cells.append(document.createElement('li'));
            while (cells.childElementCount > order.length) cells.lastElementChild.remove();
            order.forEach(([id, item], index) => {
                cells.children[index].dataset.ink = item.grade;
                cells.children[index].dataset.id = id;
            });
        }
        // a son slip for each Quên still to come back
        const waiting = againCount();
        while (slips.childElementCount < waiting) slips.append(document.createElement('span'));
        while (slips.childElementCount > waiting) slips.lastElementChild.remove();
        return left;
    }

    // A card's face as text: its first field (the word, or the first meaning) and all of it (for the speech).
    function faceText(html) {
        const box = document.createElement('div');
        box.innerHTML = window.safeFlashcardHtml(html || '');
        const all = box.textContent.trim();
        const first = (box.firstElementChild?.textContent ?? all).trim().split('\n')[0].trim();
        return { first: first || all, all };
    }
    // the done screen: the 評価欄 glyph of each grade, Dễ first round the donut
    const GLYPHS = { again: '忘', hard: '難', good: '覚', easy: '易' };
    const RING = 2 * Math.PI * 48;
    const SVG = 'http://www.w3.org/2000/svg';
    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    async function finish() {
        say('');
        const cards = graded.size;
        if (!card.hidden && cards) await motion.close();   // the book shuts first
        card.hidden = true;
        look = -1;
        syncNav();
        deck.classList.remove('is-closing');
        updateProgress();
        done.classList.toggle('is-empty', !cards);
        byId('book').classList.toggle('is-rest', !cards);
        byId('done-seal').textContent = cards ? '完' : '休';
        byId('done-title').textContent = cards ? 'Xong phần ôn hôm nay' : 'Hôm nay không có thẻ đến hạn';
        for (const id of ['hero', 'detail', 'more']) byId(id).hidden = !cards;
        const more = byId('more');
        more.setAttribute('aria-expanded', 'false');
        byId('detail').classList.remove('is-open');
        const all = byId('all');
        all.hidden = false;
        all.lastElementChild.replaceChildren(...(tomorrow
            ? ['Ngày mai có ', el('b', '', tomorrow), ' thẻ cần ôn (tất cả bộ thẻ)']
            : ['Ngày mai chưa có thẻ nào đến hạn (tất cả bộ thẻ)']));
        const lead = byId('done-text');
        lead.hidden = Boolean(cards);
        const remark = byId('remark');
        if (!cards) {
            remark.textContent = 'Nghỉ một hôm cũng được';
            remark.dataset.tone = 'moss';
            lead.textContent = tomorrow ? 'Các thẻ bạn đã ôn đều đang được hẹn ở những ngày sau.' : 'Học thêm bộ thẻ để có thẻ vào lịch ôn.';
            done.hidden = false;
            byId('done-title').focus();
            return;
        }

        // How it went is read from each card's first answer (a Quên card comes back until it is not Quên, so its
        // last answer never is); when it comes back is its last answer's interval.
        const firsts = new Map();
        for (const entry of past) if (!firsts.has(entry.card.id)) firsts.set(entry.card.id, entry);
        const counts = Object.fromEntries(GRADES.map(grade => [grade, 0]));
        for (const entry of firsts.values()) counts[entry.grade]++;
        const pct = Math.round((counts.good + counts.easy) / cards * 100);
        let run = 0, best = 0;
        for (const entry of past) { run = entry.grade === 'again' ? 0 : run + 1; best = Math.max(best, run); }
        const seconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const [tone, words] = pct >= 80 ? ['moss', 'Trí nhớ tốt!'] : pct >= 50 ? ['ink', 'Ổn rồi, ôn đều nhé'] : ['shu', 'Nhiều thẻ khó, mai ôn tiếp'];
        remark.textContent = words;
        remark.dataset.tone = tone;
        done.dataset.pct = pct;

        // the donut: an arc per grade, a hair of paper between arcs
        const arcs = byId('arcs');
        arcs.replaceChildren();
        let at = 0;
        for (const grade of ['easy', 'good', 'hard', 'again']) {
            if (!counts[grade]) continue;
            const length = counts[grade] / cards * RING;
            const arc = document.createElementNS(SVG, 'circle');
            for (const [name, value] of Object.entries({ r: 48, cx: 60, cy: 60, stroke: grade === 'good' ? 'url(#review-hatch)' : `var(--c-${grade})`,
                'stroke-dasharray': `${Math.max(0.5, length - (counts[grade] === cards ? 0 : 2.2))} ${RING}`, 'stroke-dashoffset': -at })) arc.setAttribute(name, value);
            arc.dataset.length = length;
            arcs.append(arc);
            at += length;
        }
        byId('donut').setAttribute('aria-label', `${pct}% nhớ tốt: ${['easy', 'good', 'hard', 'again'].map(grade => `${NAMES[grade]} ${counts[grade]}`).join(', ')}`);
        byId('pct').textContent = pct;
        byId('fig-cards').textContent = cards;
        byId('fig-time').textContent = seconds < 60 ? seconds : Math.round(seconds / 60);
        byId('fig-unit').textContent = seconds < 60 ? 'giây' : 'phút';
        byId('fig-run').textContent = best;

        // each grade's row and, under it, the words first answered with it; each word says itself
        byId('dist').replaceChildren(...GRADES.map(grade => {
            const item = el('li', 'rd-grade');
            item.dataset.g = grade;
            const row = el('button', 'rd-row');
            row.type = 'button';
            const bar = el('span', 'rd-bar');
            bar.setAttribute('aria-hidden', 'true');
            const fill = el('i');
            fill.style.setProperty('--w', `${counts[grade] / cards * 100}%`);
            bar.append(fill);
            const ring = el('span', 'rd-ring', GLYPHS[grade]);
            ring.setAttribute('aria-hidden', 'true');
            const chevron = el('i', 'fa-solid fa-chevron-down');
            chevron.setAttribute('aria-hidden', 'true');
            row.append(ring, el('b', '', NAMES[grade]), bar, el('strong', '', counts[grade]), chevron);
            row.setAttribute('aria-label', `${NAMES[grade]}: ${counts[grade]} thẻ`);
            item.append(row);
            if (!counts[grade]) { row.disabled = true; return item; }
            const list = el('ul', 'rd-words');
            list.id = `review-words-${grade}`;
            row.setAttribute('aria-controls', list.id);
            row.setAttribute('aria-expanded', String(grade === 'again' || grade === 'hard'));
            for (const entry of firsts.values()) {
                if (entry.grade !== grade) continue;
                const face = faceText(entry.card.frontHTML), meaning = faceText(entry.card.backHTML);
                const word = el('button', 'rd-word');
                word.type = 'button';
                word.dataset.say = window.NihongoCardSpeech?.cardSpeech(face.all, meaning.all) ?? face.first;
                word.setAttribute('aria-label', `Nghe ${face.first}, ${meaning.first}`);
                const term = el('b', '', face.first);
                term.lang = 'ja';
                const icon = el('i', 'fa-solid fa-volume-high');
                icon.setAttribute('aria-hidden', 'true');
                word.append(term, el('span', '', meaning.first), icon);
                const li = el('li');
                li.append(word);
                list.append(li);
            }
            item.append(list);
            return item;
        }));

        // when the cards just reviewed come back (their sum is the cards reviewed); Quên ones were done again here
        const days = [...graded.values()].map(item => item.days);
        const stops = [['Hôm nay', days.filter(d => d < 1).length], ['Ngày mai', days.filter(d => d >= 1 && d < 2).length],
            ['Tuần này', days.filter(d => d >= 2 && d <= 7).length], ['Sau 1 tuần', days.filter(d => d > 7).length]];
        const most = Math.max(...stops.map(stop => stop[1]));
        byId('sched-title').textContent = `Lịch hẹn ôn ${cards} thẻ vừa ôn`;
        byId('line').replaceChildren(...stops.map(([label, value]) => {
            const stop = el('li', `rd-stop${value ? '' : ' is-zero'}${value && value === most ? ' is-big' : ''}`);
            const dot = el('i');
            dot.setAttribute('aria-hidden', 'true');
            const figure = el('b', '', value);
            figure.append(el('small', '', 'thẻ'));
            stop.append(el('span', '', label), dot, figure);
            return stop;
        }));
        const note = [];
        if (counts.again) note.push(`${counts.again} thẻ Quên đã được ôn lại ngay trong buổi; lịch hẹn tính theo lần chấm cuối.`);
        if (stops[0][1]) note.push('"Hôm nay" là thẻ còn hẹn ôn lại trong ngày.');
        byId('sched-note').textContent = note.join(' ');
        byId('sched-note').hidden = !note.length;

        done.hidden = false;
        byId('done-title').focus();
        motion.finished(byId('done-seal'));
        motion.tally(done, pct);
    }

    // A card's pages: the word, the answer as a dictionary entry, the grading box printed with its intervals.
    function renderCard(current) {
        byId('set').textContent = current.setTitle;
        backLeaf.querySelector('.review-set-copy').textContent = current.setTitle;
        renderFace(front, current.frontHTML);
        renderFace(back, current.backHTML);
        const word = (front.firstElementChild?.textContent ?? front.textContent).trim();
        term.textContent = word;
        term.dataset.size = sizeFor(word);
        front.dataset.size = sizeFor(word);
        speech = spoken().trim();
        readingEl.textContent = `【${speech}】`;   // brackets as text, so the pen writes them with the reading
        readingEl.hidden = !speech || speech === word || !JAPANESE.test(word);
        shapeEntry(word, readingEl.hidden ? '' : speech);
        for (const button of grades.querySelectorAll('[data-grade]')) {
            button.querySelector('.review-when').textContent = when(current.next[button.dataset.grade]);
            button.disabled = true;
            button.classList.remove('is-chosen');
        }
        grades.classList.remove('is-chosen');
        marks.replaceChildren();
        speak.hidden = !JAPANESE.test(speech);
        sheet.scrollTop = 0;
        fitSheet();
    }

    // The buttons under the book and the note over it, for where the reader is in the session's pages.
    function syncNav() {
        backButton.hidden = past.length === 0 || card.hidden;
        backButton.disabled = look === 0;
        forwardButton.hidden = look === -1 || card.hidden;
        forwardButton.firstChild.textContent = look === past.length - 1 ? 'Về thẻ đang ôn ' : 'Thẻ sau ';
        historyNote.hidden = look === -1;
        deck.classList.toggle('is-looking-back', look !== -1);
        // on the open book the left page turns back to the card before (there is no button for it there)
        const canGoBack = past.length > 0 && look !== 0 && !card.hidden;
        deck.classList.toggle('can-go-back', canGoBack);
        if (canGoBack) frontLeaf.title = 'Lật lại thẻ trước (←)'; else frontLeaf.removeAttribute('title');
        byId('grades-title').textContent = look === -1 ? 'Bạn nhớ thẻ này thế nào?' : latestOf(look) ? 'Chấm lại: chọn mức khác' : 'Đã ôn lại sau đó';
    }
    // the note over a card looked at again: what it was graded, and whether it can still be changed
    function noteOn(entry, changedFrom = null) {
        const name = document.createElement('b');
        name.textContent = NAMES[entry.grade];
        const parts = changedFrom ? ['Đã chấm lại: ', name, ' '] : ['Đang xem lại thẻ đã ôn: đã chấm ', name];
        if (changedFrom) { const was = document.createElement('s'); was.textContent = NAMES[changedFrom]; parts.push(was); }
        parts.push(`, ${entry.days === 0 ? 'quay lại cuối buổi' : `ôn lại sau ${when(entry.days)}`}.`);
        if (!changedFrom) parts.push(latestOf(look) ? ' Chọn mức khác để chấm lại.' : ' Thẻ này đã được ôn lại sau đó.');
        historyNote.lastElementChild.replaceChildren(...parts);
    }

    function showCard() {
        const current = queue[0];
        if (!current) return load();
        startedAt ||= Date.now();
        look = -1;
        renderCard(current);
        revealed = false;
        shown = false;
        view++;
        deck.classList.remove('is-revealed', 'is-shown');
        sheet.setAttribute('aria-label', 'Viết đáp án');
        live.textContent = '';
        card.hidden = false;
        syncNav();
        const left = updateProgress();
        const again = againCount();
        say(`Còn ${left} thẻ cần ôn hôm nay.` + (again ? ` ${again} thẻ Quên sẽ quay lại cuối buổi.` : ''), 'count');
        // the next page takes the focus (the grade buttons it was on are gone); the first page waits for the reader
        if (reviewed.size) sheet.focus({ preventScroll: true });
    }

    // A card graded earlier this session, open again: its answer written, its grade circled, the page number it had.
    function showPast(i) {
        look = i;
        const entry = past[i];
        renderCard(entry.card);
        revealed = true;
        shown = true;
        view++;
        deck.classList.add('is-revealed', 'is-shown');
        sheet.setAttribute('aria-label', 'Xoá đáp án');
        motion.mark(entry.grade);
        grades.querySelectorAll('[data-grade]').forEach(button => { button.disabled = !latestOf(i); });
        syncNav();
        noteOn(entry);
        updateProgress();
        count.firstElementChild.textContent = i + 1;
        backLeaf.querySelector('.review-folio-copy').textContent = count.textContent;
        live.textContent = `Trang ${i + 1}: ${entry.card.frontHTML ? front.textContent.trim() : ''}, đã chấm ${NAMES[entry.grade]}.`;
        sheet.focus({ preventScroll: true });
    }

    // Turning back and forth through the session's pages. The page turns over the new one, as after a grade.
    function goBack() {
        if (saving || card.hidden || !past.length || look === 0) return;
        motion.settle();
        const turn = motion.prepareTurn('back', -1);
        showPast(look === -1 ? past.length - 1 : look - 1);
        turn.play();
    }
    async function goForward() {
        if (saving || card.hidden || look === -1) return;
        motion.settle();
        const turn = motion.prepareTurn('forward', 1);
        if (look + 1 < past.length) showPast(look + 1);
        else await showCard();
        if (card.hidden) return turn.drop();
        turn.play();
    }

    // A long answer scrolls inside its area; then a swipe starting there is the scroll's, not the page's.
    const fitSheet = () => sheet.classList.toggle('is-scrollable', sheet.scrollHeight > sheet.clientHeight + 2);
    new ResizeObserver(fitSheet).observe(sheet);

    // The first time for a card: the answer is written and the grading box opens.
    function reveal() {
        if (!queue[0] || revealed || saving) return;
        revealed = true;
        deck.classList.add('is-revealed');
        grades.querySelectorAll('[data-grade]').forEach(button => { button.disabled = false; });
        show(true);
        // read out to screen readers only: on screen the page already shows it
        const said = back.textContent.replace(/\s+/g, ' ').trim();
        live.textContent = `Đáp án: ${readingEl.hidden ? '' : speech + ', '}${said}`;
        grades.querySelector('[data-grade="good"]').focus({ preventScroll: true });
    }

    // Write the answer onto the page, or rub it out. The state changes at once; the pen and the eraser only show it.
    function show(on) {
        shown = on;
        const token = ++view;
        sheet.setAttribute('aria-label', on ? 'Xoá đáp án' : 'Viết lại đáp án');
        if (on) {
            deck.classList.add('is-shown');
            motion.write();
        } else {
            motion.erase().then(() => {
                if (token !== view) return;
                deck.classList.remove('is-shown');
                motion.sink();
            });
        }
    }

    async function grade(value) {
        if (look !== -1) return regrade(value);
        const current = queue[0];
        if (!current || saving || !revealed) return;
        motion.settle();
        if (!shown) { show(true); motion.settle(); }   // the answer goes back on the page before it is marked
        saving = true;
        grades.querySelectorAll('button').forEach(button => { button.disabled = true; });
        const circled = motion.circle(value);   // the red pen circles at once; the page only turns once the grade is saved
        let data;
        try {
            const response = await window.fetchWithAuth('/api/flashcards/review', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cardId: current.id, grade: value })
            });
            data = await response.json().catch(() => null);
            if (!response.ok || !data) throw new Error(data?.error || 'Chưa lưu được kết quả.');
        } catch (error) {
            motion.lift();
            // fetch rejects with a TypeError when the network is down
            const message = error instanceof TypeError ? 'Mất kết nối mạng, chưa lưu được kết quả.' : error.message;
            say(`${message} Thẻ vẫn còn đây: chọn lại mức nhớ để thử lại.`, 'error');
            grades.querySelectorAll('button').forEach(button => { button.disabled = false; });
            grades.querySelector(`[data-grade="${value}"]`).focus({ preventScroll: true });
            saving = false;
            return;
        }
        queue.shift();
        reviewed.add(current.id);
        graded.set(current.id, { grade: value, days: current.next[value] });
        past.push({ card: current, grade: value, days: current.next[value] });
        streak = streakOf();
        // A forgotten card comes back at the end of this session.
        if (value === 'again') queue.push({ ...current, next: data.next });
        await circled;
        const turn = motion.prepareTurn(value);   // copies of the pages as they are, before the next card is written in
        saving = false;   // saved: whatever the motion does, the next card comes
        await showCard();   // the last card: waits for the next batch (or shuts the book) before anything turns
        if (card.hidden) return turn.drop();
        motion.ink(current.id, value);
        turn.play();
        if (streak && streak % 10 === 0) {
            say(`${status.textContent} Chuỗi ${streak} thẻ liền không Quên!`);
            motion.milestone(count);
        }
    }

    // Change the grade of a card looked at again: the eraser rubs the old circle out, the red pen circles the new one,
    // and the server works the schedule out again from before the first answer. A failed save puts the old circle back.
    async function regrade(value) {
        const entry = past[look];
        if (!entry || saving || value === entry.grade || !latestOf(look)) return;
        saving = true;
        const was = entry.grade, at = look;
        grades.querySelectorAll('button').forEach(button => { button.disabled = true; });
        const redrawn = motion.remark(was, value);
        let data;
        try {
            const response = await window.fetchWithAuth('/api/flashcards/review/regrade', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ cardId: entry.card.id, grade: value })
            });
            data = await response.json().catch(() => null);
            if (!response.ok || !data) throw new Error(data?.error || 'Chưa chấm lại được.');
        } catch (error) {
            await redrawn;
            motion.restore(was);
            const message = error instanceof TypeError ? 'Mất kết nối mạng, chưa chấm lại được.' : error.message;
            say(`${message} Mức cũ vẫn giữ nguyên: chọn lại để thử lần nữa.`, 'error');
            grades.querySelectorAll('button').forEach(button => { button.disabled = false; });
            grades.querySelector(`[data-grade="${value}"]`).focus({ preventScroll: true });
            saving = false;
            return;
        }
        entry.grade = value;
        entry.days = data.interval;
        graded.set(entry.card.id, { grade: value, days: data.interval });
        // a card changed to Quên comes back at the end of the session; changed from Quên, it no longer does
        if (value === 'again' && was !== 'again') queue.push({ ...entry.card, next: data.next });
        if (was === 'again' && value !== 'again') {
            const waiting = queue.findIndex(item => item.id === entry.card.id);
            if (waiting >= 0) queue.splice(waiting, 1);
        }
        streak = streakOf();
        await redrawn;
        saving = false;
        if (look !== at) return;
        updateProgress();
        count.firstElementChild.textContent = at + 1;
        backLeaf.querySelector('.review-folio-copy').textContent = count.textContent;
        motion.ink(entry.card.id, value);
        noteOn(entry, was);
        say(`Còn ${Math.max(0, total - reviewed.size)} thẻ cần ôn hôm nay.`, 'count');
        live.textContent = `Đã chấm lại: ${NAMES[value]}.`;
        grades.querySelectorAll('button').forEach(button => { button.disabled = false; });
        grades.querySelector(`[data-grade="${value}"]`).focus({ preventScroll: true });
    }

    async function load() {
        say('Đang tải thẻ cần ôn…');
        try {
            const response = await window.fetchWithAuth('/api/flashcards/review?limit=50');
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) throw new Error(data?.error || 'Không tải được thẻ cần ôn.');
            tomorrow = data.tomorrow;
            // Forgotten cards still waiting in this session stay ahead of the new batch.
            const waiting = new Set(queue.map(item => item.id));
            queue = [...queue, ...data.cards.filter(item => !waiting.has(item.id))];
            total = Math.max(total, reviewed.size + data.due);
            if (!queue.length) return finish();
            showCard();
        } catch (error) {
            say(error.message, 'error');
        }
    }

    // ───── motion: the pen writes, the eraser rubs out, the red pen circles, the page turns, the book shuts ─────
    // WAAPI on transform, opacity, clip-path and an SVG stroke; drawn effects through fc-sakuga.js / SakugaFX. Every
    // step's animations are tracked, and settle() runs them all to their end at once, so a key pressed mid-motion never
    // stacks one turn on another. Under prefers-reduced-motion nothing moves: the state changes and the marks are drawn.
    const motion = (() => {
        const fx = window.SakugaFX;
        const FcFx = window.FcFx;
        const reduce = matchMedia('(prefers-reduced-motion: reduce)');
        const still = () => reduce.matches;
        const drawn = () => Boolean(fx && FcFx?.live());
        const tools = document.querySelector('.review-tools');
        const pen = byId('pen'), redPen = byId('redpen'), eraser = byId('eraser');
        const OUT = 'cubic-bezier(0.2, 0.7, 0.2, 1)', TURN = 'cubic-bezier(0.45, 0.05, 0.3, 1)';
        // a softer mark for Quên, a brighter one up to Dễ ("Âm thanh hiệu ứng" sets the volume, 0 is silent)
        const SOUNDS = {
            again: { from: 120, to: 46, length: 0.09, gain: 0.35, click: 0.12 },
            hard: { from: 150, to: 52, length: 0.1, gain: 0.45, click: 0.2 },
            good: { from: 180, to: 58, length: 0.11, gain: 0.6, click: 0.32 },
            easy: { from: 210, to: 66, length: 0.13, gain: 0.8, click: 0.45 },
        };
        let running = [];
        const track = list => { running.push(...list); return Promise.all(list.map(a => a.finished.catch(() => {}))); };
        function settle() {
            const list = running;
            running = [];
            // a cancelled one (idle) stays cancelled: finishing it would put its end state back on the page
            for (const animation of list) { if (animation.playState === 'idle') continue; try { animation.finish(); } catch { animation.cancel(); } }
        }
        // the site palette, with moss for the drawn accents (son stays the teacher's pen)
        function paint() {
            FcFx.theme();
            fx.P.accent = getComputedStyle(document.documentElement).getPropertyValue('--ds-moss').trim();
        }
        const doc = r => ({ l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY, w: r.width, h: r.height });
        // where the ink is: the text's own extent (and its first line), not the block's
        function inkOf(el) {
            const range = document.createRange();
            range.selectNodeContents(el);
            const lines = [...range.getClientRects()].filter(r => r.width > 1);
            if (!lines.length) return null;
            const all = doc(range.getBoundingClientRect()), first = doc(lines[0]);
            return { ...all, lineL: first.l, lineR: first.r, y: first.b - first.h * 0.2 };
        }
        const at = (x, y) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        const path = (points, total) => points.map(([t, x, y, o = 1]) => ({ transform: at(x, y), opacity: o, offset: Math.min(1, t / total) }));
        // what the pen writes and the eraser rubs out: the headword line, then each field, as far down as the page shows
        function lines() {
            const view = sheet.getBoundingClientRect();
            return [entry, ...back.children].filter(el => el.getBoundingClientRect().top < view.bottom - 8);
        }
        let rubbed = [];   // the eraser's clips, kept (fill forwards) until the page is shown clean or written again

        // ── the ink pen writes the answer, line after line (≤ 400 ms on desktop until the last line is down) ──
        function write() {
            settle();
            rubbed.forEach(a => a.cancel());   // a rub-out cut short by this write must not leave the lines clipped away
            rubbed = [];
            if (still()) return Promise.resolve();
            const anims = [], start = 0;
            const parts = lines().map(el => ({ el, ink: inkOf(el), box: doc(el.getBoundingClientRect()) })).filter(p => p.ink);
            // an example's 例 mark is drawn before its text (a pseudo-element the text range leaves out): write it too
            for (const p of parts) if (p.el.classList.contains('is-example')) { p.ink.l = p.box.l; p.ink.lineL = p.box.l; }
            if (!parts.length) return track(anims);
            // the whole page is written in the same time however many lines it has (a long back writes faster)
            const ENTRY = 50, LEAVE = 90, LIFT = Math.min(22, 60 / Math.max(1, parts.length - 1)), WRITE = 300 - LIFT * (parts.length - 1) - start * 0.5;
            const width = parts.reduce((sum, p) => sum + Math.max(1, p.ink.lineR - p.ink.lineL), 0);
            let t = start + ENTRY;
            const route = [[start, parts[0].ink.lineL + 70, parts[0].ink.y + 60, 0], [t, parts[0].ink.lineL, parts[0].ink.y]];
            parts.forEach((p, i) => {
                const d = WRITE * Math.max(1, p.ink.lineR - p.ink.lineL) / width;
                // the line is uncovered right behind the nib (the whole field, if it runs to more lines)
                anims.push(p.el.animate([{ clipPath: `inset(-0.5em ${p.box.r - p.ink.l}px -0.5em 0px)` }, { clipPath: `inset(-0.5em ${Math.max(0, p.box.r - p.ink.r)}px -0.5em 0px)` }],
                    { delay: t, duration: d, easing: 'linear', fill: 'backwards' }));
                // along the line with the small rise and fall of a writing hand
                for (let k = 0; k <= 4; k++) route.push([t + d * k / 4, p.ink.lineL + (p.ink.lineR - p.ink.lineL) * k / 4, p.ink.y + (k % 2 ? -1.8 : 0)]);
                t += d;
                const next = parts[i + 1];
                if (next) { route.push([t + LIFT / 2, (p.ink.lineR + next.ink.lineL) / 2, (p.ink.y + next.ink.y) / 2 - 10]); t += LIFT; route.push([t, next.ink.lineL, next.ink.y]); }
            });
            const last = parts[parts.length - 1].ink;
            route.push([t + LEAVE, last.lineR + 50, last.y + 70, 0]);
            anims.push(pen.animate(path(route, t + LEAVE), { duration: t + LEAVE, easing: 'linear' }));
            return track(anims);
        }

        // ── the eraser rubs it out, back and forth, left to right; crumbs roll off and shrink away ──
        function erase() {
            settle();
            if (still()) return Promise.resolve();
            const els = lines();
            const boxes = els.map(el => ({ el, ...doc(el.getBoundingClientRect()) }));
            const inks = els.map(inkOf).filter(Boolean);
            if (!inks.length) return Promise.resolve();
            const l = Math.min(...inks.map(i => i.l)), r = Math.max(...inks.map(i => i.r)) + 12;
            const top = Math.min(...inks.map(i => i.t)), bottom = Math.max(...inks.map(i => i.b));
            const RUB = 300, ZIG = 7, IN = 30;
            const xAt = t => l - 10 + (r - l + 20) * Math.min(1, t / RUB);
            const route = [[0, l - 30, top + 20, 0], [IN, l - 10, top + 10]];
            for (let k = 1; k <= ZIG; k++) route.push([IN + RUB * k / ZIG, xAt(RUB * k / ZIG), k % 2 ? bottom - 8 : top + 8]);
            route.push([IN + RUB + 90, r + 50, bottom + 40, 0]);
            const anims = [eraser.animate(path(route, IN + RUB + 90), { duration: IN + RUB + 90, easing: 'linear' })];
            const falling = [];
            rubbed = boxes.map(b => {
                const t0 = IN + Math.max(0, (b.l - l) / (r - l)) * RUB, t1 = IN + Math.min(1, (b.r - l) / (r - l)) * RUB;
                return b.el.animate([{ clipPath: 'inset(-0.5em -0.3em -0.5em 0px)' }, { clipPath: `inset(-0.5em -0.3em -0.5em ${b.w + 4}px)` }],
                    { delay: t0, duration: Math.max(1, t1 - t0), easing: 'linear', fill: 'forwards' });
            });
            anims.push(...rubbed);
            const crumbs = [];
            for (let i = 0; i < 12; i++) {
                const t = IN + 10 + i * 24, x = xAt(t), y = i % 2 ? bottom - 6 : top + 6;
                const crumb = document.createElement('span');
                crumb.className = 'review-crumb';
                tools.append(crumb);
                crumbs.push(crumb);
                const dx = (i % 3 - 1) * 14 + 8, dy = 24 + (i * 7) % 22;
                falling.push(crumb.animate([
                    { transform: `${at(x, y)} scale(0)`, offset: 0 },
                    { transform: `${at(x, y)} scale(1)`, offset: 0.04 },
                    { transform: `${at(x + dx, y + dy)} rotate(${i * 47}deg) scale(1)`, offset: 0.7 },
                    { transform: `${at(x + dx * 1.2, y + dy + 6)} rotate(${i * 47 + 30}deg) scale(0)` }],
                    { delay: t, duration: 360, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)', fill: 'both' }));
            }
            running.push(...falling);
            // the crumbs fall on after the rubbing is done; the page is clean once the eraser has passed
            Promise.all(crumbs.map(c => c.getAnimations()[0]?.finished.catch(() => {}))).then(() => crumbs.forEach(c => c.remove()));
            return track(anims);
        }
        // once rubbed out: the page shows clean again (the clips come off)
        function sink() {
            rubbed.forEach(a => a.cancel());
            rubbed = [];
        }

        // ── the red pen circles the grade: a loop by hand; Dễ a flower circle (花丸), Nhớ three flicks after it ──
        function loop(cx, cy, rx, ry, kind) {
            const points = [], a0 = -2.3, sweep = Math.PI * 2 + (kind === 'easy' ? 0.15 : 0.5), n = kind === 'easy' ? 160 : 64, tilt = -0.12;
            for (let i = 0; i <= n; i++) {
                const a = a0 + sweep * i / n;
                // a hand never closes a circle exactly: it comes round a little wide and overshoots
                let k = 1 + 0.035 * Math.sin(3 * a + 0.7) + 0.05 * (i / n) + (kind === 'hard' ? 0.03 * Math.sin(7 * a) : 0);
                if (kind === 'easy') k = 0.86 + 0.16 * Math.abs(Math.sin(4 * (a - a0)));
                const x = rx * k * Math.cos(a), y = ry * k * Math.sin(a);
                points.push(`${(cx + x * Math.cos(tilt) - y * Math.sin(tilt)).toFixed(1)} ${(cy + x * Math.sin(tilt) + y * Math.cos(tilt)).toFixed(1)}`);
            }
            return 'M' + points.join(' L');
        }
        const stroke = d => {
            const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            el.setAttribute('d', d);
            marks.append(el);
            return el;
        };
        let marking = 0;   // the latest mark; a mark taken off (saving failed) is not put back when its loop closes
        function circle(value, { quiet = false } = {}) {
            if (!quiet) settle();
            const mine = ++marking;
            if (!quiet) FcFx?.prime();
            const cell = grades.querySelector(`[data-grade="${value}"]`);
            const page = marks.getBoundingClientRect(), c = cell.getBoundingClientRect();
            marks.setAttribute('viewBox', `0 0 ${page.width} ${page.height}`);
            const cx = c.left - page.left + c.width / 2, cy = c.top - page.top + c.height / 2;
            const big = value === 'easy';
            const ring = stroke(loop(cx, cy, c.width * (big ? 0.5 : 0.46), c.height * (big ? 0.52 : 0.47), value));
            const flicks = value === 'good' ? [-0.55, -0.25, 0.05].map(angle => {
                const r0 = Math.max(c.width, c.height) * 0.56, a = angle - 0.6;
                const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0 * 0.95, x1 = cx + Math.cos(a) * (r0 + 11), y1 = cy + Math.sin(a) * (r0 + 11) * 0.95;
                return stroke(`M${x0.toFixed(1)} ${y0.toFixed(1)} L${x1.toFixed(1)} ${y1.toFixed(1)}`);
            }) : [];
            const settled = () => {
                if (mine !== marking) return;
                grades.classList.add('is-chosen');
                cell.classList.add('is-chosen');
                if (!quiet) FcFx?.tone(SOUNDS[value]);
            };
            if (still() || quiet) { settled(); return Promise.resolve(); }
            const len = ring.getTotalLength();
            const DUR = big ? 420 : 260, EASE = 'cubic-bezier(0.35, 0, 0.3, 1)';
            ring.style.strokeDasharray = len;
            const drawing = ring.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: DUR, easing: EASE, fill: 'backwards' });
            // the red pen rides the stroke: sampled along the path with the same easing, so the nib stays on its end
            const steps = [];
            for (let i = 0; i <= 36; i++) {
                const q = ring.getPointAtLength(len * i / 36);
                steps.push({ transform: at(page.left + scrollX + q.x, page.top + scrollY + q.y), opacity: 1, offset: i / 36 });
            }
            const end = steps[36].transform;
            const anims = [drawing, redPen.animate(steps, { duration: DUR, easing: EASE }),
                redPen.animate([{ transform: end, opacity: 1 }, { transform: at(c.right + scrollX + 20, c.bottom + scrollY + 50), opacity: 0 }], { delay: DUR, duration: 140, easing: 'cubic-bezier(0.4, 0, 1, 1)' })];
            flicks.forEach((flick, i) => {
                flick.style.strokeDasharray = 12;
                anims.push(flick.animate([{ strokeDashoffset: 12 }, { strokeDashoffset: 0 }], { delay: DUR + 20 + i * 30, duration: 70, fill: 'backwards' }));
            });
            track(anims);
            return drawing.finished.catch(() => {}).then(settled);
        }
        // Saving failed: the mark comes off, the page stays.
        function lift() {
            marking++;
            settle();
            marks.replaceChildren();
            grades.classList.remove('is-chosen');
            grades.querySelectorAll('.is-chosen').forEach(el => el.classList.remove('is-chosen'));
        }

        // a card looked at again shows its grade circled, drawn at once
        function mark(value) {
            marks.replaceChildren();
            marks.getAnimations().forEach(a => a.cancel());
            grades.classList.remove('is-chosen');
            grades.querySelectorAll('.is-chosen').forEach(el => el.classList.remove('is-chosen'));
            circle(value, { quiet: true });
        }
        // a regrade that could not be saved: the old circle goes back
        function restore(value) {
            marking++;
            settle();
            mark(value);
        }
        // ── a regrade: the eraser rubs the old circle out (crumbs fall), then the red pen circles the new grade ──
        function rubOut(value) {
            const cell = doc(grades.querySelector(`[data-grade="${value}"]`).getBoundingClientRect()), page = doc(marks.getBoundingClientRect());
            const l = cell.l - cell.w * 0.12, r = cell.r + cell.w * 0.12, top = cell.t - 6, bottom = cell.b + 6;
            const RUB = 320, ZIG = 7, IN = 30, xAt = t => l + (r - l) * Math.min(1, t / RUB);
            const route = [[0, l - 30, top + 20, 0], [IN, l, top + 10]];
            for (let k = 1; k <= ZIG; k++) route.push([IN + RUB * k / ZIG, xAt(RUB * k / ZIG), k % 2 ? bottom - 10 : top + 10]);
            route.push([IN + RUB + 90, r + 50, bottom + 40, 0]);
            const anims = [eraser.animate(path(route, IN + RUB + 90), { duration: IN + RUB + 90, easing: 'linear' }),
                // the loop is cleared behind the eraser, the ring it held fades back to an empty one
                marks.animate([{ clipPath: `inset(-20% -20% -20% ${l - page.l}px)` }, { clipPath: `inset(-20% -20% -20% ${r - page.l}px)` }], { delay: IN, duration: RUB, easing: 'linear', fill: 'forwards' }),
                grades.querySelector(`[data-grade="${value}"] .review-ring`).animate([{ opacity: 1 }, { opacity: 0.35 }], { delay: IN + RUB * 0.35, duration: RUB * 0.5, fill: 'forwards' })];
            const crumbs = [];
            for (let i = 0; i < 10; i++) {
                const t = IN + 10 + i * 30, x = xAt(t), y = i % 2 ? bottom - 8 : top + 8, dx = (i % 3 - 1) * 14 + 8, dy = 24 + (i * 7) % 22;
                const crumb = document.createElement('span');
                crumb.className = 'review-crumb';
                tools.append(crumb);
                crumbs.push(crumb);
                running.push(crumb.animate([
                    { transform: `${at(x, y)} scale(0)`, offset: 0 }, { transform: `${at(x, y)} scale(1)`, offset: 0.04 },
                    { transform: `${at(x + dx, y + dy)} rotate(${i * 47}deg) scale(1)`, offset: 0.7 },
                    { transform: `${at(x + dx * 1.2, y + dy + 6)} rotate(${i * 47 + 30}deg) scale(0)` }],
                    { delay: t, duration: 360, easing: 'cubic-bezier(0.2, 0.6, 0.4, 1)', fill: 'both' }));
            }
            Promise.all(crumbs.map(c => c.getAnimations()[0]?.finished.catch(() => {}))).then(() => crumbs.forEach(c => c.remove()));
            return track(anims).then(() => anims.slice(1).forEach(a => a.cancel()));
        }
        async function remark(was, value) {
            settle();
            FcFx?.prime();
            const mine = ++marking;
            if (!still()) await rubOut(was);
            if (mine !== marking) return;
            marks.replaceChildren();
            grades.classList.remove('is-chosen');
            grades.querySelectorAll('.is-chosen').forEach(el => el.classList.remove('is-chosen'));
            await circle(value);
        }

        // A tab pops up for the graded card; a Quên also gets its slip in the back of the book.
        function ink(id, value) {
            if (still()) return;
            const tab = cells.hidden ? null : cells.querySelector(`[data-id="${CSS.escape(String(id))}"]`);
            if (tab) track([tab.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.4)', offset: 0.6 }, { transform: 'none' }], { duration: 300, easing: OUT })]);
            if (value === 'again' && slips.lastElementChild) {
                track([slips.lastElementChild.animate([{ transform: 'scale(0)' }, { transform: 'scale(1.25)', offset: 0.6 }, { transform: 'none' }], { delay: 380, duration: 260, easing: OUT, fill: 'backwards' })]);
            }
        }

        // ── the page turns: cut into strips, each hinged on the one before, so the paper curls as it goes over ──
        // Desktop: the right page turns on the spine and its back is the next word's page. A phone's notebook: the sheet
        // goes up over the rings and behind them, the next sheet underneath. Copies of the pages are taken before the
        // next card is written in, played over it, and removed when the turn is done.
        const layer = () => card.getBoundingClientRect();
        function place(el, r) {
            const base = layer();
            Object.assign(el.style, { left: `${r.left - base.left}px`, top: `${r.top - base.top}px`, width: `${r.width}px`, height: `${r.height}px` });
            card.append(el);
            return el;
        }
        // a copy of a page as it shows now (outside the book, so the book's state is written onto it)
        function copyOf(el) {
            const copy = el.cloneNode(true);
            for (const node of [copy, ...copy.querySelectorAll('*')]) { node.removeAttribute('id'); node.removeAttribute('tabindex'); }
            if (!deck.classList.contains('is-shown')) {
                copy.querySelectorAll('.review-answer').forEach(node => { node.style.visibility = 'hidden'; });
                copy.querySelectorAll('.review-wait').forEach(node => { node.style.display = 'grid'; });
            }
            if (!deck.classList.contains('is-revealed')) copy.querySelectorAll('.review-grades').forEach(node => { node.style.opacity = '0.4'; });
            copy.setAttribute('aria-hidden', 'true');
            copy.inert = true;
            return copy;
        }
        const sheetOf = className => { const el = document.createElement('div'); el.className = className; return el; };
        const clamp01 = v => Math.min(1, Math.max(0, v));
        const bezier = (x1, y1, x2, y2) => t => {   // cubic-bezier as a function of x, by bisection
            let lo = 0, hi = 1, u = t;
            for (let k = 0; k < 18; k++) { u = (lo + hi) / 2; if (3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u * u * x2 + u ** 3 < t) lo = u; else hi = u; }
            return 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u * u * y2 + u ** 3;
        };
        // a book page lifts gently, speeds through the middle and lands slowly; a notebook sheet spends its time lifting
        const LIFT = bezier(0.55, 0.02, 0.22, 1), RISE = bezier(0.35, 0, 0.65, 1);
        // the strips' angles (0 flat, `to` turned over) for a turn u of the way: the free edge lags most when the page
        // stands up, and is flat again as it lies down; `settle` lifts it a hair on landing
        function bend(u, n, to, curl, settle = 0) {
            const lag = curl * Math.sin(Math.PI * u) ** 1.15;
            return Array.from({ length: n }, (_, i) => { const k = (i / (n - 1)) ** 1.6; return Math.min(to, Math.max(0, to * u - (lag + settle) * k)); });
        }
        // over time t (0–1): the page lands at 86% of the time and the free edge settles with one small lift
        const turnAt = (ease, to, curl) => (t, n) => {
            const s = clamp01((t - 0.86) / 0.14);
            return bend(ease(clamp01(t / 0.86)), n, to, curl, t > 0.86 ? 5 * Math.sin(Math.PI * s) * (1 - s) : 0);
        };
        // rect: where the page lies (client box); front, back: whole-page elements, each sliced across the strips
        function rig(rect, front, back, { axis = 'y', n = 8, clipTop = false } = {}) {
            const W = rect.width, H = rect.height, along = axis === 'y' ? W : H, w = along / n;
            const host = document.createElement('div');
            host.className = `review-turn-host review-turn-axis-${axis}`;
            Object.assign(host.style, { perspective: `${Math.round(along * 4.2)}px`, perspectiveOrigin: axis === 'y' ? '0 50%' : '50% 0' });
            host.style.setProperty('--review-turn-flip', axis === 'y' ? 'rotateY(180deg)' : 'rotateX(180deg)');
            // over a notebook's top the sheet goes behind the binding: nothing of it shows above the hinge
            if (clipTop) host.style.clipPath = 'inset(0 -40% -60% -40%)';
            const size = { width: `${W}px`, height: `${H}px` };
            const strips = [], shades = [], backShades = [], lights = [];
            let holder = host;
            for (let i = 0; i < n; i++) {
                const strip = sheetOf('review-turn-strip');
                // 1px of overlap hides the seams while neighbours stand at different angles
                Object.assign(strip.style, axis === 'y'
                    ? { left: i ? `${w}px` : '0', width: `${w + 1}px`, height: `${H}px`, transformOrigin: '0 50%' }
                    : { top: i ? `${w}px` : '0', width: `${W}px`, height: `${w + 1}px`, transformOrigin: '50% 0' });
                const face = sheetOf('review-turn-face'), backFace = sheetOf('review-turn-face review-turn-face-back');
                const f = front.cloneNode(true), b = back.cloneNode(true);
                // turned over, strip i lies at the mirror place: its back shows that slice of the page it lands on
                Object.assign(f.style, size, axis === 'y' ? { left: `${-i * w}px`, top: '0' } : { left: '0', top: `${-i * w}px` });
                Object.assign(b.style, size, axis === 'y' ? { left: `${-(W - (i + 1) * w)}px`, top: '0' } : { left: '0', top: `${-(H - (i + 1) * w)}px` });
                const shade = sheetOf('review-turn-shade'), light = sheetOf('review-turn-light'), backShade = sheetOf('review-turn-shade');
                face.append(f, shade, light);
                backFace.append(b, backShade);
                strip.append(face, backFace);
                holder.append(strip);
                holder = strip;
                strips.push(strip); shades.push(shade); backShades.push(backShade); lights.push(light);
            }
            // the soft shadow the lifted page throws on the page below, just past its free edge (on the far page too)
            const reach = Math.round(along * 0.32);
            const cast = sheetOf('review-turn-cast'), castBack = axis === 'y' ? sheetOf('review-turn-cast') : null;
            const castRect = axis === 'y' ? { left: rect.left, top: rect.top, width: reach, height: H } : { left: rect.left, top: rect.top, width: W, height: reach };
            place(cast, castRect);
            Object.assign(cast.style, axis === 'y'
                ? { transformOrigin: '0 50%', background: 'linear-gradient(90deg, var(--review-turn-cast), transparent)' }
                : { transformOrigin: '50% 0', background: 'linear-gradient(180deg, var(--review-turn-cast), transparent)' });
            if (castBack) {
                place(castBack, { left: rect.left - reach, top: rect.top, width: reach, height: H });
                Object.assign(castBack.style, { transformOrigin: '100% 50%', background: 'linear-gradient(270deg, var(--review-turn-cast), transparent)' });
            }
            place(host, rect);
            const rot = axis === 'y' ? a => `rotateY(${(-a).toFixed(2)}deg)` : a => `rotateX(${a.toFixed(2)}deg)`;
            const shift = axis === 'y' ? 'translateX' : 'translateY', stretch = axis === 'y' ? 'scaleX' : 'scaleY';
            // what every piece looks like with the strips at angles A
            function look(A) {
                let edge = 0;
                const out = { strips: [], shades: [], backShades: [], lights: [] };
                A.forEach((a, i) => {
                    const rel = a - (i ? A[i - 1] : 0), r = a * Math.PI / 180;
                    out.strips.push({ transform: rot(rel) });
                    // a strip turned from the light goes darker; we see its front up to 90°, its back after
                    out.shades.push({ opacity: (0.34 * (1 - Math.max(0, Math.cos(r))) + 0.04 * (i / n)).toFixed(3) });
                    out.backShades.push({ opacity: (0.3 * (1 - Math.max(0, -Math.cos(r)))).toFixed(3) });
                    // the light gathers on a fold: where this strip bends away from the one before
                    out.lights.push({ opacity: Math.min(0.45, Math.abs(rel) / 10 * 0.4 * Math.max(0, Math.cos(r) + 0.2)).toFixed(3) });
                    edge += w * Math.cos(r);
                });
                const lift = Math.sin(A[0] * Math.PI / 180) * 0.6 + Math.sin(A[n - 1] * Math.PI / 180) * 0.4;
                const near = edge >= 0;   // the free edge is still over the page it left
                out.cast = { transform: `${shift}(${Math.max(0, edge).toFixed(1)}px) ${stretch}(${(0.35 + lift).toFixed(3)})`, opacity: near ? (lift * 0.9).toFixed(3) : '0' };
                out.castBack = { transform: `translateX(${Math.min(0, edge).toFixed(1)}px) scaleX(${(0.35 + lift).toFixed(3)})`, opacity: near ? '0' : (lift * 0.9).toFixed(3) };
                return out;
            }
            const pieces = () => [['strips', strips], ['shades', shades], ['backShades', backShades], ['lights', lights]];
            return {
                host, n,
                // follow a finger: set the strips straight away
                set(A) {
                    const l = look(A);
                    for (const [key, els] of pieces()) els.forEach((el, i) => Object.assign(el.style, l[key][i]));
                    Object.assign(cast.style, l.cast);
                    if (castBack) Object.assign(castBack.style, l.castBack);
                },
                // run a turn: angles(t) sampled into keyframes; the strips run linear between samples, the easing is in angles
                play(angles, duration) {
                    const K = 36, frames = { strips: strips.map(() => []), shades: strips.map(() => []), backShades: strips.map(() => []), lights: strips.map(() => []), cast: [], castBack: [] };
                    for (let k = 0; k <= K; k++) {
                        const t = k / K, l = look(angles(t, n));
                        for (const [key] of pieces()) l[key].forEach((style, i) => frames[key][i].push({ ...style, offset: t }));
                        frames.cast.push({ ...l.cast, offset: t });
                        frames.castBack.push({ ...l.castBack, offset: t });
                    }
                    const opt = { duration, easing: 'linear', fill: 'both' };
                    return [...pieces().flatMap(([key, els]) => els.map((el, i) => el.animate(frames[key][i], opt))),
                        cast.animate(frames.cast, opt), ...(castBack ? [castBack.animate(frames.castBack, opt)] : [])];
                },
                remove() { host.remove(); cast.remove(); castBack?.remove(); },
            };
        }

        // The 3D turn (review-turn3d.js): pictures of the pages as they are now are painted before the next card is
        // written in; once it is, the new pages are painted too and the sheet turns between them. Back turns the other way.
        function turn3d(value, direction, T3) {
            const spread = deck.querySelector('.review-spread'), pad = !desk.matches;
            const slip = picture => {   // a Quên page is turned with its son slip clipped on
                if (value !== 'again') return picture;
                const g = picture.getContext('2d'), k = picture.width / (pad ? spread : backLeaf).getBoundingClientRect().width;
                g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ds-shu').trim() || '#c8361f';
                g.fillRect(picture.width - 40 * k, 0, 14 * k, 26 * k);
                return picture;
            };
            const old = pad
                ? { page: slip(T3.paint(spread)), rect: spread.getBoundingClientRect() }
                : { left: T3.paint(frontLeaf), right: slip(T3.paint(backLeaf)), leftRect: frontLeaf.getBoundingClientRect(), rightRect: backLeaf.getBoundingClientRect() };
            return {
                drop() {},
                play() {
                    settle();
                    // the pages are where they are now (the note under the book may have moved things): same size, new place
                    old.rect = spread.getBoundingClientRect();
                    old.leftRect = frontLeaf.getBoundingClientRect();
                    old.rightRect = backLeaf.getBoundingClientRect();
                    const paper = getComputedStyle(pad ? spread : backLeaf).backgroundColor;
                    let options;
                    if (pad) {
                        options = direction > 0
                            ? { area: old.rect, sheet: { rect: old.rect, front: old.page, back: null }, held: null }
                            : { area: old.rect, sheet: { rect: old.rect, front: T3.paint(spread), back: null }, held: { rect: old.rect, canvas: old.page } };
                    } else {
                        const area = spread.getBoundingClientRect();
                        options = direction > 0
                            ? { area, sheet: { rect: old.rightRect, front: old.right, back: T3.paint(frontLeaf) }, held: { rect: old.leftRect, canvas: old.left } }
                            : { area, sheet: { rect: old.rightRect, front: T3.paint(backLeaf), back: old.left }, held: { rect: old.rightRect, canvas: old.right } };
                    }
                    track([T3.turn({ ...options, pad, parent: card, direction, duration: pad ? 600 : 650, paper })]);
                },
            };
        }
        function prepareTurn(value, direction = 1) {
            if (still()) return { play() {}, drop() {} };
            const T3 = window.ReviewTurn3D;
            if (T3?.ok) {
                try { return turn3d(value, direction, T3); } catch (error) { console.warn('3D page turn unavailable', error); }
            }
            if (direction < 0) return { play() {}, drop() {} };   // the CSS turn only goes forward: back changes at once
            const spread = deck.querySelector('.review-spread');
            if (!desk.matches) {
                // the notebook: the sheet as it is now, up over the rings (a Quên sheet with its son slip clipped on)
                const rect = spread.getBoundingClientRect(), page = copyOf(spread);
                return {
                    drop() {},
                    play() {
                        settle();
                        if (value === 'again') page.append(sheetOf('review-turning-slip'));
                        const turn = rig(rect, page, sheetOf('review-paper-back'), { axis: 'x', clipTop: true });
                        track(turn.play(turnAt(RISE, 150, 52), 640)).then(() => turn.remove());
                    },
                };
            }
            const pageRect = backLeaf.getBoundingClientRect(), wordRect = frontLeaf.getBoundingClientRect();
            const oldAnswer = copyOf(backLeaf), oldWord = copyOf(frontLeaf);
            return {
                drop() {},
                play() {
                    settle();
                    if (value === 'again') {
                        // clipped with a son slip; the free edge curls up and the page is tucked away into the back of the book
                        oldAnswer.append(sheetOf('review-turning-slip'));
                        const turn = rig(pageRect, oldAnswer, document.createElement('div'));
                        const anims = turn.play(turnAt(LIFT, 38, 30), 760);
                        anims.push(turn.host.animate([
                            { transform: 'none', offset: 0 }, { transform: 'none', offset: 0.25 },
                            { transform: 'translateX(5%) rotate(1.2deg) scale(0.97)', offset: 0.6 },
                            { transform: 'translateX(9%) scaleX(0.03)', transformOrigin: '100% 50%' }],
                            { duration: 760, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'both' }));
                        turn.host.querySelectorAll('.review-turning-slip').forEach(slip => anims.push(slip.animate(
                            [{ transform: 'translateY(-1.6rem)' }, { transform: 'none', offset: 0.2 }, { transform: 'none' }], { duration: 760, fill: 'both' })));
                        track(anims).then(() => turn.remove());
                        return;
                    }
                    // its other side is the next word's page; the old word stays put until it is covered
                    const held = sheetOf('review-held');
                    held.append(oldWord);
                    place(held, wordRect);
                    const turn = rig(pageRect, oldAnswer, copyOf(frontLeaf));
                    track(turn.play(turnAt(LIFT, 180, 44), 740)).then(() => { turn.remove(); held.remove(); });
                },
            };
        }

        // ── a phone: an upward swipe lifts the sheet from its foot and it bends after the finger ──
        let peeled = null;
        function peel() {
            settle();
            if (still() || peeled) return;
            const spread = deck.querySelector('.review-spread'), rect = spread.getBoundingClientRect();
            const under = place(sheetOf('review-under review-paper-back'), rect);   // lifting a sheet shows the blank one under it
            peeled = { turn: rig(rect, copyOf(spread), sheetOf('review-paper-back'), { axis: 'x', clipTop: true }), under, u: 0 };
            peeled.turn.set(bend(0, peeled.turn.n, 150, 52));
        }
        function peelTo(u) {
            if (!peeled) return;
            peeled.u = u;
            peeled.turn.set(bend(u, peeled.turn.n, 150, 52));
        }
        // let go: the sheet springs back down, a little lift on the way, and then is gone
        function unpeel() {
            if (!peeled) return Promise.resolve();
            const { turn, under, u: from } = peeled;
            peeled = null;
            const spring = t => { const s = 1 - (1 - t) ** 3; return Math.max(0, from * (1 - s) + from * 0.08 * Math.sin(Math.PI * t) * (1 - t)); };
            return track(turn.play((t, n) => bend(spring(t), n, 150, 52), 320)).then(() => { turn.remove(); under.remove(); });
        }

        // ── the last page: the book shuts (the cover comes over the pages), then 完 is stamped on the cover ──
        function close() {
            settle();
            if (still()) return Promise.resolve();
            const cover = sheetOf('review-cover-sheet');
            const title = document.createElement('p');
            title.className = 'review-cover-title';
            title.textContent = 'Ôn tập hôm nay';
            cover.append(title);
            let turn, anims;
            if (desk.matches) {
                // the right page swings over onto the left; its back is the cover
                turn = rig(backLeaf.getBoundingClientRect(), copyOf(backLeaf), cover);
                deck.classList.add('is-closing');
                anims = turn.play(turnAt(LIFT, 180, 26), 760);
            } else {
                // the notebook's cover comes down from behind the rings and lies over the sheet
                cover.style.borderRadius = '0.2rem 0.2rem 0.6rem 0.6rem';
                const rise = turnAt(RISE, 150, 40);
                turn = rig(deck.querySelector('.review-spread').getBoundingClientRect(), cover, sheetOf('review-paper-back'), { axis: 'x', clipTop: true });
                anims = turn.play((t, n) => rise(1 - t, n), 720);
            }
            return track(anims).then(() => new Promise(resolve => setTimeout(resolve, 140))).then(() => {
                turn.remove();
                if (!still()) track([done.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: OUT })]);
            });
        }

        // Ten in a row without Quên: a burst and ドン! by the page number.
        function milestone(el) {
            if (!drawn()) return;
            paint();
            const b = fx.at(el);
            if (!b.w) return;
            const x = b.x - b.w / 2 - 28;
            fx.burst(x, b.y, { r: 22, spikes: 11, life: 0.34 });
            fx.shards(x, b.y, { n: 5, speed: 170, size: 4.5, life: 0.55, dir: Math.PI, arc: 1.6 });
            fx.sfx('don', Math.max(scrollX + 70, x - 60), b.y + 8, { size: Math.min(96, innerWidth * 0.24), rot: -0.12, life: 0.5 });
            FcFx.tone(SOUNDS.easy);
        }

        // Done: 完 is stamped on the cover, then a burst, chips and ドン!.
        function finished(seal) {
            if (still()) return;
            FcFx?.prime();
            seal.animate([{ transform: 'scale(2.2) rotate(-14deg)', opacity: 0 }, { transform: 'scale(0.9)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }],
                { duration: 300, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'backwards' });
            const hit = () => {
                FcFx?.tone({ from: 210, to: 66, length: 0.15, gain: 0.95, click: 0.45 });
                if (!drawn()) return;
                paint();
                const c = fx.at(seal);
                if (!c.w) return;
                fx.burst(c.x, c.y, { r: c.w * 0.62, spikes: 13, life: 0.42 });
                fx.shards(c.x, c.y, { n: 8, speed: 220, size: 5.5, life: 0.75, dir: -Math.PI / 2, arc: Math.PI * 1.4 });
                fx.sfx('don', Math.max(scrollX + 80, c.x - c.w * 1.4), c.y + c.w * 0.75, { size: Math.min(120, innerWidth * 0.28), rot: -0.12, life: 0.62 });
            };
            if (FcFx) FcFx.wait(180, hit); else setTimeout(hit, 180);
        }

        // The figures after 完: the donut draws arc by arc as the % counts up, the tiles pop in counting, the grade
        // bars grow with their rings pressed, the schedule's stops come in left to right; a glint round a good day.
        // All of it is over by 1.5 s; the final state is already on the page, so reduced motion just shows it.
        function tally(view, pct) {
            if (still()) return;
            const countUp = (node, delay, duration) => {
                const to = Number(node.textContent) || 0, start = performance.now() + delay;
                node.textContent = '0';
                const step = time => {
                    const u = Math.min(1, Math.max(0, (time - start) / duration));
                    node.textContent = Math.round(to * (1 - (1 - u) ** 3));
                    if (u < 1) requestAnimationFrame(step);
                };
                requestAnimationFrame(step);
            };
            const list = [];
            const arcs = [...view.querySelectorAll('#review-arcs circle')];
            const total = arcs.reduce((sum, arc) => sum + Number(arc.dataset.length), 0) || 1;
            let delay = 320;
            for (const arc of arcs) {
                const duration = Math.max(90, 620 * Number(arc.dataset.length) / total);
                list.push(arc.animate([{ strokeDasharray: `0 ${RING}` }, { strokeDasharray: arc.getAttribute('stroke-dasharray') }],
                    { duration, delay, easing: 'linear', fill: 'backwards' }));
                delay += duration;
            }
            countUp(view.querySelector('#review-pct'), 320, 620);
            view.querySelectorAll('.rd-fig').forEach((fig, i) => {
                list.push(fig.animate([{ transform: 'scale(0.82)', opacity: 0 }, { transform: 'scale(1.04)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }],
                    { duration: 320, delay: 380 + i * 90, easing: OUT, fill: 'backwards' }));
                countUp(fig.querySelector('dd span'), 380 + i * 90, 520);
            });
            view.querySelectorAll('.rd-grade').forEach((grade, i) => {
                const at = 560 + i * 80;
                list.push(grade.querySelector('.rd-bar i').animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 420, delay: at, easing: OUT, fill: 'backwards' }));
                list.push(grade.querySelector('.rd-ring').animate([{ transform: 'scale(1.5) rotate(-12deg)', opacity: 0 }, { transform: 'scale(0.92)', opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 }],
                    { duration: 260, delay: at, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'backwards' }));
            });
            view.querySelectorAll('.rd-stop').forEach((stop, i) => {
                list.push(stop.animate([{ transform: 'translateY(0.4rem)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: 900 + i * 90, easing: OUT, fill: 'backwards' }));
            });
            track(list);
            if (pct < 80 || !drawn()) return;
            const glint = () => {
                paint();
                const c = fx.at(view.querySelector('.rd-donut'));
                if (!c.w) return;
                [[-0.62, -0.5], [0.66, -0.3], [0.5, 0.62], [-0.55, 0.56]].forEach(([x, y], i) =>
                    FcFx.wait(i * 110, () => fx.kira(c.x + x * c.w, c.y + y * c.w, { r: 8 + (i % 2) * 4, life: 0.55 })));
            };
            FcFx.wait(delay + 40, glint);
        }

        return { settle, write, erase, sink, circle, mark, remark, restore, lift, ink, prepareTurn, peel, peelTo, unpeel, close, milestone, finished, tally };
    })();

    grades.addEventListener('click', event => {
        if (swiped) { swiped = false; return; }   // the click that ends a swipe is not a grade
        const button = event.target.closest('[data-grade]');
        if (button) grade(button.dataset.grade);
    });
    speak.addEventListener('click', () => window.speakText?.(speech, 'ja'));
    // the done screen: "Chi tiết" unfolds the details on a phone; a grade's row opens its words; a word says itself
    done.addEventListener('click', event => {
        const word = event.target.closest('.rd-word');
        if (word) { window.speakText?.(word.dataset.say, 'ja'); return; }
        const row = event.target.closest('.rd-row[aria-controls]');
        if (row) { row.setAttribute('aria-expanded', String(row.getAttribute('aria-expanded') !== 'true')); return; }
        const more = event.target.closest('.rd-more');
        if (!more) return;
        const open = more.getAttribute('aria-expanded') !== 'true';
        more.setAttribute('aria-expanded', String(open));
        byId('detail').classList.toggle('is-open', open);
        if (open) byId('detail').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
    backButton.addEventListener('click', goBack);
    forwardButton.addEventListener('click', goForward);
    let swiped = false;   // a swipe just ended: the click that follows it is not a tap
    // The page: the first time it writes the answer, then Space or a tap rubs it out and writes it again.
    function turnCard() {
        if (saving || card.hidden || !queue[0]) return;
        motion.settle();
        if (!revealed) reveal();
        else show(!shown);
    }
    // a tap anywhere on the book's pages, but not on a control or in the grading box
    deck.addEventListener('click', event => {
        if (swiped) { swiped = false; return; }
        if (event.target.closest('button, a, .review-grades')) return;
        // the open book: the left page turns back; the right page writes or rubs out the answer as before
        if (desk.matches && event.target.closest('.review-leaf-front')) goBack();
        else turnCard();
    });
    // On a phone the sheet is lifted by an upward swipe that starts on its lower half (or its foot): the sheet bends
    // after the finger; let go past a quarter of the way and the answer is written (or rubbed out), short of it nothing
    // happens; either way the sheet springs back. The word half, and a long answer that scrolls, keep their scrolling.
    let drag = null;
    deck.addEventListener('pointerdown', event => {
        swiped = false;
        if (desk.matches || event.pointerType === 'mouse' || saving || card.hidden || !queue[0]) return;
        const page = deck.querySelector('.review-spread').getBoundingClientRect();
        if (event.clientY < page.top + page.height / 2 && event.clientY < page.bottom - 48) return;
        if (sheet.classList.contains('is-scrollable') && sheet.contains(event.target)) return;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, height: page.height, live: false, u: 0, frame: 0 };
    });
    deck.addEventListener('pointermove', event => {
        if (!drag || event.pointerId !== drag.id) return;
        const up = drag.y - event.clientY, side = Math.abs(event.clientX - drag.x);
        if (!drag.live) {
            if (side > 16 && side > up) { drag = null; return; }   // sideways: not a lift
            if (up < 10) return;
            drag.live = true;
            deck.setPointerCapture(event.pointerId);
            motion.peel();
        }
        drag.u = Math.min(1, Math.max(0, up / (drag.height * 0.9)));
        cancelAnimationFrame(drag.frame);
        const u = drag.u;
        drag.frame = requestAnimationFrame(() => motion.peelTo(u * 0.62));
    });
    function letGo(event, cancelled) {
        if (!drag || event.pointerId !== drag.id) return;
        const { live, u, frame } = drag;
        drag = null;
        cancelAnimationFrame(frame);
        if (!live) return;
        swiped = true;
        const commit = !cancelled && u > 0.25;
        motion.unpeel().then(() => { if (commit) turnCard(); });
    }
    deck.addEventListener('pointerup', event => letGo(event, false));
    deck.addEventListener('pointercancel', event => letGo(event, true));
    // Space writes or rubs out the answer, whatever has focus: it never presses the focused grade (Enter does, and 1–4
    // grade). Enter on the page, or anywhere before the answer is out, writes it. Keys typed into a field are left alone.
    document.addEventListener('keydown', event => {
        if (card.hidden || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, textarea, select')) return;
        if (event.key === ' ' && !event.target.closest('a, summary')) {
            event.preventDefault();
            if (!event.repeat) turnCard();
        } else if ((!revealed || event.target === sheet) && event.key === 'Enter' && !event.target.closest('button, a, summary')) {
            event.preventDefault();
            turnCard();
        } else if (event.key === 'ArrowLeft' && !event.target.closest('input, textarea, select')) {
            event.preventDefault();
            goBack();
        } else if (event.key === 'ArrowRight' && look !== -1) {
            event.preventDefault();
            goForward();
        } else if (revealed && ['1', '2', '3', '4'].includes(event.key)) {
            event.preventDefault();
            grade(GRADES[Number(event.key) - 1]);
        }
    });

    (async () => {
        await window.authSession?.ready;
        if (!window.authSession?.isSignedIn()) {
            status.textContent = '';
            const link = document.createElement('a');
            link.href = 'review.html?action=login';
            link.textContent = 'Đăng nhập';
            status.append(link, ' để ôn các thẻ đã học theo lịch.');
            return;
        }
        load();
    })();
})();
