// Bài tập mỗi ngày: mỗi ván 10 câu trắc nghiệm đúng cấp JLPT người học chọn, chơi bao nhiêu ván cũng được, chấm ở máy chủ
// (/api/daily-exercise). Câu sai xuống cuối hàng để làm lại một lần. Xong một ván là ngày đó được tính vào chuỗi.
// Trình bày như một ván karuta: quản trò ôm lá đề, đập đúng lá nào thì lá hoa của câu đó được treo lên dây.
// Tranh ở daily-art.js, hiệu ứng ở daily-fx.js, căn phòng ở daily-room.js, quản trò ở daily-hosts.js.
(() => {
    const byId = id => document.getElementById(id);
    const Art = window.DailyArt;
    const Fx = window.DailyFx;
    const Room = window.DailyRoom;
    const { speak, tell, act, call } = Room;
    const { GEMS } = window.ShopItems;
    const { bead } = window.DailyItems;
    const room = byId('daily-room');
    const status = byId('daily-status');
    const choices = byId('daily-choices');
    const result = byId('daily-result');
    const rope = byId('daily-cells');
    const pile = byId('daily-pile');
    const TASKS = { meaning: 'Từ này nghĩa là gì?', word: 'Từ tiếng Nhật nào có nghĩa này?', reading: 'Từ này đọc thế nào?' };
    // Câu trong kho đề JLPT. Lời giải thích gọi đáp án theo số trong đề, nên các câu này luôn hiện số và không đảo đáp án.
    const EXAM_TASKS = {
        kanji: 'Chữ gạch chân đọc thế nào?', writing: 'Chữ gạch chân viết thế nào?', blank: 'Điền gì vào chỗ trống?',
        synonym: 'Chữ gạch chân gần nghĩa với gì?', same: 'Câu nào gần nghĩa với câu này?',
        usage: 'Câu nào dùng đúng từ này?', order: 'Cụm nào nằm ở ô ★?'
    };
    const ARRANGE = 'Xếp bốn lá thành câu đúng';   // câu ★ mà lời giải cho biết thứ tự cả bốn cụm
    const fromExam = ({ type }) => type in EXAM_TASKS;
    const SECTIONS = ['daily-wait', 'daily-guest', 'daily-level', 'daily-start', 'daily-quiz', 'daily-mile', 'daily-done'];
    // Bốn chất của lá đáp án: bông ở góc và màu cánh bung ra khi trúng.
    const bloom = (body, line = 1.5) => `<svg viewBox="-22 -22 44 44" fill="none" stroke="var(--hk)" stroke-width="${line}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
    const SUITS = [
        { art: Art.sakura(20, 'hp'), wreath: [Art.sakura(20, 'hp'), Art.ume(18, 'hw'), Art.sakura(20, 'hp2'), Art.ume(18, 'hr')], petals: ['hp', 'hp2', 'hw'] },
        { art: Art.kiku(20), wreath: [Art.kiku(20), Art.ume(18, 'hw'), Art.kiku(20, 'ho', 'hy'), Art.ume(18, 'hy')], petals: ['hy', 'hw', 'ho'] },
        { art: Art.kikyo(21), wreath: [Art.kikyo(21), Art.ume(18, 'hw'), Art.kikyo(21, 'hb2', 'hb'), Art.ume(18, 'hs')], petals: ['hb', 'hb2', 'hs'] },
        { art: Art.momiji(19), wreath: [Art.momiji(20), Art.momiji(20, 'hy'), Art.momiji(20, 'hr'), Art.momiji(20, 'hy')], petals: ['ho', 'hy', 'hr'] }
    ];
    const MILES = {
        7: ['Bảy ngày liền', 'Tròn một tuần, đủ bảy loài hoa. Lá bảy loài hoa (七草) là của bạn.'],
        30: ['Ba mươi ngày liền', 'Tròn một tháng, trăng cũng vừa tròn. Lá trăng tròn (満月) là của bạn.'],
        100: ['Một trăm ngày liền', 'Bông cúc này có đúng một trăm cánh. Lá trăm hoa (百花) là của bạn.']
    };
    let today = {};       // ván đang mở như máy chủ trả về: day, round, level, chosenLevel, streak, gems
    let questions = [];
    let queue = [];       // chỉ số các câu còn phải làm, theo thứ tự
    let placed = [];      // câu xếp cụm: lá đang nằm ở từng ô, null là ô trống
    let tiles = [];       // câu xếp cụm: bốn lá nhỏ để đặt vào câu
    let held = null;      // lá đang được giữ để kéo
    let dropped = 0;      // lúc vừa thả lá: cú bấm đi kèm không tính là bấm lá
    let run = 0;          // số câu đúng liền nhau
    let misses = 0;
    let stamped = false;  // chuỗi ngày không còn gì để đóng dấu: đã đóng ở màn mốc, hoặc hôm nay đã tính từ ván trước
    let busy = false;
    let request = 0;

    // ───── Căn phòng ─────
    byId('daily-streak').insertAdjacentHTML('beforeend', Art.daruma());
    byId('daily-fan').innerHTML = Art.CARDS.map((_, i) => `<li style="--i:${i}">${Art.face(i)}</li>`).join('');
    const friends = [...room.querySelectorAll('.daily-friend')];
    const buds = [...room.querySelectorAll('.daily-branch .bud')].map(bud => bud.parentNode);

    function open(id, mood = 'calm') {
        for (const section of SECTIONS) byId(section).hidden = section !== id;
        byId('daily-more').hidden = id !== 'daily-done';
        byId('daily-fan').hidden = !['daily-start', 'daily-guest'].includes(id);
        if (['daily-start', 'daily-done'].includes(id)) {
            byId(id).append(byId('daily-purse'));
            byId('daily-balance').innerHTML = `${bead} <b>${today.gems.balance}</b> GEM`;
        }
        room.dataset.view = id.slice(6);
        room.dataset.mood = mood;
        room.classList.toggle('is-finished', Boolean(today.streak?.doneToday));
    }
    function say(message, kind = '') {
        status.textContent = message;
        status.dataset.kind = kind;
    }
    // Chỉ cuộn khung nội dung: trên điện thoại body cao hơn màn hình, scrollIntoView sẽ đẩy cả thanh đầu trang đi mất.
    const toTop = () => { room.parentElement.scrollTop = 0; };
    const reveal = id => byId(id).scrollIntoView({ block: 'nearest' });   // điện thoại xoay ngang: cuộn vừa đủ để thấy chỗ cần bấm, màn đủ cao thì đứng yên
    function showStreak(streak) {
        byId('daily-streak').hidden = false;
        window.NihongoStreak.render(byId('daily-streak-body'), streak);
    }
    function shuffled(items) {
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [items[i], items[j]] = [items[j], items[i]];
        }
        return items;
    }

    // ───── Tiến độ: dây treo mười lá, đèn lồng, cành hoa, xấp bài ─────
    const eaten = () => questions.filter(question => question.solved).length;   // số lá đã ăn
    // Mười nấc cho cành anh đào và hoa rụng, dù bài có mấy câu.
    const grown10 = () => Math.round(eaten() / (questions.length || 1) * 10);
    function showProgress() {
        rope.querySelectorAll('li').forEach((item, i) => {
            const question = questions[i], state = question.solved ? 'is-solved' : question.closed ? 'is-lost' : i === queue[0] && room.dataset.view === 'quiz' ? 'is-now' : question.tries ? 'is-missed' : '';
            if (item.dataset.state === state) return;
            item.dataset.state = state;
            item.className = `daily-hang ${state}`;
            item.firstElementChild.innerHTML = question.solved ? Art.face(i) : Room.back() + (question.tries ? `<i class="fa-solid ${question.closed ? Room.host().mark : 'fa-rotate-right'}"></i>` : '');   // hết lượt thì quản trò giữ lá
        });
        buds.forEach((bud, i) => bud.classList.toggle('is-open', i < grown10()));
        room.querySelectorAll('.daily-petal').forEach(petal => petal.classList.toggle('is-fallen', petal.dataset.group < grown10()));
        Room.lamps().forEach((lamp, i) => lamp.classList.toggle('is-lit', i < run));
        byId('daily-count').textContent = questions.length ? `Đúng ${eaten()} / ${questions.length} câu` : '';
        pile.innerHTML = `<li>${Room.back()}</li>`.repeat(Math.max(0, queue.length - (room.dataset.view === 'quiz' ? 1 : 0)));
    }

    // ───── Chọn cấp JLPT: hỏi ở lần mở đầu tiên, sau đó đổi ở màn chào hoặc màn kết quả ─────
    const markLevel = level => [...byId('daily-levels').children].forEach(button => button.setAttribute('aria-current', button.value === level));
    function showLevel() {
        const { chosenLevel, streak } = today, cancel = byId('daily-level-cancel');
        Fx.nextTurn();
        byId('daily-level-text').textContent = !questions.length
            ? 'Mỗi ván có mười câu đúng cấp này. Phân vân thì chọn cấp thấp hơn, đổi lúc nào cũng được.'
            : queue.length && questions.some(question => question.tries)
                ? 'Ván đang chơi được giữ nguyên. Cấp mới dùng từ ván sau.'
                : 'Chọn xong là có ngay mười lá đúng cấp đó.';
        markLevel(chosenLevel);
        cancel.hidden = !questions.length;
        cancel.textContent = chosenLevel ? `Giữ cấp ${chosenLevel}` : 'Để sau';
        open('daily-level', 'happy');
        showStreak(streak);
        tell(questions.length ? 'level' : 'meet');
        toTop();
        if (!questions.length) greet();
    }
    async function chooseLevel(button) {
        if (busy) return;
        busy = true;
        const mine = request;
        markLevel(button.value);   // đóng dấu ngay khi bấm, không đợi máy chủ
        Fx.stamp(button.firstElementChild);
        try {
            const data = await call('/level', { level: button.value }, 'PUT');
            if (mine === request) show(data, true);
        } catch (error) {
            if (mine === request) {
                markLevel(today.chosenLevel);
                byId('daily-level-text').textContent = `${error.message} Cấp độ chưa được lưu.`;
            }
        }
        busy = false;
    }

    // ───── Màn chào ─────
    // Bài lấy từ đâu: đủ câu trong kho đề, hay kho của cấp đó còn thiếu nên phải thêm từ vựng.
    function source() {
        const { level } = today, count = questions.filter(fromExam).length;
        if (count === questions.length) return `Mười câu cấp ${level} lấy từ kho đề JLPT.`;
        const words = 'từ trong thẻ của bạn và từ vựng N5';
        if (count) return `Kho câu hỏi ${level} chưa đủ mười câu mới, nên ván này có thêm ${words}.`;
        return level ? `Kho câu hỏi ${level} đang được bổ sung, nên ván này dùng ${words}.` : `Ván này dùng ${words}.`;
    }
    // Đổi cấp khi đang chơi dở: ván này giữ cấp cũ.
    const nextLevel = () => (today.chosenLevel === today.level ? '' : ` Ván sau theo cấp ${today.chosenLevel}.`);
    function showStart(streak) {
        const left = queue.length, begun = left < questions.length;
        byId('daily-start-title').textContent = begun ? `Còn ${left} lá nữa thôi` : streak.doneToday ? 'Mười lá bài mới' : 'Mười lá bài cho hôm nay';
        byId('daily-start-text').textContent = (begun
            ? `Bạn đã ăn ${eaten()} lá. Chơi nốt ván này${streak.doneToday ? ' nhé' : ' để hôm nay được tính một ngày học'}.`
            : `${source()} Đập đúng lá là ăn lá đó, lá trượt được làm lại một lần.`) + nextLevel();
        byId('daily-go').textContent = begun ? 'Chơi tiếp' : 'Chia bài';
        open('daily-start', 'happy');
        showStreak(streak);
        showProgress();
        const fan = [...byId('daily-fan').children];
        fan.forEach((item, i) => { item.hidden = questions[i]?.closed ?? false; });
        fan.filter(item => !item.hidden).forEach((item, i, all) => item.style.setProperty('--i', 4.5 + i - (all.length - 1) / 2));   // còn mấy lá cũng xòe ở giữa
        const proverb = Room.welcome(), { who } = Room.host();
        byId('daily-proverb').innerHTML = proverb ? `${who[0].toUpperCase()}${who.slice(1)} đọc: <span lang="ja">${proverb.name}</span>, ${proverb.vi}.` : '';
        reveal('daily-go');
        greet();
    }
    // Xấp bài xòe quạt, quản trò tới, hai bạn chào.
    function greet() {
        byId('daily-fan').querySelectorAll('li').forEach((item, i) => Fx.move(item, [{ transform: 'rotate(0deg) translateY(2rem)' }, {}], { duration: 620, delay: 120 + i * 18, easing: Fx.SPRING }));
        act('come', true);
        friends.forEach((friend, i) => Fx.hop(friend, 16, 380 + i * 110));
    }
    // Mười lá trong quạt bay lên dây, úp lưng chờ được ăn; câu đầu hiện ngay nên không phải đợi.
    function start() {
        const cards = [...byId('daily-fan').children].map(item => {
            const box = item.getBoundingClientRect(), width = item.offsetWidth, height = item.offsetHeight;   // lá đang xoay: lấy tâm và cỡ thật
            return [item.hidden, (item.style.getPropertyValue('--i') - 4.5) * 6, { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height }];
        });
        showQuestion();
        rope.querySelectorAll('li').forEach((item, i) => {
            const [skip, tilt, from] = cards[i % cards.length], slot = item.firstElementChild;
            if (skip || questions[i].closed) return;
            Fx.fly(from, slot.getBoundingClientRect(), Art.face(i), { duration: 520, delay: i * 40, spin: 360, tilt, lift: 40 });
            Fx.move(slot, [{ opacity: 0 }, { opacity: 0 }], { duration: 480 + i * 40 });
            Fx.move(slot, [{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 300, delay: 480 + i * 40 });
            Fx.swing(item, i % 2 ? 7 : -7, 500 + i * 40);
        });
    }

    // ───── Câu hỏi ─────
    const lengthOf = text => [...text].length;
    const sizeOf = (length, japanese) => (japanese ? (length > 8 ? 'l' : length > 4 ? 'm' : '') : (length > 26 ? 'l' : length > 14 ? 'm' : ''));
    // Câu trong kho đề: chữ gạch chân (vị trí đếm theo ký tự Unicode), chỗ trống và các ô xếp câu. Có answer thì điền luôn vào chỗ trống hoặc ô ★;
    // answer là mảng thì điền cả bốn ô xếp câu, bằng chữ hoặc bằng lá nhỏ.
    const GAP = /(_*★_*|＿{2,}|_{2,}|[(（][^\S\r\n]*[)）])/u;
    function write(box, text, underlines = [], answer = '') {
        const chars = [...text], all = Array.isArray(answer), starred = text.includes('★') && !all, blanks = starred ? 1 : text.split(GAP).length >> 1;
        const answers = all ? [...answer] : blanks > 1 ? answer.split('／') : [answer];   // hai chỗ trống thì đáp án viết "で／は"
        const plain = part => part.split(GAP).map((piece, i) => {
            if (i % 2 === 0) return piece;
            const gap = document.createElement('span'), star = piece.includes('★'), word = starred && !star ? '' : answers.shift();
            gap.className = `daily-gap${star ? ' is-star' : ''}${word ? ' is-filled' : ''}`;
            gap.append(word || (star ? '★' : ''));
            if (word) return gap;
            gap.setAttribute('role', 'img');
            gap.setAttribute('aria-label', star ? 'ô có dấu sao' : 'chỗ trống');
            return gap;
        });
        box.replaceChildren();
        let at = 0;
        for (const [start, end] of underlines) {
            const mark = document.createElement('u');
            mark.textContent = chars.slice(start, end).join('');
            box.append(...plain(chars.slice(at, start).join('')), mark);
            at = end;
        }
        box.append(...plain(chars.slice(at).join('')));
    }
    const filled = ({ type, choices: texts, answer, order }) => (order ? order.map(i => texts[i]) : ['blank', 'order'].includes(type) ? texts[answer] : '');

    // ───── Câu ★: xếp bốn lá vào câu ─────
    // Mỗi lá đang nằm trong câu (lá nhỏ) hoặc trên chiếu (mặt lá của nút bấm).
    const spot = choice => (placed.includes(choice) ? tiles[choice] : choices.children[choice].firstElementChild);
    function showPlaced() {
        const { prompt, underlines } = questions[queue[0]];
        tiles.forEach((tile, choice) => {
            const slot = placed.indexOf(choice), button = choices.children[choice];
            for (const el of [tile, button.firstElementChild]) {
                el.classList.remove('is-held');
                el.style.translate = '';
            }
            button.setAttribute('aria-pressed', slot >= 0);
            button.lastElementChild.textContent = slot < 0 ? '' : `Ô ${slot + 1}`;
        });
        write(byId('daily-prompt'), prompt, underlines, placed.map(choice => tiles[choice] ?? ''));
        byId('daily-check').disabled = placed.includes(null);
    }
    // Cách xếp mới có hiệu lực ngay; lá nào đổi chỗ thì bay từ chỗ đang thấy sang chỗ mới.
    function settle(next, timing) {
        const from = tiles.map((_, choice) => spot(choice).getBoundingClientRect());
        placed = next;
        result.textContent = '';
        showPlaced();
        if (held) follow();
        from.forEach((box, choice) => {
            const el = spot(choice);
            if (choice === held?.choice) Fx.pop(el, 0, box.width / el.getBoundingClientRect().width);   // vào câu thì thu nhỏ, ra ngoài thì lớn lại
            else Fx.glide(el, box, timing);
        });
        if (!held && !placed.includes(null)) reveal('daily-check');
    }
    // Đưa lá vào ô slot (-1 là về chiếu). Ô đó có lá rồi thì các lá ở giữa nhích một ô về phía chỗ trống:
    // chỗ lá này vừa rời, còn lá từ chiếu lên thì ô trống gần nhất bên phải, hết thì bên trái.
    function arranged(start, choice, slot) {
        const was = start.indexOf(choice), next = start.map(item => (item === choice ? null : item));
        if (slot < 0) return next;
        const right = next.indexOf(null, slot), left = next.lastIndexOf(null, slot);
        next.splice(right < 0 || (was >= 0 && was < slot) ? left : right, 1);
        next.splice(slot, 0, choice);
        return next;
    }
    // Bấm lá thì lá bay vào ô trống đầu tiên, bấm lại (hoặc bấm lá trong câu) thì bay về chiếu.
    function place(button) {
        const choice = Number(button.dataset.choice);
        settle(arranged(placed, choice, placed.includes(choice) ? -1 : placed.indexOf(null)));
    }
    // Giữ lá rồi kéo: cao hơn bốn lá trên chiếu thì vào ô gần nhất, thấp hơn thì về chiếu. Đang thấy sao thì nhả ra được vậy.
    function grab(event) {
        dropped = 0;
        const el = event.target.closest('.daily-choice, .daily-tile'), choice = Number(el?.dataset.choice);
        if (!el || !event.isPrimary || event.button || busy || byId('daily-check-row').hidden || !el.contains(spot(choice))) return;
        const box = spot(choice).getBoundingClientRect(), x = event.clientX, y = event.clientY;
        held = { choice, x, y, start: placed, id: event.pointerId, left: (x - box.left) / box.width, top: (y - box.top) / box.height };
    }
    function drag(event) {
        if (event.pointerId !== held?.id) return;
        if (!event.buttons) return drop(event);   // đã nhả chuột ở ngoài cửa sổ
        const x = event.clientX, y = event.clientY;
        if (!held.on && Math.hypot(x - held.x, y - held.y) < 8) return;   // tay run khi bấm
        if (!held.on) byId('daily-quiz').setPointerCapture(held.id);
        Object.assign(held, { x, y, on: true });
        const far = [...byId('daily-prompt').querySelectorAll('.daily-gap')].map(gap => {
            const box = gap.getBoundingClientRect();
            return Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
        });
        const slot = y < choices.getBoundingClientRect().top ? far.indexOf(Math.min(...far)) : -1;
        if (slot === placed.indexOf(held.choice)) follow();
        else settle(arranged(held.start, held.choice, slot), { duration: 200 });
    }
    function follow() {
        const el = spot(held.choice), home = el.parentNode.getBoundingClientRect();
        el.classList.add('is-held');
        el.style.translate = `${held.x - home.left - held.left * home.width}px ${held.y - home.top - held.top * home.height}px`;
    }
    function drop(event) {
        if (event.pointerId !== held?.id) return;
        const { on, start } = held;
        held = null;
        if (!on) return;
        dropped = event.timeStamp;
        settle(event.type === 'pointercancel' ? start : placed, { duration: 200 });
    }

    function showQuestion({ focus = true } = {}) {
        Fx.nextTurn();
        const question = questions[queue[0]];
        const japanesePrompt = question.type !== 'word', exam = fromExam(question);
        const task = question.arrange ? ARRANGE : TASKS[question.type] ?? EXAM_TASKS[question.type], length = lengthOf(question.prompt);
        byId('daily-task').textContent = question.tries ? `Làm lại: ${task}` : task;
        const prompt = byId('daily-prompt');
        if (exam) write(prompt, question.prompt, question.underlines);
        else prompt.textContent = question.prompt;
        prompt.lang = japanesePrompt ? 'ja' : 'vi';
        prompt.dataset.size = exam && question.type !== 'usage' ? (length > 45 ? 'long' : 'text') : sizeOf(length, japanesePrompt);
        const longest = Math.max(...question.choices.map(lengthOf));
        choices.classList.toggle('is-exam', exam);
        choices.classList.toggle('is-long', exam && longest > 20);   // đáp án là cả câu: xếp thành hàng ngang
        choices.classList.toggle('is-tiles', Boolean(question.arrange));
        const order = question.choices.map((_, i) => i);
        // Lần làm lại đổi chỗ đáp án, để nhớ từ chứ không nhớ vị trí.
        choices.replaceChildren(...(question.tries && !exam ? shuffled(order) : order).map((choice, position) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'daily-choice';
            button.dataset.choice = choice;
            button.lang = question.type === 'meaning' ? 'vi' : 'ja';
            button.innerHTML = `<span class="daily-face">
                <span class="daily-corner">${bloom(SUITS[position % 4].art, 1.3)}</span><kbd${exam ? '' : ' aria-hidden="true"'}>${position + 1}</kbd><span class="daily-word"></span>
            </span><small></small>`;
            const word = button.querySelector('.daily-word');
            if (exam) write(word, question.choices[choice], question.choiceUnderlines[choice]);
            else word.textContent = question.choices[choice];
            word.dataset.size = sizeOf(exam ? longest : lengthOf(question.choices[choice]), button.lang === 'ja');
            return button;
        }));
        result.textContent = '';
        choices.hidden = false;
        byId('daily-good').hidden = true;
        byId('daily-ask').classList.remove('is-marked');
        byId('daily-check-row').hidden = !question.arrange;
        prompt.classList.toggle('is-arranging', Boolean(question.arrange));
        if (question.arrange) {
            placed = question.choices.map(() => null);
            tiles = question.choices.map((text, choice) => {
                const tile = document.createElement('span');
                tile.className = 'daily-tile';
                tile.dataset.choice = choice;
                tile.dataset.number = choice + 1;
                tile.textContent = text;
                return tile;
            });
            prompt.style.setProperty('--slot', longest);
            showPlaced();
        }
        byId('daily-next-row').hidden = true;
        open('daily-quiz');
        if (question.arrange) tell('arrange');
        else speak(null);
        showProgress();
        deal();
        if (!focus) return;
        byId('daily-ask').focus({ preventScroll: true });
        reveal('daily-choices');
        reveal('daily-ask');   // gọi sau: màn hình quá thấp thì ưu tiên đề bài
    }
    // Quản trò chia bốn lá: chỉ mặt lá chuyển động, ô bấm đứng yên nên bấm ngay cũng trúng.
    function deal() {
        const from = byId('daily-ask').getBoundingClientRect();
        Fx.move(byId('daily-ask'), [{ transform: 'rotateX(80deg) translateY(-1rem)' }, { transform: 'none' }], { duration: 300, easing: Fx.SPRING });
        act('come');
        [...choices.children].forEach((button, i) => {
            const box = button.getBoundingClientRect(), dx = from.left + from.width / 2 - box.left - box.width / 2, dy = from.top + from.height / 2 - box.top - box.height / 2;
            Fx.move(button.firstElementChild, [{ transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) rotate(${(i - 1.5) * 24}deg) scale(.4)` }, { transform: 'none' }], { duration: 340, delay: i * 35 });
        });
    }

    // button: lá vừa bấm; câu xếp cụm thì bấm lá chỉ là đặt lá, nút "Kiểm tra" mới gửi bài.
    async function answer(button) {
        if (busy || held || !byId('daily-next-row').hidden) return;
        const index = queue[0], { arrange } = questions[index], check = byId('daily-check');
        if (arrange && button !== check) return place(button);
        busy = true;
        const buttons = [...choices.children];
        [...buttons, check].forEach(item => { item.disabled = true; });
        if (!arrange) {
            button.classList.add('is-picked');
            Fx.hit(button, buttons.map(item => item.querySelector('.daily-face')));
        }
        const choice = arrange ? placed : Number(button.dataset.choice);
        const mine = request;
        result.textContent = '';
        let data;
        try {
            data = await call('/answer', { day: today.day, round: today.round, level: today.level, index, choice, tries: questions[index].tries });
        } catch (error) {
            [...buttons, check].forEach(item => { item.disabled = false; });
            button.classList.remove('is-picked');
            button.focus({ preventScroll: true });
            result.textContent = `${error.message} Câu trả lời chưa được lưu.`;
            result.scrollIntoView({ block: 'nearest' });
            busy = false;
            return;
        }
        if (mine !== request) { busy = false; return; }   // đã đăng xuất hoặc tải lại bài trong lúc chờ chấm
        const question = questions[index];
        Object.assign(question, { tries: data.tries, solved: data.solved, closed: data.closed, word: data.word, reading: data.reading, meaning: data.meaning, explanation: data.explanation, answer: data.answer, order: data.order });
        stamped = !(data.streak?.current > today.streak.current);   // chỉ ván xong đầu tiên trong ngày làm chuỗi dài thêm
        today.streak = data.streak ?? today.streak;   // máy chủ chỉ gửi chuỗi ngày và GEM khi xong ván
        today.gems = data.gems ?? today.gems;
        const exam = fromExam(question);
        const lit = Math.min(run, 5);
        run = data.correct ? run + 1 : 0;
        const right = buttons.find(item => Number(item.dataset.choice) === data.answer);
        button.classList.remove('is-picked');
        const panel = byId('daily-feedback').getBoundingClientRect();
        if (arrange) markSentence(data);
        else {
            if (exam) write(byId('daily-prompt'), question.prompt, question.underlines, filled(question));
            buttons.forEach(item => item.classList.toggle('is-dim', item !== right && item !== button));
            right.classList.add('is-right');
            right.lastElementChild.textContent = data.correct ? 'Đúng rồi' : 'Đáp án';
            circle(right.querySelector('.daily-face'));
            if (!data.correct) {
                button.classList.add('is-wrong');
                button.lastElementChild.textContent = 'Bạn chọn';
            }
        }
        const verdict = document.createElement('b');
        verdict.textContent = data.correct ? run > 1 ? `Ăn ${run} lá liền!` : 'Ăn lá này!'
            : data.closed ? `Vẫn chưa đúng, ${Room.host().who} giữ lá này.` : `${arrange ? 'Chưa đúng thứ tự' : 'Trượt tay'}, lát nữa được làm lại một lần.`;
        const parts = (exam ? [data.explanation] : [data.word, data.reading, data.meaning]).filter(Boolean).map((text, i, all) => {
            const part = document.createElement('span');
            if (i < all.length - 1) part.lang = 'ja';
            part.textContent = text;
            return part;
        });
        result.replaceChildren(verdict, document.createElement('br'), ...(arrange && !data.correct ? [ownOrder(question, choice)] : []), ...parts.flatMap(part => [part, ' ']));
        queue.shift();
        if (!data.closed) queue.push(index);
        showProgress();
        room.dataset.mood = data.correct ? 'happy' : 'sorry';
        if (data.correct) tell('praise', Math.min(run, 6) - 1, run > 2);
        else tell(data.closed ? 'parting' : 'comfort', data.closed ? 0 : misses++);
        if (data.correct) won(right, index);
        else lost(button, right, index, lit);
        byId('daily-next').textContent = queue.length ? 'Câu tiếp theo' : 'Xem kết quả';
        byId('daily-next').onclick = () => (queue.length ? showQuestion() : !stamped && MILES[data.streak.current] ? showMile(data.streak) : showDone(data.streak, true));
        // Câu trong kho đề thì đọc cả câu đã điền đáp án; câu ★ chỉ biết một ô thì không đọc được. Dấu cách giữa các ô làm giọng đọc ngắt quãng.
        const speech = !exam ? data.reading || data.word : question.type === 'usage' ? question.choices[data.answer] : byId('daily-prompt').textContent.replace(/[ \u3000]+(?![A-Za-z])/g, '');
        byId('daily-speak').hidden = question.type === 'order' && !arrange;
        byId('daily-speak').onclick = () => window.speakText(speech, 'ja-JP');
        byId('daily-next-row').hidden = false;
        byId('daily-next').focus({ preventScroll: true });
        byId('daily-feedback').scrollIntoView({ block: 'nearest', behavior: Fx.calm() ? 'auto' : 'smooth' });
        if (arrange) Fx.glide(byId('daily-feedback'), panel);   // ô kết quả trượt lên thế chỗ bốn lá; gọi sau vì lệnh cuộn tính theo chỗ đang thấy
        busy = false;
    }
    // Câu ★ chấm ngay trên câu: bốn lá trên chiếu cất đi, lá xếp sai tự về đúng ô và được tô vàng.
    // Mỗi lá mang số của nó vì lời giải trong kho đề gọi các cụm theo số.
    function markSentence({ correct, order }) {
        tiles.forEach((tile, i) => tile.classList.toggle('is-moved', placed.indexOf(i) !== order.indexOf(i)));
        choices.hidden = true;
        byId('daily-check-row').hidden = true;
        byId('daily-task').textContent = correct ? 'Câu hoàn chỉnh' : 'Câu đúng';
        byId('daily-good').hidden = !correct;
        byId('daily-ask').classList.add('is-marked');
        settle(order, { delay: 450, duration: 460 });   // xếp sai thì thấy bài của mình một nhịp rồi các lá mới bay
    }
    // Bài người học đã xếp, cụm nằm sai ô bị gạch.
    function ownOrder({ choices: texts, order }, own) {
        const line = document.createElement('span');
        line.className = 'daily-own';
        line.append('Bạn xếp: ', ...own.flatMap((choice, slot) => {
            const part = document.createElement(choice === order[slot] ? 'span' : 's');
            part.lang = 'ja';
            part.textContent = texts[choice];
            return [part, ' '];
        }));
        return line;
    }
    // Khoanh đỏ của giáo viên quanh đáp án đúng, hai đầu nét chồng lên nhau như khoanh tay.
    // Cỡ vòng tròn do CSS đặt: quanh cả lá, hoặc quanh số của đáp án khi đáp án là cả câu.
    function circle(face) {
        face.insertAdjacentHTML('afterbegin', '<svg class="daily-maru" aria-hidden="true"><path pathLength="1"/></svg>');
        const svg = face.firstElementChild, w = svg.clientWidth, h = svg.clientHeight, at = (x, y) => `${(w * x).toFixed(1)} ${(h * y).toFixed(1)}`;
        const pen = `M${at(0.6, 0.03)}C${at(0.26, -0.02)} ${at(0, 0.2)} ${at(0, 0.5)}C${at(0, 0.8)} ${at(0.24, 1)} ${at(0.52, 1)}`
            + `C${at(0.8, 0.99)} ${at(1, 0.78)} ${at(1, 0.48)}C${at(0.99, 0.18)} ${at(0.74, 0.01)} ${at(0.4, 0.07)}`;
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        svg.firstElementChild.setAttribute('d', pen);
    }
    function won(right, index) {
        const { arrange, order } = questions[index], suit = SUITS[[...choices.children].indexOf(right) % 4], items = rope.querySelectorAll('li'), slot = items[index].firstElementChild;
        const grown = Math.min(run, 6);   // càng ăn liền nhiều lá, hoa càng to và càng nhiều
        if (arrange) {
            order.forEach((choice, i) => Fx.hop(tiles[choice], 8, i * 80));
            Fx.stamp(byId('daily-good'), 320);
        } else {
            const tall = right.offsetHeight;
            Fx.wreath(right, suit.wreath.slice(0, run > 2 ? 4 : 2).map(art => bloom(art, 1.7)), Math.min(30, tall * 0.15) + grown * tall * 0.012);
            Fx.slap(right.querySelector('.daily-face'));
            choices.querySelectorAll('.daily-maru path').forEach(path => Fx.draw(path, 340, 120));
        }
        const box = (arrange ? byId('daily-ask') : right).getBoundingClientRect();
        Room.scatter(box, arrange ? SUITS.flatMap(({ petals }) => petals) : suit.petals, 12 + grown * 3, 50 + grown * 12);
        Fx.fly(box, slot.getBoundingClientRect(), Art.face(index), { duration: 480 });
        Fx.cover(slot, Room.back(), 480);
        Room.scatter(slot.getBoundingClientRect(), suit.petals, 8, 26, 480);
        items.forEach((item, i) => { const far = Math.abs(i - index); Fx.swing(item, far ? 9 / far : 16, 480 + far * 45); });
        Fx.pop(Room.lamps()[Math.min(run, 5) - 1], 240, 0.4);
        Fx.pop(buds[grown10() - 1]?.querySelector('.bloom'), 700);
        room.querySelectorAll(`.daily-petal[data-group="${grown10() - 1}"]`).forEach((petal, i) => Fx.move(petal, [
            { transform: 'translateY(-5rem) rotate(200deg)', opacity: 0 }, { transform: 'none', opacity: 1 }
        ], { duration: 900, delay: 500 + i * 120, easing: 'ease-in-out' }));
        act('win', grown);
        Room.liven(run > 2);
        friends.forEach((friend, i) => Fx.hop(friend, 14 + grown * 5, 120 + i * 90));
        if (run > 2) act('streak', run);
        if (run < 5) return;
        Room.lamps().forEach((lamp, i) => Fx.swing(lamp, 14, 200 + i * 60));
        room.querySelectorAll('.daily-flaps i').forEach((flap, i) => Fx.move(flap, [
            {}, { transform: 'scaleY(.86) skewX(-6deg)' }, { transform: 'scaleY(1.03) skewX(3deg)' }, {}
        ], { duration: 900, delay: (i % 12) * 50, easing: 'ease-in-out' }));
    }
    function lost(button, right, index, lit) {
        const item = rope.querySelectorAll('li')[index];
        if (questions[index].arrange) Fx.shake(byId('daily-ask'));
        else {
            Fx.shake(button.querySelector('.daily-face'));
            Fx.hop(right.querySelector('.daily-face'), 9, 240);
            choices.querySelectorAll('.daily-maru path').forEach(path => Fx.draw(path, 380, 260));
        }
        Fx.swing(item, 10, 300);
        Fx.pop(item.querySelector('.daily-slot i'), 420);
        act('lose');
        Room.lamps().slice(0, lit).forEach((lamp, i) => Fx.puff(lamp, i * 60));
        room.querySelectorAll('.daily-friend .head').forEach((head, i) => Fx.tilt(head, i ? -7 : 7));
    }

    // ───── Mốc 7, 30, 100 ngày ─────
    function finish(streak, view) {
        Fx.nextTurn();
        run = 5;
        open(view, 'happy');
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
        tell('mile');
        Fx.wreath(prize, SUITS.flatMap(suit => suit.wreath.slice(0, 2)).map(art => bloom(art, 1.6)), prize.offsetWidth * 0.13);
        Fx.move(prize.lastElementChild, [{ transform: 'translateY(-3rem) rotateY(180deg) scale(.6)' }, { transform: 'none' }], { duration: 900, easing: Fx.SPRING });
        stamped = byId('daily-streak').offsetHeight > 0;   // điện thoại giấu ô chuỗi ngày ở màn này, để dành cho màn kết quả
        if (stamped) celebrateStreak(streak, 500);
        Fx.later(600, () => act('rain'));
        cheer();
        byId('daily-mile-title').focus({ preventScroll: true });
        toTop();
        reveal('daily-mile-next');
    }
    function cheer() {
        friends.forEach((friend, i) => [300, 900, 1500].forEach(delay => Fx.hop(friend, 26, delay + i * 80)));
        [300, 1700].forEach(delay => Fx.later(delay, () => act('win', 4)));
        Room.liven(true);
    }

    // GEM của ván vừa xong. Mỗi ngày chỉ vài ván đầu có GEM.
    function showEarned({ earned }) {
        const box = byId('daily-earned');
        if (!earned?.total) {
            box.textContent = earned ? 'Ván này chưa có câu đúng nên chưa có GEM.' : `Mỗi ngày ${GEMS.rounds} ván đầu có GEM. Ván này chơi để luyện thêm.`;
            return;
        }
        const { quick, redo, first, week, total } = earned;
        const lines = [[`${quick} lá ăn ngay`, quick * GEMS.quick], [`${redo} lá ăn lại`, redo * GEMS.redo], ['Ván đầu ngày', first], [`Tròn ${today.streak.current} ngày`, week]];
        box.innerHTML = `<strong>${bead} +${total} <small>GEM</small></strong><dl>${lines.map(([text, gems]) => (gems ? `<dt>${text}</dt><dd>+${gems}</dd>` : '')).join('')}</dl>`;
    }

    // ───── Kết quả ─────
    const GRADES = [[1, ['たいへん', 'よく', 'できました']], [0.7, ['よく', 'できました']], [0, ['がんばり', 'ました']]];
    function showDone(streak, justNow = false) {
        const missed = questions.filter(question => question.tries > 1), first = questions.length - missed.length;
        const lines = GRADES.find(([rate]) => first / questions.length >= rate)[1];
        const words = lines.map((line, i) => `<text lang="ja" x="256" y="${273 + (i - (lines.length - 1) / 2) * 54}">${line}</text>`).join('');
        const rings = `<path d="${Art.BLOOM}"/><path d="${Art.BLOOM}" stroke-width="6" transform="translate(256 256) scale(.84) translate(-256 -256)"/>`;
        byId('daily-stamp').innerHTML = `${Art.kusudama()}<svg class="daily-seal" viewBox="78 78 356 356">${rings}${words}</svg>${Art.kusudama()}`;
        byId('daily-done-title').textContent = !justNow ? `Hôm nay bạn đã xong ${today.round} ván` : eaten() === questions.length ? 'Ăn trọn mười lá' : `Ăn được ${eaten()} / ${questions.length} lá`;
        byId('daily-score').textContent = `${justNow ? 'Đúng' : 'Ván vừa rồi đúng'} ngay lần đầu ${first} / ${questions.length} câu.`
            + (justNow && today.round > 1 ? ` Đây là ván thứ ${today.round} hôm nay.` : '') + nextLevel();
        byId('daily-missed').hidden = !missed.length;
        byId('daily-words').replaceChildren(...missed.map(question => {
            const { word, reading, meaning, explanation } = question;
            const item = document.createElement('li');
            const term = document.createElement('b');
            term.lang = 'ja';
            if (!fromExam(question)) {
                term.textContent = word;
                item.append(term, ` ${[reading, meaning].filter(Boolean).join(' · ')}`);
                return item;
            }
            const sentence = document.createElement('p');
            sentence.lang = 'ja';
            write(sentence, question.prompt, question.underlines, filled(question));
            write(term, question.choices[question.answer], question.choiceUnderlines[question.answer]);
            item.append(sentence, ...(question.order ? [] : ['Đáp án: ', term, document.createElement('br')]), explanation ?? '');
            return item;
        }));
        showEarned(today.gems);
        finish(streak, 'daily-done');
        tell('again');
        toTop();
        reveal('daily-again');
        if (!justNow) return;
        Fx.stamp(byId('daily-stamp').querySelector('.daily-seal'), 200);
        Fx.move(byId('daily-done'), [{}, { transform: 'translateY(.4rem) scale(1.01,.985)' }, {}], { duration: 200, delay: 470 });
        byId('daily-stamp').querySelectorAll('.daily-ball').forEach((ball, i) => Fx.split(ball, 750 + i * 180));
        Fx.later(900, () => act('rain'));
        if (today.gems.earned) {
            Fx.pop(byId('daily-earned'), 700, 0.6);
            Fx.roll(byId('daily-balance').querySelector('b'), today.gems.balance - today.gems.earned.total, 1100);
        }
        if (!stamped) celebrateStreak(streak, 1300);
        cheer();
        byId('daily-done-title').focus({ preventScroll: true });
    }
    // Chơi tiếp: vào thẳng câu đầu của ván mới, các lá vừa ăn trên dây lật úp lại.
    async function playAgain() {
        if (busy) return;
        busy = true;
        const mine = request, button = byId('daily-again'), before = questions;
        button.textContent = 'Đang chia bài…';
        try {
            const data = await call('/next', {});
            if (mine === request) {
                receive(data);
                showQuestion();
                rope.querySelectorAll('.daily-slot').forEach((slot, i) => { if (before[i]?.solved) Fx.cover(slot, Art.face(i), 60 + i * 45); });
            }
        } catch (error) {
            if (mine === request) byId('daily-score').textContent = `${error.message} Ván mới chưa mở được.`;
        }
        button.textContent = 'Chơi ván nữa';
        busy = false;
    }

    // Nhận ván từ máy chủ rồi mở đúng màn. byUser: vừa bấm chọn cấp, nút đó biến mất nên đưa focus sang tiêu đề màn mới.
    function show(data, byUser) {
        receive(data);
        resume(byUser);
    }
    function receive(data) {
        today = data;
        questions = data.questions;
        const left = questions.map((_, i) => i).filter(i => !questions[i].closed);
        queue = [...left.filter(i => !questions[i].tries), ...left.filter(i => questions[i].tries)];
        run = 0;
        Room.dress(data.gems.placed);
        Room.hang(questions.length || 10);
        room.querySelectorAll('.daily-change').forEach(button => { button.textContent = data.chosenLevel ? 'Đổi cấp độ' : 'Chọn cấp độ'; });
    }
    function resume(byUser) {
        if (!questions.length) return showLevel();
        if (queue.length) showStart(today.streak);
        else showDone(today.streak);
        if (byUser) byId(queue.length ? 'daily-start-title' : 'daily-done-title').focus({ preventScroll: true });
    }
    async function load() {
        const mine = ++request;
        window.stopSpeaking?.();
        await window.authSession.ready;
        if (mine !== request) return;
        byId('daily-retry').hidden = true;
        if (!window.authSession.isSignedIn()) {
            today = {};
            questions = [];
            queue = [];
            Room.dress({});
            Room.hang(10);
            byId('daily-count').textContent = '';
            open('daily-guest', 'happy');
            byId('daily-streak').hidden = false;
            window.NihongoStreak.render(byId('daily-streak-body'), null, 'Đăng nhập để chuỗi ngày của bạn được lưu lại.');
            tell('meet');
            reveal('daily-login');
            return greet();
        }
        open('daily-wait');
        say('Đang tải bài hôm nay…');
        try {
            const data = await call('');
            if (mine === request) show(data);
        } catch (error) {
            if (mine !== request) return;
            say(error.message, 'error');
            byId('daily-streak').hidden = true;
            room.dataset.mood = 'sorry';
            byId('daily-retry').hidden = false;
        }
    }

    byId('daily-quiz').addEventListener('click', event => {
        const card = event.target.closest('.daily-choice, .daily-tile');
        if (card && event.timeStamp - dropped > 300) answer(card.matches('.daily-tile') ? choices.children[card.dataset.choice] : card);
    });
    byId('daily-check').addEventListener('click', event => answer(event.currentTarget));
    byId('daily-quiz').addEventListener('pointerdown', grab);
    document.addEventListener('pointermove', drag);
    document.addEventListener('pointerup', drop);
    document.addEventListener('pointercancel', drop);
    document.addEventListener('keydown', event => {
        if (byId('daily-quiz').hidden || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        if (event.target.closest('input, textarea, select, [role="dialog"], .auth-modal-overlay')) return;
        const button = /^[1-4]$/.test(event.key) && choices.children[event.key - 1];
        if (!button) return;
        answer(button);
        byId('daily-check').focus({ preventScroll: true });   // xếp đủ bốn ô thì Enter là kiểm tra; nút đang ẩn hoặc tắt thì lệnh này không làm gì
    });
    byId('daily-go').addEventListener('click', start);
    function askLevel() {
        if (busy) return;   // đang chia ván mới
        showLevel();
        byId('daily-level-title').focus({ preventScroll: true });
    }
    byId('daily-again').addEventListener('click', () => (today.chosenLevel ? playAgain() : askLevel()));
    room.querySelectorAll('.daily-change').forEach(button => button.addEventListener('click', askLevel));
    byId('daily-levels').addEventListener('click', event => {
        const button = event.target.closest('button');
        if (button) chooseLevel(button);
    });
    byId('daily-level-cancel').addEventListener('click', () => resume(true));
    byId('daily-login').addEventListener('click', () => window.openAuthModal?.(true));
    byId('daily-retry').addEventListener('click', load);
    window.addEventListener('pagehide', () => window.stopSpeaking?.());
    document.addEventListener('nihongo:auth-changed', load);
    Room.hang(10);
    load();
})();
