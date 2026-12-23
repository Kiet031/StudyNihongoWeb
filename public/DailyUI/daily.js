// Bài tập mỗi ngày: 10 câu trắc nghiệm, chấm ở máy chủ (/api/daily-exercise). Câu sai quay lại cuối hàng đến khi đúng.
// Trình bày như một ván karuta: mèo đọc đề, đập đúng lá nào thì lá hoa của câu đó được treo lên dây. Tranh ở daily-art.js, hiệu ứng ở daily-fx.js.
(() => {
    const byId = id => document.getElementById(id);
    const Art = window.DailyArt;
    const Fx = window.DailyFx;
    const room = byId('daily-room');
    const status = byId('daily-status');
    const choices = byId('daily-choices');
    const result = byId('daily-result');
    const rope = byId('daily-cells');
    const pile = byId('daily-pile');
    const TASKS = { meaning: 'Từ này nghĩa là gì?', word: 'Từ tiếng Nhật nào có nghĩa này?', reading: 'Từ này đọc thế nào?' };
    const SECTIONS = ['daily-wait', 'daily-guest', 'daily-start', 'daily-quiz', 'daily-mile', 'daily-done'];
    // Bốn chất của lá đáp án: bông ở góc và màu cánh bung ra khi trúng.
    const bloom = (body, line = 1.5) => `<svg viewBox="-22 -22 44 44" fill="none" stroke="var(--hk)" stroke-width="${line}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
    const SUITS = [
        { art: Art.sakura(20, 'hp'), wreath: [Art.sakura(20, 'hp'), Art.ume(18, 'hw'), Art.sakura(20, 'hp2'), Art.ume(18, 'hr')], petals: ['hp', 'hp2', 'hw'] },
        { art: Art.kiku(20), wreath: [Art.kiku(20), Art.ume(18, 'hw'), Art.kiku(20, 'ho', 'hy'), Art.ume(18, 'hy')], petals: ['hy', 'hw', 'ho'] },
        { art: Art.kikyo(21), wreath: [Art.kikyo(21), Art.ume(18, 'hw'), Art.kikyo(21, 'hb2', 'hb'), Art.ume(18, 'hs')], petals: ['hb', 'hb2', 'hs'] },
        { art: Art.momiji(19), wreath: [Art.momiji(20), Art.momiji(20, 'hy'), Art.momiji(20, 'hr'), Art.momiji(20, 'hy')], petals: ['ho', 'hy', 'hr'] }
    ];
    const PRAISE = [
        ['せいかい！', 'Chính xác!'], ['やったね！', 'Được rồi!'], ['すごい！', 'Giỏi quá!'],
        ['そのちょうし！', 'Cứ thế nhé!'], ['おみごと！', 'Xuất sắc!'], ['さいこう！', 'Đỉnh quá!']
    ];
    const COMFORT = [['おしい！', 'Suýt đúng!'], ['ドンマイ！', 'Không sao đâu!'], ['もういちど！', 'Lát thử lại nhé!']];
    const MILES = {
        7: ['Bảy ngày liền', 'Tròn một tuần, đủ bảy loài hoa. Lá bảy loài hoa (七草) là của bạn.'],
        30: ['Ba mươi ngày liền', 'Tròn một tháng, trăng cũng vừa tròn. Lá trăng tròn (満月) là của bạn.'],
        100: ['Một trăm ngày liền', 'Bông cúc này có đúng một trăm cánh. Lá trăm hoa (百花) là của bạn.']
    };
    let day = 0;
    let questions = [];
    let queue = [];       // chỉ số các câu còn phải làm, theo thứ tự
    let run = 0;          // số câu đúng liền nhau
    let misses = 0;
    let stamped = false;  // chuỗi ngày đã được đóng dấu ở màn mốc chưa
    let busy = false;
    let request = 0;

    // ───── Căn phòng ─────
    byId('daily-scene').innerHTML = Art.room();
    room.querySelectorAll('.daily-flaps').forEach((flaps, i) => { flaps.innerHTML = '<i></i>'.repeat(i === 1 ? 4 : 12); });
    byId('daily-reader').innerHTML = `<div class="daily-lamps">${Art.lamp().repeat(5)}</div>${Art.cat()}<div class="daily-say"></div>${Art.paws()}`;
    byId('daily-streak').insertAdjacentHTML('beforeend', Art.daruma());
    byId('daily-fan').innerHTML = Art.CARDS.map((_, i) => `<li style="--i:${i}">${Art.face(i)}</li>`).join('');
    const lamps = [...room.querySelectorAll('.daily-lamp')];
    const friends = [...room.querySelectorAll('.daily-friend')];
    const cat = room.querySelector('.daily-cat');
    const buds = [...room.querySelectorAll('.daily-branch .bud')].map(bud => bud.parentNode);
    const bubble = room.querySelector('.daily-say');
    const scene = byId('daily-scene');
    Fx.watch();

    function speak(line, loud) {
        bubble.innerHTML = line ? `<b lang="ja">${line[0]}</b><span>${line[1]}</span>` : '';
        bubble.classList.toggle('is-loud', Boolean(loud));
        if (line) Fx.pop(bubble, 60, 0.2);
    }
    function open(id, mood = 'calm') {
        for (const section of SECTIONS) byId(section).hidden = section !== id;
        byId('daily-more').hidden = id !== 'daily-done';
        byId('daily-fan').hidden = !['daily-start', 'daily-guest'].includes(id);
        room.dataset.view = id.slice(6);
        room.dataset.mood = mood;
        room.classList.remove('is-finished');
    }
    function say(message, kind = '') {
        status.textContent = message;
        status.dataset.kind = kind;
    }
    function showStreak(streak) {
        byId('daily-streak').hidden = false;
        byId('daily-streak').classList.toggle('is-done', streak.doneToday);
        window.NihongoStreak.render(byId('daily-streak-body'), streak);
    }
    async function call(path, body) {
        let response;
        try {
            response = await window.fetchWithAuth(`/api/daily-exercise${path}`, body && {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
            });
        } catch {
            throw new Error('Mất kết nối mạng. Kiểm tra mạng rồi thử lại.');
        }
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) throw new Error(data?.error || 'Máy chủ chưa phản hồi. Hãy thử lại.');
        return data;
    }
    function shuffled(items) {
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [items[i], items[j]] = [items[j], items[i]];
        }
        return items;
    }

    // ───── Tiến độ: dây treo mười lá, đèn lồng, cành hoa, xấp bài ─────
    function buildRope(count) {
        rope.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0Q50 200 100 0"/></svg>${`<li class="daily-hang"><div class="daily-slot">${Art.BACK}</div></li>`.repeat(count)}`;
        rope.querySelectorAll('li').forEach((item, i) => { const t = (i + 0.5) / count; item.style.setProperty('--sag', (4 * t * (1 - t)).toFixed(3)); });
    }
    // Mười nấc cho cành anh đào và hoa rụng, dù bài có mấy câu.
    const grown10 = () => Math.round(questions.filter(question => question.solved).length / (questions.length || 1) * 10);
    function showProgress() {
        rope.querySelectorAll('li').forEach((item, i) => {
            const question = questions[i], state = question.solved ? 'is-solved' : i === queue[0] && room.dataset.view === 'quiz' ? 'is-now' : question.tries ? 'is-missed' : '';
            if (item.dataset.state === state) return;
            item.dataset.state = state;
            item.className = `daily-hang ${state}`;
            item.firstElementChild.innerHTML = question.solved ? Art.face(i) : Art.BACK + (question.tries ? '<i class="fa-solid fa-rotate-right"></i>' : '');
        });
        const solved = questions.filter(question => question.solved).length;
        buds.forEach((bud, i) => bud.classList.toggle('is-open', i < grown10()));
        room.querySelectorAll('.daily-petal').forEach(petal => petal.classList.toggle('is-fallen', petal.dataset.group < grown10()));
        lamps.forEach((lamp, i) => lamp.classList.toggle('is-lit', i < run));
        byId('daily-count').textContent = questions.length ? `Đúng ${solved} / ${questions.length} câu` : '';
        pile.innerHTML = `<li>${Art.BACK}</li>`.repeat(Math.max(0, queue.length - (room.dataset.view === 'quiz' ? 1 : 0)));
    }

    // ───── Màn chào ─────
    function showStart(streak) {
        const left = queue.length, solved = questions.length - left;
        byId('daily-start-title').textContent = solved ? `Còn ${left} lá nữa thôi` : 'Mười lá bài cho hôm nay';
        byId('daily-start-text').textContent = solved
            ? `Bạn đã ăn ${solved} lá. Chơi tiếp cho đủ bộ để hôm nay được tính một ngày học.`
            : 'Câu hỏi lấy từ thẻ của bạn, chưa đủ thẻ thì thêm từ N5. Đập đúng lá là ăn lá đó, lá trượt lát nữa sẽ quay lại.';
        byId('daily-go').textContent = solved ? 'Chơi tiếp' : 'Chia bài';
        open('daily-start', 'happy');
        showStreak(streak);
        showProgress();
        byId('daily-fan').querySelectorAll('li').forEach((item, i) => { item.hidden = questions[i]?.solved ?? false; });
        speak(['いらっしゃい！', 'Mời bạn vào!']);
        greet();
    }
    // Xấp bài xòe quạt, mèo ló lên, hai bạn chào.
    function greet() {
        byId('daily-fan').querySelectorAll('li').forEach((item, i) => Fx.move(item, [{ transform: 'rotate(0deg) translateY(2rem)' }, {}], { duration: 620, delay: 120 + i * 18, easing: Fx.SPRING }));
        Fx.move(cat, [{ transform: 'translateY(70%)' }, { transform: 'none' }], { duration: 460, delay: 160, easing: Fx.SPRING });
        friends.forEach((friend, i) => Fx.hop(friend, 16, 380 + i * 110));
    }
    // Mười lá trong quạt bay lên dây, úp lưng chờ được ăn; câu đầu hiện ngay nên không phải đợi.
    function start() {
        const cards = [...byId('daily-fan').children].map(item => {
            const box = item.getBoundingClientRect(), width = item.offsetWidth, height = item.offsetHeight;   // lá đang xoay: lấy tâm và cỡ thật
            return [item.hidden, { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height }];
        });
        showQuestion();
        rope.querySelectorAll('li').forEach((item, i) => {
            const [skip, from] = cards[i % cards.length], slot = item.firstElementChild;
            if (skip || questions[i].solved) return;
            Fx.fly(from, slot.getBoundingClientRect(), Art.face(i), { duration: 520, delay: i * 40, spin: 360, tilt: (i - 4.5) * 6, lift: 40 });
            Fx.move(slot, [{ opacity: 0 }, { opacity: 0 }], { duration: 480 + i * 40 });
            Fx.move(slot, [{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 300, delay: 480 + i * 40 });
            Fx.swing(item, i % 2 ? 7 : -7, 500 + i * 40);
        });
    }

    // ───── Câu hỏi ─────
    const sizeOf = (text, japanese) => { const length = [...text].length; return japanese ? (length > 8 ? 'l' : length > 4 ? 'm' : '') : (length > 26 ? 'l' : length > 14 ? 'm' : ''); };
    function showQuestion({ focus = true } = {}) {
        Fx.nextTurn();
        const question = questions[queue[0]];
        const japanesePrompt = question.type !== 'word';
        byId('daily-task').textContent = question.tries ? `Làm lại: ${TASKS[question.type]}` : TASKS[question.type];
        const prompt = byId('daily-prompt');
        prompt.textContent = question.prompt;
        prompt.lang = japanesePrompt ? 'ja' : 'vi';
        prompt.dataset.size = sizeOf(question.prompt, japanesePrompt);
        const order = question.choices.map((_, i) => i);
        // Lần làm lại đổi chỗ đáp án, để nhớ từ chứ không nhớ vị trí.
        choices.replaceChildren(...(question.tries ? shuffled(order) : order).map((choice, position) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'daily-choice';
            button.dataset.choice = choice;
            button.lang = question.type === 'meaning' ? 'vi' : 'ja';
            button.innerHTML = `<span class="daily-face">
                <span class="daily-corner">${bloom(SUITS[position % 4].art, 1.3)}</span><kbd aria-hidden="true">${position + 1}</kbd><span class="daily-word"></span>
            </span><small></small>`;
            const word = button.querySelector('.daily-word');
            word.textContent = question.choices[choice];
            word.dataset.size = sizeOf(question.choices[choice], button.lang === 'ja');
            return button;
        }));
        result.textContent = '';
        byId('daily-next-row').hidden = true;
        open('daily-quiz');
        speak(null);
        showProgress();
        deal();
        if (!focus) return;
        byId('daily-ask').focus({ preventScroll: true });
        byId('daily-ask').scrollIntoView({ block: 'nearest' });   // màn hình thấp: đề bài vừa bị cuộn khuất khi xem kết quả
    }
    // Mèo chia bốn lá: chỉ mặt lá chuyển động, ô bấm đứng yên nên bấm ngay cũng trúng.
    function deal() {
        const from = byId('daily-ask').getBoundingClientRect();
        Fx.move(byId('daily-ask'), [{ transform: 'rotateX(80deg) translateY(-1rem)' }, { transform: 'none' }], { duration: 300, easing: Fx.SPRING });
        Fx.move(cat, [{ transform: 'translateY(45%)' }, { transform: 'none' }], { duration: 320, delay: 60, easing: Fx.SPRING });
        [...choices.children].forEach((button, i) => {
            const box = button.getBoundingClientRect(), dx = from.left + from.width / 2 - box.left - box.width / 2, dy = from.top + from.height / 2 - box.top - box.height / 2;
            Fx.move(button.firstElementChild, [{ transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) rotate(${(i - 1.5) * 24}deg) scale(.4)` }, { transform: 'none' }], { duration: 340, delay: i * 35 });
        });
    }

    async function answer(button) {
        if (busy || !byId('daily-next-row').hidden) return;
        busy = true;
        const buttons = [...choices.children];
        buttons.forEach(item => { item.disabled = true; });
        button.classList.add('is-picked');
        Fx.hit(button, buttons.map(item => item.querySelector('.daily-face')));
        const index = queue[0];
        const choice = Number(button.dataset.choice);
        const mine = request;
        result.textContent = '';
        let data;
        try {
            data = await call('/answer', { day, index, choice });
        } catch (error) {
            buttons.forEach(item => { item.disabled = false; });
            button.classList.remove('is-picked');
            button.focus({ preventScroll: true });
            result.textContent = `${error.message} Câu trả lời chưa được lưu.`;
            result.scrollIntoView({ block: 'nearest' });
            busy = false;
            return;
        }
        if (mine !== request) { busy = false; return; }   // đã đăng xuất hoặc tải lại bài trong lúc chờ chấm
        const question = questions[index];
        question.tries++;
        question.solved = data.correct;
        Object.assign(question, { word: data.word, reading: data.reading, meaning: data.meaning });
        const lit = Math.min(run, 5);
        run = data.correct ? run + 1 : 0;
        const right = buttons.find(item => Number(item.dataset.choice) === data.answer);
        button.classList.remove('is-picked');
        buttons.forEach(item => item.classList.toggle('is-dim', item !== right && item !== button));
        right.classList.add('is-right');
        right.lastElementChild.textContent = data.correct ? 'Đúng rồi' : 'Đáp án';
        circle(right.querySelector('.daily-face'));
        if (!data.correct) {
            button.classList.add('is-wrong');
            button.lastElementChild.textContent = 'Bạn chọn';
        }
        const verdict = document.createElement('b');
        verdict.textContent = !data.correct ? 'Trượt tay, lá này sẽ quay lại.' : run > 1 ? `Ăn ${run} lá liền!` : 'Ăn lá này!';
        const parts = [data.word, data.reading, data.meaning].filter(Boolean).map((text, i, all) => {
            const part = document.createElement('span');
            if (i < all.length - 1) part.lang = 'ja';
            part.textContent = text;
            return part;
        });
        result.replaceChildren(verdict, document.createElement('br'), ...parts.flatMap(part => [part, ' ']));
        queue.shift();
        if (!data.correct) queue.push(index);
        showProgress();
        room.dataset.mood = data.correct ? 'happy' : 'sorry';
        speak(data.correct ? PRAISE[Math.min(run, PRAISE.length) - 1] : COMFORT[misses++ % COMFORT.length], run > 2);
        if (data.correct) won(right, index);
        else lost(button, right, index, lit);
        byId('daily-next').textContent = queue.length ? 'Câu tiếp theo' : 'Xem kết quả';
        byId('daily-next').onclick = () => (queue.length ? showQuestion() : MILES[data.streak.current] ? showMile(data.streak) : showDone(data.streak, true));
        byId('daily-speak').onclick = () => window.speakText(data.reading || data.word, 'ja-JP');
        byId('daily-next-row').hidden = false;
        byId('daily-next').focus({ preventScroll: true });
        byId('daily-feedback').scrollIntoView({ block: 'nearest', behavior: Fx.calm() ? 'auto' : 'smooth' });
        busy = false;
    }
    // Khoanh đỏ của giáo viên quanh đáp án đúng, hai đầu nét chồng lên nhau như khoanh tay.
    function circle(face) {
        const w = face.offsetWidth * 0.86, h = face.offsetHeight * 0.76, at = (x, y) => `${(w * x).toFixed(1)} ${(h * y).toFixed(1)}`;
        const pen = `M${at(0.6, 0.03)}C${at(0.26, -0.02)} ${at(0, 0.2)} ${at(0, 0.5)}C${at(0, 0.8)} ${at(0.24, 1)} ${at(0.52, 1)}`
            + `C${at(0.8, 0.99)} ${at(1, 0.78)} ${at(1, 0.48)}C${at(0.99, 0.18)} ${at(0.74, 0.01)} ${at(0.4, 0.07)}`;
        face.insertAdjacentHTML('afterbegin', `<svg class="daily-maru" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path pathLength="1" d="${pen}"/></svg>`);
    }
    function won(right, index) {
        const suit = SUITS[[...choices.children].indexOf(right) % 4], tall = right.offsetHeight, items = rope.querySelectorAll('li'), slot = items[index].firstElementChild;
        const grown = Math.min(run, 6);   // càng ăn liền nhiều lá, hoa càng to và càng nhiều
        Fx.wreath(right, suit.wreath.slice(0, run > 2 ? 4 : 2).map(art => bloom(art, 1.7)), Math.min(30, tall * 0.15) + grown * tall * 0.012);
        Fx.slap(right.querySelector('.daily-face'));
        Fx.draw(right.querySelector('.daily-maru path'), 340, 120);
        Fx.burst(right.getBoundingClientRect(), suit.petals, 12 + grown * 3, 50 + grown * 12);
        Fx.fly(right.getBoundingClientRect(), slot.getBoundingClientRect(), Art.face(index), { duration: 480 });
        Fx.cover(slot, Art.BACK, 480);
        Fx.burst(slot.getBoundingClientRect(), suit.petals, 8, 26, 480);
        items.forEach((item, i) => { const far = Math.abs(i - index); Fx.swing(item, far ? 9 / far : 16, 480 + far * 45); });
        Fx.pop(lamps[Math.min(run, 5) - 1], 240, 0.4);
        Fx.pop(buds[grown10() - 1]?.querySelector('.bloom'), 700);
        room.querySelectorAll(`.daily-petal[data-group="${grown10() - 1}"]`).forEach((petal, i) => Fx.move(petal, [
            { transform: 'translateY(-5rem) rotate(200deg)', opacity: 0 }, { transform: 'none', opacity: 1 }
        ], { duration: 900, delay: 500 + i * 120, easing: 'ease-in-out' }));
        Fx.hop(cat, 14 + grown * 3, 40);
        friends.forEach((friend, i) => Fx.hop(friend, 14 + grown * 5, 120 + i * 90));
        if (run > 2) Fx.gust(scene, run > 4 ? 34 : 6 + run * 3);
        if (run < 5) return;
        lamps.forEach((lamp, i) => Fx.swing(lamp, 14, 200 + i * 60));
        room.querySelectorAll('.daily-flaps i').forEach((flap, i) => Fx.move(flap, [
            {}, { transform: 'scaleY(.86) skewX(-6deg)' }, { transform: 'scaleY(1.03) skewX(3deg)' }, {}
        ], { duration: 900, delay: (i % 12) * 50, easing: 'ease-in-out' }));
    }
    function lost(button, right, index, lit) {
        const item = rope.querySelectorAll('li')[index];
        Fx.shake(button.querySelector('.daily-face'));
        Fx.draw(right.querySelector('.daily-maru path'), 380, 260);
        Fx.hop(right.querySelector('.daily-face'), 9, 240);
        Fx.swing(item, 10, 300);
        Fx.pop(item.querySelector('.daily-slot i'), 420);
        lamps.slice(0, lit).forEach((lamp, i) => Fx.puff(lamp, i * 60));
        room.querySelectorAll('.daily-friend .head').forEach((head, i) => Fx.tilt(head, i ? -7 : 7));
    }

    // ───── Mốc 7, 30, 100 ngày ─────
    function finish(streak, view) {
        Fx.nextTurn();
        run = 5;
        open(view, 'happy');
        room.classList.add('is-finished');
        showStreak(streak);
        showProgress();
    }
    // Tới lượt chuỗi ngày: số nhảy lên, ô hôm nay được đóng dấu, daruma được vẽ con mắt thứ hai.
    function celebrateStreak(streak, delay) {
        Fx.roll(byId('daily-streak-body').querySelector('.streak-count strong'), streak.current - 1, delay);
        Fx.stamp(byId('daily-streak-body').querySelector('.is-today b'), delay + 380);
        room.querySelectorAll('.eye-two').forEach(eye => Fx.pop(eye, delay + 800));
        room.querySelectorAll('.daily-daruma').forEach(daruma => Fx.swing(daruma, 8, delay + 860));
    }
    function showMile(streak) {
        const [title, text] = MILES[streak.current];
        const prize = byId('daily-prize');
        prize.innerHTML = Art.special(streak.current);
        byId('daily-mile-title').textContent = title;
        byId('daily-mile-text').innerHTML = text.replace(/\((.+?)\)/, '(<span lang="ja">$1</span>)');
        byId('daily-mile-next').onclick = () => showDone(streak, true);
        finish(streak, 'daily-mile');
        speak(['おめでとう！', 'Chúc mừng bạn!']);
        Fx.wreath(prize, SUITS.flatMap(suit => suit.wreath.slice(0, 2)).map(art => bloom(art, 1.6)), prize.offsetWidth * 0.13);
        Fx.move(prize.lastElementChild, [{ transform: 'translateY(-3rem) rotateY(180deg) scale(.6)' }, { transform: 'none' }], { duration: 900, easing: Fx.SPRING });
        stamped = byId('daily-streak').offsetHeight > 0;   // điện thoại giấu ô chuỗi ngày ở màn này, để dành cho màn kết quả
        if (stamped) celebrateStreak(streak, 500);
        Fx.later(600, () => Fx.confetti());
        cheer();
        byId('daily-mile-title').focus({ preventScroll: true });
        room.scrollIntoView({ block: 'start' });
    }
    function cheer() {
        [cat, ...friends].forEach((friend, i) => [300, 900, 1500].forEach(delay => Fx.hop(friend, 26, delay + i * 80)));
    }

    // ───── Kết quả ─────
    const GRADES = [[1, ['たいへん', 'よく', 'できました']], [0.7, ['よく', 'できました']], [0, ['がんばり', 'ました']]];
    function showDone(streak, justNow = false) {
        const missed = questions.filter(question => question.tries > 1), first = questions.length - missed.length;
        const lines = GRADES.find(([rate]) => first / questions.length >= rate)[1];
        const words = lines.map((line, i) => `<text lang="ja" x="256" y="${273 + (i - (lines.length - 1) / 2) * 54}">${line}</text>`).join('');
        const rings = `<path d="${Art.BLOOM}"/><path d="${Art.BLOOM}" stroke-width="6" transform="translate(256 256) scale(.84) translate(-256 -256)"/>`;
        byId('daily-stamp').innerHTML = `${Art.kusudama()}<svg class="daily-seal" viewBox="78 78 356 356">${rings}${words}</svg>${Art.kusudama()}`;
        byId('daily-done-title').textContent = justNow ? 'Ăn trọn mười lá' : 'Hôm nay bạn đã xong';
        byId('daily-score').textContent = `Đúng ngay lần đầu ${first} / ${questions.length} câu.${justNow ? '' : ' Mai có mười lá mới.'}`;
        byId('daily-missed').hidden = !missed.length;
        byId('daily-words').replaceChildren(...missed.map(({ word, reading, meaning }) => {
            const item = document.createElement('li');
            const term = document.createElement('b');
            term.lang = 'ja';
            term.textContent = word;
            item.append(term, ` ${[reading, meaning].filter(Boolean).join(' · ')}`);
            return item;
        }));
        finish(streak, 'daily-done');
        speak(['またあした！', 'Hẹn mai nhé!']);
        if (!justNow) return;
        Fx.stamp(byId('daily-stamp').querySelector('.daily-seal'), 200);
        Fx.move(byId('daily-done'), [{}, { transform: 'translateY(.4rem) scale(1.01,.985)' }, {}], { duration: 200, delay: 470 });
        byId('daily-stamp').querySelectorAll('.daily-ball').forEach((ball, i) => Fx.split(ball, 750 + i * 180));
        Fx.later(900, () => Fx.confetti());
        if (!stamped) celebrateStreak(streak, 1300);
        cheer();
        byId('daily-done-title').focus({ preventScroll: true });
        room.scrollIntoView({ block: 'start' });
    }

    async function load() {
        const mine = ++request;
        window.stopSpeaking?.();
        await window.authSession.ready;
        if (mine !== request) return;
        byId('daily-retry').hidden = true;
        if (!window.authSession.isSignedIn()) {
            questions = [];
            queue = [];
            buildRope(10);
            byId('daily-count').textContent = '';
            open('daily-guest', 'happy');
            byId('daily-streak').hidden = false;
            window.NihongoStreak.render(byId('daily-streak-body'), null, 'Đăng nhập để chuỗi ngày của bạn được lưu lại.');
            speak(['はじめまして！', 'Rất vui gặp bạn!']);
            return greet();
        }
        open('daily-wait');
        say('Đang tải bài hôm nay…');
        try {
            const data = await call('');
            if (mine !== request) return;
            day = data.day;
            questions = data.questions;
            const left = questions.map((_, i) => i).filter(i => !questions[i].solved);
            queue = [...left.filter(i => !questions[i].tries), ...left.filter(i => questions[i].tries)];
            run = 0;
            stamped = false;
            buildRope(questions.length);
            if (queue.length) showStart(data.streak);
            else showDone(data.streak);
        } catch (error) {
            if (mine !== request) return;
            say(error.message, 'error');
            byId('daily-streak').hidden = true;
            room.dataset.mood = 'sorry';
            byId('daily-retry').hidden = false;
        }
    }

    choices.addEventListener('click', event => {
        const button = event.target.closest('.daily-choice');
        if (button) answer(button);
    });
    document.addEventListener('keydown', event => {
        if (byId('daily-quiz').hidden || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        if (event.target.closest('input, textarea, select, [role="dialog"], .auth-modal-overlay')) return;
        const button = /^[1-4]$/.test(event.key) && choices.children[event.key - 1];
        if (button) answer(button);
    });
    byId('daily-go').addEventListener('click', start);
    byId('daily-login').addEventListener('click', () => window.openAuthModal?.(true));
    byId('daily-retry').addEventListener('click', load);
    window.addEventListener('pagehide', () => window.stopSpeaking?.());
    document.addEventListener('nihongo:auth-changed', load);
    buildRope(10);
    load();
})();
