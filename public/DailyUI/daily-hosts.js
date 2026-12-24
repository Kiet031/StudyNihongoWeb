// Quản trò: bạn ôm lá bài ở Bài tập mỗi ngày, chia bài, khen chê và treo một món mỗi khi người học đúng thêm một câu liền.
// Mèo tam thể có sẵn, các bạn khác mua ở cửa hàng (món có chỗ 'host' trong shop-items.js). Mỗi bạn một giọng nói và một kiểu hiệu ứng.
// Thêm bạn mới thì vẽ và viết lời ở đây, thiếu gì thì mượn của mèo; hình đứng trên thanh đầu trang vẽ ở Global/ornaments.js.
window.DailyHosts = (() => {
    const { DailyArt: Art, DailyFx: Fx, HananoOrnaments: Ink } = window;
    const { HEADS, at, dot, oval, path, line, cord, word, part, ring, svg, bare, arcs, laugh, catHead, catBloom } = Ink;
    const { flip, two, eyes, brows, frown, sweat, look, faces, mood } = Art;
    const { random, less, SPRING } = Fx;
    const reader = document.getElementById('daily-reader');
    const scene = document.getElementById('daily-scene');
    const rope = document.getElementById('daily-cells');

    /* ───── Mảnh nhỏ: bung ra khi ăn lá, bay trong phong cảnh, rơi lúc hết ván ───── */
    const bit = body => `<svg viewBox="-15 -15 30 30" fill="none" stroke="var(--hk)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
    const flame = (color, core) => path('M1 -13C2 -5 10 -2 10 6C10 11 6 13.5 0 13.5S-10 11 -10 6C-10 1 -5 0 -5 -6C-2 -4 0 -8 1 -13Z', color) + path('M0 -2C1 3 5 4 5 8C5 10.5 2.5 12 0 12S-5 10.5 -5 8C-5 5 -1 3 0 -2Z', core, bare);
    const foxfire = flame('hb', 'hw');   // 狐火
    const leaf = color => path('M0 12C-10 4 -9 -7 0 -13C9 -7 10 4 0 12Z', color) + line('M0 12V-6M0 5L-4 1M0 1L4 -3', 'stroke-width="1.4"');
    const feather = path('M-3 13C-8 4 -6 -8 5 -13C8 -4 6 6 -3 13Z', 'hw') + line('M-3 13Q0 2 3 -7M-1.5 6L-5 3M0 1L4 0', 'stroke-width="1.4"');
    const note = cord('M3 8V-11Q10 -9 9 -1', 'hy', 2) + oval(-1.5, 8, 5, 3.8, 'hy');
    const water = path('M0 -12C5 -4 8 0 8 5A8 8 0 0 1 -8 5C-8 0 -5 -4 0 -12Z', 'hs') + line('M-4 5Q-3.5 8 -1 9', 'stroke="var(--hw)" stroke-width="2"');
    const foam = dot(0, 0, 10, 'hs') + line('M-5 -3Q-4 -6 0 -6.5', 'stroke="var(--hw)" stroke-width="2.4"');
    const doll = path('M0 -13C7 -13 9 -8 9 -3C9 1 12 5 12 9C12 14 6 15 0 15S-12 14 -12 9C-12 5 -9 1 -9 -3C-9 -8 -7 -13 0 -13Z', 'hr') + oval(0, -4, 6.4, 6, 'hw') + dot(-2.4, -4.5, 1, 'hk', 0) + dot(2.4, -4.5, 1, 'hk', 0) +
        line('M-1.6 -1.5Q0 -.4 1.6 -1.5', 'stroke-width="1.4"') + line('M-7 8Q0 12 7 8', 'stroke="var(--hy)" stroke-width="2"');
    const twinkle = path('M0 -13Q1.8 -1.8 13 0Q1.8 1.8 0 13Q-1.8 1.8 -13 0Q-1.8 -1.8 0 -13Z', 'hy');
    const sun = ring(8, path('M-3 -10L0 -14.5L3 -10Z', 'ho')) + dot(0, 0, 7.5, 'hy');
    const star = color => path('M0 -13L3.4 -3.4L13 0L3.4 3.4L0 13L-3.4 3.4L-13 0L-3.4 -3.4Z', color) + dot(0, 0, 2.2, 'hw');   // phi tiêu 手裏剣
    const arms = ring(3, line('M0 -11V11M-3.8 -8.5L0 -5L3.8 -8.5M-3.8 8.5L0 5L3.8 8.5'));
    const snow = dot(0, 0, 8, 'hw');
    const flake = `<g stroke-width="5">${arms}</g><g stroke="var(--hw)" stroke-width="2.2">${arms}</g>`;
    const bird = path('M-14 -1L-6 -2L-7 4Z', 'wd3') + path('M-9 1C-8 -7 4 -9 9 -4C13 -1 10 8 1 8C-5 8 -9 6 -9 1Z', 'hw') + path('M-9 1C-8 -7 4 -9 9 -4Q3 -1 -9 1Z', 'wd3') + path('M10 -2L15 0L10 2Z', 'hy') + dot(6, -2.5, 1.2, 'hk', 0) + part('flap', path('M-4 -2C-6 -10 -2 -15 4 -14C5 -8 4 -4 1 -1Z', 'wd3'));

    /* ───── Món treo đếm số câu đúng liền nhau, một hàng năm cái ───── */
    // Mảnh có lớp body đổi sang màu lit khi sáng; đèn lồng của mèo thì vàng, cam rồi đỏ (daily.css).
    const token = (body, lit, hung = true) => svg('daily-lamp', 44, 62, (hung ? '<path class="cord" d="M22 -136V14"/>' : '') + body).replace('<svg', `<svg${lit ? ` style="--lit:var(--${lit})"` : ''}`);
    const lantern = token('<path class="body" d="M13 14C1 20 1 45 13 51H31C43 45 43 20 31 14Z"/><path class="rib" d="M6 23Q22 27 38 23M4.5 32.5Q22 36.5 39.5 32.5M6 42Q22 46 38 42" stroke-width="1.3"/><rect class="cap" x="11.5" y="9.5" width="21" height="5.5" rx="1.5"/><rect class="cap" x="11.5" y="50" width="21" height="5.5" rx="1.5"/>');
    const lit = (body, color, size, extra) => token(at(22, 33, `<g transform="scale(${size})">${body.replace(`fill="var(--${color})"`, 'class="body"')}</g>`), color, extra);

    /* ───── Vẽ: khung 160 x 112, mép lá bài ở y = 97. Phần dưới mép chỉ thấy khi bạn ấy nhảy lên ───── */
    const trunk = color => path('M34 104Q80 88 126 104L134 240H26Z', color);
    const pair = body => flip(part('hand', body), 160);
    const mitt = (color, claws = 'M31.5 20V28M40.5 20V28') => path('M22 2V17C22 27 28 31 36 31S50 27 50 17V2Z', color) + line(claws);
    const cross = (mx, gap, y) => two(mx, gap, (x, s) => line(`M${x + s * 5} ${y - 5}L${x - s * 4} ${y}L${x + s * 5} ${y + 5}`, 'stroke-width="3"'));   // mắt nhắm tịt
    const spiral = (x, y) => part('eye', at(x, y, dot(0, 0, 7, 'hg', 0) + line('M0 0A1.6 1.6 0 0 1 3.2 0A3.2 3.2 0 0 1 -3.2 0A4.8 4.8 0 0 1 6.4 0A6.4 6.4 0 0 1 -4 5', 'stroke-width="2"')));

    /* ───── Cử động ───── */
    const EDGE = '50% 87%', FOOT = '50% 100%', TOP = '50% 0';
    const me = () => reader.querySelector('.daily-host > svg:not(.is-copy)');
    const all = name => [...reader.querySelectorAll(`.p-${name}`)];
    const box = () => reader.querySelector('.daily-host').getBoundingClientRect();
    // frames: các thế của el, viết như transform. pivot: điểm tựa khi xoay và co giãn.
    const go = (el, frames, duration, { pivot, ...options } = {}) => Fx.move(el, frames.map(frame => ({ ...(typeof frame === 'string' ? { transform: frame } : frame), ...(pivot && { transformOrigin: pivot }) })), { duration, easing: 'ease-in-out', ...options });
    // Cho mọi mảnh cùng tên cử động; frames có thể là hàm nhận số thứ tự, step là khoảng cách giữa hai mảnh.
    const each = (name, frames, duration, { delay = 0, step = 0, ...options } = {}) => all(name).forEach((el, i) => go(el, typeof frames === 'function' ? frames(i) : frames, duration, { ...options, delay: delay + i * step }));
    const pop = (name, options) => each(name, ['scale(0)', 'none'], 420, { easing: SPRING, ...options });
    const rise = (far, duration = 320, delay = 60) => go(me(), [`translateY(${far}%)`, 'none'], duration, { delay, easing: SPRING });
    // Chữ tượng thanh bật ở bên không có bong bóng lời.
    const cry = ([text, , color], delay) => { const seat = box(), say = reader.querySelector('.daily-say').getBoundingClientRect(); Fx.shout(text, seat, color, delay, say.width && say.left < seat.left); };
    // Vòng sóng dẹt ở mép lá bài, dưới chân quản trò.
    const ripples = (count, color) => { const { left, top, width, height } = box(); for (let i = 0; i < count; i++) Fx.ripple(left + width / 2, top + height * 0.84, width * 1.25, { color, flat: 0.22, delay: i * 150 }); };

    /* ───── Chuyện xảy ra khi ăn liền từ ba lá ───── */
    const wall = () => scene.querySelector('.daily-wall');
    // Khoảng trống còn thấy, tính theo màn hình: từ dây bài (top) xuống mép trên lá bài (floor). Màn hẹp chỉ còn dải này là không bị lá bài che.
    const sky = () => { const { left, width } = scene.getBoundingClientRect(), { top, height } = box(); return { left, width, top: rope.getBoundingClientRect().top, floor: top + height * 0.87 }; };
    // Thả một tranh bay theo hàm spot(t) với t chạy từ 0 tới 1, xong thì tự mất. Bay trước dây bài và quản trò, sau bong bóng lời và lá bài nên không che chữ.
    // behind: nằm trong phong cảnh, sau cả quản trò.
    function send(art, size, spot, duration, delay, { steps = 12, behind } = {}) {
        const el = Fx.bit(art, size, undefined, behind && wall()), from = behind ? wall().getBoundingClientRect() : { left: 0, top: 0 };
        if (!behind) el.style.zIndex = 1;
        Fx.drop(el, Array.from({ length: steps + 1 }, (_, i) => { const [x, y, ...turn] = spot(i / steps); return { transform: Fx.at(x - from.left, y - from.top, ...turn) }; }), { duration, delay });
        return el;
    }
    // Đàn chim sẻ bay ngang trời, vừa bay vừa vỗ cánh.
    function flock(run) {
        const { left, width, top, floor } = sky(), count = 5 + run;
        for (let i = 0; i < count; i++) {
            const size = random(26, 40), y = top + (floor - top - size) * random(i / count, (i + 1) / count), wave = random(5, 12);
            const el = send(bit(bird), size, t => [left - 50 + (width + 100) * t, y + Math.sin(t * 9 + i) * wave], random(2000, 2900), i * 7 % count * 90);
            el.querySelector('.p-flap').animate([{ transform: 'none' }, { transform: 'scaleY(-.7)' }], { duration: 130, direction: 'alternate', iterations: Infinity });
        }
    }
    // Lốc lá: lá quay vòng quanh một tâm đang đi ngang phòng.
    function whirl(run) {
        const { left, width, top, floor } = sky(), high = floor - top;
        for (let i = 0; i < 12 + run * 3; i++) {
            const far = random(0.12, 0.44) * high, phase = random(0, 6.28), size = random(18, 30);
            send(bit(leaf(['hg', 'hy', 'ho'][i % 3])), size, t => [left - 160 + (width + 280) * t + Math.cos(phase + t * 14) * far * 1.6, top + high / 2 - size / 2 + Math.sin(phase + t * 14) * far, t * 1300], random(2100, 2700), i * 26, { steps: 24 });
        }
    }
    // Đoàn đèn lửa cáo (狐の嫁入り) lần lượt sáng dọc chân núi rồi lần lượt tắt.
    function lights(run) {
        const { left, width, top, floor } = sky(), count = less(8 + run * 2);
        for (let i = 0; i < count; i++) {
            const size = random(26, 34), x = left + (i + 0.5) / count * width - size / 2, y = floor - size * 1.3 - Math.sin(i / (count - 1) * 3.14) * (floor - top) * 0.2;
            send(bit(flame('ho', 'hy')), size, t => [x, y - t * 6 + Math.sin(t * 16) * 2, Math.sin(t * 20) * 5, Math.min(1, t * 8, (1 - t) * 6).toFixed(2)], 2100, i * 90, { steps: 20, behind: true });
        }
    }
    // Con sóng lớn chạy ngang chân trời.
    const SEA = `<svg viewBox="0 0 300 120" fill="none" stroke="var(--hk)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${path('M0 124C50 116 66 42 138 20C194 4 236 28 226 62C216 44 190 42 178 58C166 80 200 112 300 124Z', 'hs')}${line('M34 112C68 98 84 54 142 38M70 114C96 100 104 72 146 58', 'stroke="var(--hw)" stroke-width="6"')}${[[226, 62, 9], [212, 50, 8], [196, 47, 9], [182, 56, 8], [234, 78, 6]].map(([x, y, r]) => dot(x, y, r, 'hw')).join('')}</svg>`;
    function surf(run) {
        const { width, height } = wall().getBoundingClientRect(), long = Math.max(height * 1.5, width * 0.42);
        for (let i = 0; i < (run > 4 ? 3 : 2); i++) {
            const size = long * (1 - i * 0.24), high = size * 0.4, el = Fx.layer(SEA, size, high, wall());
            Fx.drop(el, Array.from({ length: 13 }, (_, k) => ({ transform: Fx.at(-size + (width + size * 1.1) * k / 12, height - high * 0.94 + Math.sin(k * 1.3) * 7) })), { duration: 2300, delay: i * 420 });
        }
    }
    // Một hàng búp bê rơi xuống mép lá bài, lắc lư rồi đứng vững (起き上がり小法師: đẩy ngã lại tự đứng dậy).
    function dolls(run) {
        const { left, width } = box(), { top, floor } = sky(), size = width * 0.34;
        [-1, -2, 1, -3, 2, 3].slice(0, run + 1).forEach((spot, i) => {
            const x = left + width / 2 - size / 2 + (Math.sign(spot) * 0.46 + spot * 0.33) * width, y = floor - size * 1.08;
            const el = send(bit(doll), size, t => (t < 0.16 ? [x, y - (1 - t / 0.16) * (floor - top)] : [x, y, t > 0.8 ? 0 : Math.sin((t - 0.16) * 26) * 34 * (0.8 - t), t > 0.94 ? 0 : 1]), 2600, i * 110, { steps: 40, behind: true });
            el.style.transformOrigin = '50% 92%';
        });
    }
    // Cầu vồng tự vẽ qua trời.
    function rainbow() {
        const { width, height } = wall().getBoundingClientRect(), size = Math.min(width * 0.92, height * 2.3);
        const el = Fx.layer(`<svg viewBox="0 0 220 112" fill="none" stroke-width="9">${['hr', 'ho', 'hy', 'hg', 'hb'].map((color, i) => `<path pathLength="1" d="M${8 + i * 8.5} 116A${102 - i * 8.5} ${102 - i * 8.5} 0 0 1 ${212 - i * 8.5} 116" stroke="var(--${color})"/>`).join('')}</svg>`, size, size * 0.51, wall());
        el.querySelectorAll('path').forEach((arc, i) => Fx.draw(arc, 700, i * 70));
        const place = Fx.at((width - size) / 2, height - size * 0.5);
        Fx.drop(el, [{ transform: place, opacity: 1 }, { transform: place, opacity: 1, offset: 0.8 }, { transform: place, opacity: 0 }], { duration: 2600 });
    }
    // Phân thân: mấy bản sao của ninja vụt ra hai bên rồi biến mất trong khói.
    function clones(run) {
        const { left, top, width, height } = box();
        (run > 4 ? [-1.9, -0.95, 0.95, 1.9] : [-0.95, 0.95]).forEach((far, i) => {
            const copy = me().cloneNode(true);
            copy.classList.add('is-copy');
            me().before(copy);
            Fx.drop(copy, [
                { transform: 'none', opacity: 0 }, { transform: `translateX(${far * 100}%)`, opacity: 1, offset: 0.2 }, { transform: `translateX(${far * 100}%) translateY(-7%)`, offset: 0.36 },
                { transform: `translateX(${far * 100}%)`, offset: 0.5 }, { transform: `translateX(${far * 100}%)`, opacity: 1, offset: 0.94 }, { transform: `translateX(${far * 100}%)`, opacity: 0 }
            ], { duration: 1250, delay: 260 + i * 70, easing: 'ease-out' });
            Fx.poof({ left: left + far * width, top, width, height: height * 0.8 }, 1380 + i * 70);
        });
    }
    // Bão tuyết thổi chéo từ phải sang trái, rơi khuất sau lá bài.
    function storm(run) {
        const { left, width, top, floor } = sky(), high = floor - top + 50;
        for (let i = 0; i < less(30 + run * 6); i++) {
            const x = left + random(0.1, 1.5) * width, wave = random(4, 12), size = random(13, 28);
            send(bit(i % 3 ? flake : snow), size, t => [x - width * 0.6 * t, top - 30 + high * t + Math.sin(t * 9 + i) * wave, i % 3 ? t * 160 : 0, t > 0.95 ? 0 : 1], random(1000, 1700), i * 40);
        }
    }

    /* ───── Các quản trò ─────
       who: tên gọi trong câu, mark: dấu trên lá bạn ấy giữ. cries: chữ tượng thanh hiện ra lúc đúng và lúc trượt, kèm nghĩa để cửa hàng giải thích và màu.
       head, hands, token: tranh. bits và way: mảnh bung ra (daily-fx.js), thiếu thì là cánh hoa của lá trúng.
       lines: lời nói theo dịp, dấu | là chỗ được xuống dòng. Bong bóng ở màn hẹp chỉ vừa hai dòng tiếng Nhật và một dòng tiếng Việt.
       come: chia bài, nhận true khi mới vào phòng. win: ăn lá, grown từ 1 tới 6. lose: trượt. idle: lúc đợi. streak: từ ba lá liền. rain: hết ván. */
    const HOSTS = {
        mike: {
            who: 'mèo', mark: 'fa-paw',
            head: trunk('hw') + catHead + mood(80, 22, 70, 86) + catBloom, hands: pair(mitt('hw')), token: lantern,
            come: first => (first ? rise(70, 460, 160) : rise(45)),
            win: grown => Fx.hop(me(), 14 + grown * 3, 40),
            idle: () => go(all('hand')[0], ['none', 'translateY(-8px)', 'none', 'translateY(-8px)', 'none'], 520),   // gõ gõ lên lá bài
            streak: run => Fx.gust(scene, run > 4 ? 34 : 6 + run * 3),
            rain: () => Fx.confetti(),
            lines: {
                hi: ['いらっしゃい！', 'Mời bạn vào!'], meet: ['はじめまして！', 'Rất vui gặp bạn!'], level: ['どれにする？', 'Cấp nào đây?'], arrange: ['ならべてね！', 'Bấm hoặc kéo!'],
                praise: [['せいかい！', 'Chính xác!'], ['やったね！', 'Được rồi!'], ['すごい！', 'Giỏi quá!'], ['そのちょうし！', 'Cứ thế nhé!'], ['おみごと！', 'Xuất sắc!'], ['さいこう！', 'Đỉnh quá!']],
                comfort: [['おしい！', 'Suýt đúng!'], ['ドンマイ！', 'Không sao đâu!'], ['もういちど！', 'Lát thử lại nhé!']],
                parting: ['つぎこそ！', 'Lần sau nhé!'],   // sai cả lần làm lại
                mile: ['おめでとう！', 'Chúc mừng bạn!'], again: ['もういっかい？', 'Ván nữa nhé?']
            }
        },

        suzume: {
            who: 'chim sẻ', mark: 'fa-feather',
            cries: { win: ['チュンチュン', 'tiếng chim sẻ hót', 'hy'], lose: ['ビクッ', 'giật mình', 'hs'] },
            head: at(21.9, -3, path('M88 78L113 88L108 98L84 94Z', 'wd3') + HEADS.suzume(((beak, open) => faces(look(eyes(57, 14, 48, 4.3, 4.9)) + beak, arcs(57, 15, 49, 3) + open, cross(57, 15, 49) + beak + sweat(96, 14)))(
                path('M49 53Q57 48 65 53Q61 61 57 62Q53 61 49 53Z', 'hy') + line('M50 54Q57 57 64 54', 'stroke-width="1.8"'), path('M51 56Q57 59 63 56Q62 67 57 68Q52 67 51 56Z', 'hr') + path('M48 54Q57 46 66 54Q61 58 57 57Q53 58 48 54Z', 'hy'))), 0, 1.02) +
                `<g class="m-happy">${at(8, 44, part('note', note), -10)}${at(137, 9, part('note', note), 12, 1.15)}</g>`,
            hands: flip(cord('M60 4V13M60 11L51 23M60 11V26M60 11L69 23', 'ho', 3.4), 160),
            token: token(dot(22, 15, 3.4, 'hw') + '<path class="body" d="M22 18C32 18 38 24 38 34S31 50 22 50S6 44 6 34S12 18 22 18Z"/>' + line('M6.5 31H37.5M6.5 36H37.5', 'stroke-width="1.5"') + dot(22, 41, 2.6, 'hk') + line('M22 42V49.5'), 'hy'),
            bits: [bit(feather), bit(note)], way: 'drift',
            flap: (times, delay) => each('wing', i => Array.from({ length: times * 2 + 1 }, (_, k) => (k % 2 ? `rotate(${i ? 46 : -46}deg)` : 'none')), times * 130, { delay, pivot: TOP }),
            come() {
                go(me(), ['translate(-46%, -120%) rotate(-24deg)', 'translate(16%, -58%) rotate(15deg)', 'translate(-5%, -14%) rotate(-7deg)', 'scale(1.1, .86)', 'none'], 620, { pivot: EDGE });
                this.flap(4);
            },
            win() {
                go(me(), ['none', 'translate(-9%, -16%) rotate(-9deg)', 'translate(-9%, 0) scale(1.07, .9)', 'translate(9%, -16%) rotate(9deg)', 'translate(9%, 0) scale(1.07, .9)', 'translate(0, -13%)', 'none'], 860, { pivot: EDGE });
                this.flap(6);
                each('note', ['translateY(20px) scale(0)', 'translateY(-6px) rotate(14deg)', 'rotate(-12deg)', 'none'], 900, { step: 160, easing: SPRING });
                cry(this.cries.win);
            },
            lose() {   // giật mình phồng lông
                go(me(), ['none', 'scale(1.2, 1.03)', 'scale(1.2, 1.03) rotate(2.5deg)', 'scale(1.2, 1.03) rotate(-2.5deg)', 'scale(1.2, 1.03) rotate(2.5deg)', 'scale(1.18, 1.03) rotate(-2deg)', 'none'], 1000, { pivot: EDGE });
                Fx.burst(box(), [bit(feather)], 6, 20, 80, 'drift');
                cry(this.cries.lose);
            },
            idle: () => go(me(), ['none', { transform: 'rotate(12deg)', offset: 0.2 }, { transform: 'rotate(12deg)', offset: 0.8 }, 'none'], 1100, { pivot: EDGE }),   // nghiêng đầu ngó
            streak: flock,
            rain: () => { Fx.confetti(60, [bit(feather), bit(note), 'hy', 'hp']); flock(6); },
            lines: {
                hi: ['こんにチュン！', 'Chào bạn, chíp!'],
                praise: [['せいかい|チュン！', 'Đúng rồi, chíp!'], ['いいかんじ|チュン！', 'Ngon lành, chíp!'], ['すごいチュン！', 'Giỏi quá, chíp!'], ['とまらない|チュン！', 'Đang đà, chíp!'], ['はばたいてる|チュン！', 'Cất cánh, chíp!'], ['そらまで|とどくチュン！', 'Tới trời, chíp!']],
                comfort: [['おしいチュン！', 'Suýt nữa, chíp!'], ['だいじょうぶ|チュン！', 'Không sao, chíp!'], ['もういちど|チュン！', 'Lát gỡ lại, chíp!']],
                parting: ['つぎは|とれるチュン！', 'Để lần sau, chíp!'], mile: ['おめでと|チュン！', 'Mừng bạn, chíp!'], again: ['もういっかい|チュン？', 'Ván nữa, chíp?']
            }
        },

        tanuki: {
            who: 'lửng chó', mark: 'fa-paw',
            cries: { win: ['ポンポコ', 'tiếng vỗ bụng của tanuki', 'ho'], lose: ['グーグー', 'ngáy khò khò', 'hb2'] },
            head: trunk('wd3') + at(4.4, 9, HEADS.tanuki(faces(
                two(62, 23, x => oval(x, 51, 7.2, 7.8, 'hw', 0)) + look(eyes(62, 23, 52, 4.4, 5.2)) + line('M62 60V63M62 63Q57 69 51 65M62 63Q67 69 73 65'),
                line('M32 53Q39 42 46 53M78 53Q85 42 92 53', 'stroke="var(--hw)" stroke-width="3.6"') + laugh(62, 61),
                line('M32 50Q39 57 46 50M78 50Q85 57 92 50', 'stroke="var(--hw)" stroke-width="3.6"') + oval(60, 67, 3.6, 3, 'hr'))), 0, 1.22) +
                `<g class="m-sorry">${part('bubble', dot(98, 78, 10, 'hs') + line('M93 75Q94 72 97 71.5', 'stroke="var(--hw)" stroke-width="2.6"'))}${part('zzz', line('M118 9H128L118 20H128', 'stroke-width="3"'))}${part('zzz', line('M135 -13H148L135 1H148', 'stroke-width="3"'))}</g>`,
            hands: pair(mitt('hc')),
            token: token('<path class="body" d="M22 12C37 22 39 40 22 54C5 40 7 22 22 12Z"/>' + line('M22 53V24M22 44L14 37M22 38L30 31', 'stroke-width="1.6"'), 'hg'),
            bits: [bit(leaf('hg')), bit(leaf('hy')), bit(leaf('ho'))],
            come(first) {   // hóa phép từ lá cây
                if (first) Fx.poof(box());
                go(me(), first ? ['scale(0) rotate(-16deg)', 'none'] : ['translateY(45%)', 'none'], 380, { delay: first ? 160 : 60, easing: SPRING, pivot: EDGE });
                each('leaf', ['translateY(-30px) rotate(-540deg)', 'none'], 620, { pivot: FOOT, easing: 'ease-out' });
            },
            win() {   // hai tay thay nhau vỗ, bụng rung theo
                const { left, top, width, height } = box();
                each('hand', ['none', 'translateY(-20px)', 'translateY(2px)', 'none', 'translateY(-20px)', 'translateY(2px)', 'none'], 760, { step: 130 });
                go(me(), ['none', 'translateY(-9%) scale(.98, 1.04)', 'scale(1.05, .94)', 'none', 'translateY(-9%) scale(.98, 1.04)', 'scale(1.05, .94)', 'none'], 860, { pivot: EDGE });
                [0.22, 0.78, 0.22, 0.78].forEach((x, i) => Fx.ripple(left + width * x, top + height * 0.9, width * 0.62, { delay: 230 + i * 170 }));
                cry(this.cries.win);
            },
            lose() {   // 狸寝入り: giả vờ ngủ cho qua chuyện
                go(me(), ['none', 'translateY(7%) rotate(5deg)', 'translateY(4%) rotate(4deg)', 'translateY(7%) rotate(5deg)', 'translateY(4%) rotate(4deg)', 'none'], 3200, { pivot: EDGE });
                each('bubble', ['scale(.2)', 'scale(1.1)', 'scale(.6)', 'scale(1.25)', 'scale(.6)', 'none'], 3200, { pivot: '0 60%' });
                each('zzz', [{ transform: 'translate(-26px, 34px) scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.35 }, { transform: 'translate(3px, -4px)', opacity: 1 }, { transform: 'none', opacity: 1 }], 1600, { step: 360 });
                cry(this.cries.lose, 300);
            },
            idle: () => each('leaf', ['none', 'rotate(24deg)', 'rotate(-20deg)', 'rotate(12deg)', 'none'], 900, { pivot: FOOT }),
            streak: whirl,
            rain: () => { Fx.confetti(70, [bit(leaf('hg')), bit(leaf('hy')), bit(leaf('ho'))]); whirl(3); },
            lines: {
                hi: ['よくきたポン！', 'Bạn tới rồi, pon!'],
                praise: [['せいかい|だポン！', 'Đúng rồi, pon!'], ['やるポン！', 'Khá lắm, pon!'], ['うでを|あげたポン！', 'Lên tay rồi, pon!'], ['ノリノリ|だポン！', 'Đang hăng, pon!'], ['はらつづみ|だポン！', 'Vỗ bụng, pon!'], ['ばけものきゅう|だポン！', 'Siêu quái, pon!']],
                comfort: [['ねたふりポン…', 'Giả ngủ, pon…'], ['みてないポン！', 'Chả thấy, pon!'], ['つぎが|あるポン！', 'Lần sau, pon!']],
                parting: ['このふだは|もらうポン！', 'Tôi lấy lá, pon!'], mile: ['おめでとう|だポン！', 'Chúc mừng, pon!'], again: ['もういっかい|やるポン？', 'Ván nữa, pon?']
            }
        },

        kitsune: {
            who: 'cáo', mark: 'fa-paw',
            cries: { win: ['ボッ', 'lửa bùng lên', 'hb'], lose: ['シュン', 'ỉu xìu, xịu mặt', 'hs'] },
            head: part('tail', path('M112 112C150 108 166 70 150 38C144 28 132 32 133 44C135 64 126 82 106 90Z', 'ho') + path('M150 38C144 28 132 32 133 44Q133.5 52 132 58Q140 53 145 59Q150 53 157 57Q156 46 150 38Z', 'hw')) + trunk('ho') +
                at(8, 8, HEADS.kitsune(faces(
                    look(two(60, 20, (x, s) => path(`M${x - s * 8.5} 50Q${x - s * 2} 39 ${x + s * 8.5} 43.5Q${x + s * 5} 54 ${x - s * 8.5} 50Z`, 'hk', bare) + dot(x + 1.6, 45.6, 1.7, 'hw', 0))) + line('M60 65V67M60 67Q55 73 50 69M60 67Q65 73 70 69'),
                    arcs(60, 20, 46, 4) + laugh(60, 64), eyes(60, 20, 48, 4.2, 5) + brows(60, 20, 42) + frown(60, 63))), 0, 1.2) +
                `<g class="m-happy">${[[4, 66, 0.9], [10, 24, 1.1], [80, 0, 0.9]].map(([x, y, s]) => at(x, y, part('fire', foxfire), 0, s)).join('')}</g>`,
            hands: pair(mitt('ho', '') + path('M22 16V17C22 27 28 31 36 31S50 27 50 17V16Q36 22 22 16Z', 'hc') + line('M31.5 22V28M40.5 22V28')),
            token: lit(foxfire, 'hb', 1.6, false),
            bits: [bit(foxfire)], way: 'rise',
            ears: (deg, duration, hold) => each('ear', i => ['none', { transform: `rotate(${i ? deg : -deg}deg)`, offset: 0.2 }, { transform: `rotate(${i ? deg : -deg}deg)`, offset: hold }, 'none'], duration, { pivot: '50% 90%', step: 60 }),
            come() {
                go(me(), ['translate(34%, 70%) rotate(12deg)', 'none'], 380, { easing: SPRING, pivot: EDGE });
                this.ears(16, 420, 0.4);
            },
            win() {   // vẫy đuôi, lửa cáo bùng quanh mình
                go(me(), ['none', 'rotate(-6deg)', 'rotate(5deg)', 'rotate(-3deg)', 'none'], 900, { pivot: EDGE });
                each('tail', ['none', 'rotate(-20deg)', 'rotate(12deg)', 'rotate(-18deg)', 'rotate(8deg)', 'none'], 1000, { pivot: '10% 96%' });
                each('fire', ['translateY(26px) scale(0)', 'translateY(-5px) scale(1.25)', 'scale(.92)', 'scale(1.1)', 'none'], 900, { step: 130, pivot: FOOT });
                cry(this.cries.win);
            },
            lose() {   // cụp tai, cụp đuôi
                this.ears(44, 2200, 0.8);
                each('tail', ['none', { transform: 'rotate(36deg)', offset: 0.2 }, { transform: 'rotate(36deg)', offset: 0.8 }, 'none'], 2200, { pivot: '10% 96%' });
                go(me(), ['none', { transform: 'translateY(6%)', offset: 0.2 }, { transform: 'translateY(6%)', offset: 0.8 }, 'none'], 2200);
                cry(this.cries.lose);
            },
            idle() { this.ears(18, 360, 0.4); each('tail', ['none', 'rotate(-12deg)', 'rotate(8deg)', 'none'], 1100, { pivot: '10% 96%' }); },
            streak: lights,
            rain: () => { Fx.confetti(46, [bit(foxfire), bit(foxfire), bit(flame('ho', 'hy'))], true); lights(5); },
            lines: {
                hi: ['ようこそコン！', 'Mời vào, kon!'],
                praise: [['せいかい|だコン！', 'Đúng rồi, kon!'], ['さえてるコン！', 'Sáng dạ, kon!'], ['ひが|ついたコン！', 'Bén lửa rồi, kon!'], ['もえてるコン！', 'Rực lửa rồi, kon!'], ['おみごと|だコン！', 'Xuất sắc, kon!'], ['かみわざ|だコン！', 'Thần sầu, kon!']],
                comfort: [['ばかされた|コン？', 'Bị cáo lừa, kon?'], ['おしいコン！', 'Suýt đúng, kon!'], ['ひはまた|ともるコン！', 'Rồi lại sáng, kon!']],
                parting: ['このふだは|あずかるコン！', 'Tôi giữ lá, kon!'], mile: ['おめでとう|コン！', 'Chúc mừng, kon!'], again: ['もういっかい|コン？', 'Ván nữa, kon?']
            }
        },

        akabeko: {
            who: 'bò đỏ', mark: 'fa-cow',
            cries: { win: ['コクコク', 'gật đầu lia lịa', 'hy'], lose: ['ブンブン', 'lắc đầu quầy quậy', 'hs'] },
            head: path('M8 240V112C4 62 34 34 80 34S156 62 152 112V240Z', 'hr') + [[24, 80, 11], [136, 74, 11]].map(([x, y, r]) => dot(x, y, r, 'hk') + `<circle cx="${x}" cy="${y}" r="${r}" stroke="var(--hw)" stroke-width="3"/>`).join('') + path('M50 40Q80 26 110 40L114 60Q80 74 46 60Z', 'hy') +
                part('head', at(28, -2, HEADS.akabeko(faces(
                    two(40, 14, x => dot(x, 45, 7, 'hw')) + look(eyes(40, 13, 46, 3.6, 4.2)) + line('M30 72Q40 79 50 72'),
                    arcs(40, 14, 46, 3) + laugh(40, 65), two(40, 14, x => dot(x, 46, 6.4, 'hw')) + eyes(40, 15, 48, 3, 3.4) + brows(40, 14, 39) + frown(40, 68))), 0, 1.3)) +
                part('doll', at(9, 84, doll, 0, 0.95)),
            hands: pair(path('M21 2H51V19H21Z', 'hr') + path('M21 18H51V26Q51 30 47 30H25Q21 30 21 26Z', 'hc') + line('M36 19V30')),
            token: lit(doll, 'hr', 1.3),
            bits: [bit(doll), 'hr', 'hw', bit(doll), 'hy'], way: 'bounce',
            come(first) {   // đầu treo trên dây nên vào phòng là gật gù
                go(me(), first ? ['translate(-90%, 0) rotate(-5deg)', 'translate(-60%, 0) rotate(5deg)', 'translate(-32%, 0) rotate(-4deg)', 'translate(-10%, 0) rotate(3deg)', 'none'] : ['translateY(45%)', 'none'], first ? 760 : 320, { pivot: EDGE, easing: first ? 'linear' : SPRING });
                each('head', ['translateY(-10px) rotate(-9deg)', 'translateY(8px) rotate(6deg)', 'translateY(-5px) rotate(-4deg)', 'translateY(3px) rotate(2deg)', 'none'], 900, { pivot: TOP });
            },
            win() {   // gật lia lịa
                each('head', ['none', 'translateY(13px)', 'translateY(-4px)', 'translateY(12px)', 'translateY(-3px)', 'translateY(9px)', 'translateY(-2px)', 'translateY(4px)', 'none'], 1200, { pivot: TOP });
                each('doll', ['none', 'translateY(-14px) rotate(-14deg)', 'rotate(16deg)', 'rotate(-10deg)', 'none'], 900, { pivot: FOOT });
                cry(this.cries.win);
            },
            lose() {   // lắc đầu, búp bê ngã rồi tự đứng dậy
                each('head', ['none', 'rotate(13deg)', 'rotate(-13deg)', 'rotate(11deg)', 'rotate(-9deg)', 'rotate(5deg)', 'none'], 1300, { pivot: TOP });
                each('doll', ['none', { transform: 'rotate(84deg)', offset: 0.2 }, { transform: 'rotate(84deg)', offset: 0.5 }, { transform: 'rotate(-34deg)', offset: 0.66 }, { transform: 'rotate(22deg)', offset: 0.78 }, { transform: 'rotate(-10deg)', offset: 0.9 }, 'none'], 2200, { pivot: '50% 94%' });
                cry(this.cries.lose);
            },
            idle: () => each('head', ['none', 'translateY(6px)', 'translateY(-2px)', 'translateY(4px)', 'none'], 1300, { pivot: TOP }),
            streak: dolls,
            rain: () => { Fx.confetti(70, [bit(doll), 'hr', 'hw', 'hy']); dolls(4); },
            lines: {
                hi: ['まってたモー！', 'Đợi bạn mãi, mô!'],
                praise: [['うんうん、|せいかい！', 'Ừ ừ, đúng rồi!'], ['そうだモー！', 'Đúng thế, mô!'], ['いいちょうし|だモー！', 'Đà tốt lắm, mô!'], ['くびが|とまらない！', 'Gật hoài luôn!'], ['モーれつ|だモー！', 'Dữ dội quá, mô!'], ['もうさいこう|だモー！', 'Quá đỉnh, mô!']],
                comfort: [['ななころび|やおき！', 'Ngã 7, dậy 8!'], ['ううん、|おしいモー！', 'Suýt đúng, mô!'], ['あせらない|モー！', 'Đừng vội, mô!']],
                parting: ['また|おきるモー！', 'Lại dậy thôi, mô!'], mile: ['おめでとう|モー！', 'Chúc mừng, mô!'], again: ['モーいっかい？', 'Ván nữa, mô?']
            }
        },

        kappa: {
            who: 'kappa', mark: 'fa-droplet',
            cries: { win: ['バシャッ', 'nước bắn tung tóe', 'hs'], lose: ['カラカラ', 'khô cong', 'hy'] },
            head: path('M12 240V124C2 82 32 54 80 54S158 82 148 124V240Z', 'hg2') + trunk('hg') + at(-0.6, 5, HEADS.kappa(faces(
                look(eyes(62, 20, 51, 5.4, 6.4)) + path('M46 60Q62 50 78 60Q76 71 62 72Q48 71 46 60Z', 'hy') + line('M47 61Q55 66 62 62Q69 66 77 61') + dot(58, 57.5, 0.9, 'hk', 0) + dot(66, 57.5, 0.9, 'hk', 0),
                arcs(62, 20, 50, 4) + path('M50 61Q62 66 74 61Q73 78 62 78Q51 78 50 61Z', 'hr') + path('M55 74Q62 69 69 74Q62 80 55 74Z', 'hp', bare) + path('M46 60Q62 48 78 60Q70 65 62 62Q54 65 46 60Z', 'hy') + dot(58, 57, 0.9, 'hk', 0) + dot(66, 57, 0.9, 'hk', 0),
                spiral(41, 51) + spiral(83, 51) + path('M46 62Q62 52 78 62Q76 71 62 72Q48 71 46 62Z', 'hy') + line('M47 63Q51 60 55 63T63 63T71 63T77 63'))) + `<g class="m-sorry">${oval(62, 21.5, 20, 5, 'hw')}${line('M50 20L55 22L52 24.5M66 18.5L69 21.5L76 21', 'stroke-width="1.6"')}</g>`, 0, 1.3) +
                `<g class="m-happy">${part('jet', cord('M80 33C79 16 70 5 58 6C51 7 48 13 50 19M80 33C81 16 90 5 102 6C109 7 112 13 110 19', 'hs', 5) + cord('M80 33V4', 'hs', 5) + at(46, 30, water, 0, 0.5) + at(114, 30, water, 0, 0.5))}</g>`,
            hands: pair(path('M20 2C20 10 17 19 14 27Q20 25 25 29Q31 33 37 29Q43 25 51 27C49 19 48 10 48 2Z', 'hg') + line('M25 28V19M37 28V19')),
            token: token(at(22, 34, `<g transform="scale(.86)"><path class="body" d="M-7 -22C-7 -28 7 -28 7 -22V18C7 26 -7 26 -7 18Z"/>${line('M-2 -16V-9M2.5 -3V4M-2 11V16', 'stroke="var(--hy)" stroke-width="2.4"')}</g>`, 12), 'hg'),
            bits: [bit(water)], way: 'splash',
            come(first) {   // trồi lên khỏi mặt nước
                go(me(), ['translateY(86%)', 'translateY(-9%)', 'translateY(3%)', 'none'], first ? 640 : 480);
                ripples(first ? 3 : 2, 'hb');
                if (first) Fx.burst(box(), [bit(water)], 9, 26, 160, 'splash');
            },
            win() {   // hụp xuống rồi phun nước từ đĩa
                go(me(), ['none', 'translateY(13%) scale(1.05, .92)', 'translateY(-14%) scale(.97, 1.05)', 'translateY(3%)', 'none'], 760, { pivot: EDGE });
                each('jet', ['scaleY(0)', 'scaleY(0)', 'scaleY(1.3)', 'scaleY(.85)', 'scaleY(1.12)', 'none'], 1000, { pivot: FOOT });
                ripples(2, 'hb');
                cry(this.cries.win);
            },
            lose() {   // đĩa cạn nước, choáng váng chìm xuống
                go(me(), ['none', { transform: 'translateY(20%) rotate(-5deg)', offset: 0.25 }, 'translateY(17%) rotate(5deg)', 'translateY(21%) rotate(-4deg)', { transform: 'translateY(17%) rotate(3deg)', offset: 0.85 }, 'none'], 2400, { pivot: EDGE });
                each('eye', ['none', 'rotate(900deg)'], 2400, { easing: 'ease-out' });
                cry(this.cries.lose);
            },
            idle: () => each('water', ['none', 'scale(.86, 1.3) rotate(4deg)', 'scale(1.06, .8) rotate(-4deg)', 'scale(.95, 1.12)', 'none'], 1000),   // nước trong đĩa sóng sánh
            streak: surf,
            rain: () => { Fx.confetti(60, [bit(foam), bit(foam), bit(water)], true); surf(5); },
            lines: {
                hi: ['いらっしゃい|カパ！', 'Mời vào, kapa!'],
                praise: [['せいかい|だカパ！', 'Đúng rồi, kapa!'], ['すいすい|だカパ！', 'Trơn tru, kapa!'], ['ながれに|のったカパ！', 'Xuôi dòng, kapa!'], ['おみごと|だカパ！', 'Xuất sắc, kapa!'], ['きゅうりを|あげるカパ！', 'Tặng dưa, kapa!'], ['おおなみ|だカパ！', 'Sóng lớn, kapa!']],
                comfort: [['かっぱの|かわながれ！', 'Kappa còn trôi!'], ['さらが|かわくカパ…', 'Cạn đĩa, kapa…'], ['ドンマイ|カパ！', 'Đừng lo, kapa!']],
                parting: ['みずに|ながすカパ！', 'Cho qua, kapa!'], mile: ['おめでとう|カパ！', 'Mừng quá, kapa!'], again: ['もうひと|およぎカパ？', 'Bơi nữa, kapa?']
            }
        },

        teru: {
            who: 'búp bê cầu nắng', mark: 'fa-cloud-rain',
            cries: { win: ['ピカーッ', 'sáng lóa', 'hy'], lose: ['ザーザー', 'mưa rơi ào ào', 'hb'] },
            head: `<g class="m-happy">${at(80, 50, part('sun', ring(12, path('M-6.5 -51L0 -62L6.5 -51Z', 'ho')) + dot(0, 0, 47, 'hy')))}</g>` + line('M80 18V-170') + path('M58 86C52 118 34 146 12 168C30 176 40 164 80 172S136 176 148 168C126 146 108 118 102 86Z', 'hw') + line('M62 104C58 124 50 140 40 152M98 104C102 124 110 140 120 152', 'stroke-width="1.8"') +
                cord('M58 86Q80 98 102 86', 'hr', 6) + path('M80 92C66 83 58 96 66 103C72 106 77 100 80 92C83 100 88 106 94 103C102 96 94 83 80 92Z', 'hr') +
                at(17.6, -5, HEADS.teru(faces(look(eyes(52, 13, 46, 3.9, 5.2)) + line('M45 57Q52 63 59 57'), arcs(52, 13, 48, 3) + laugh(52, 51), eyes(52, 13, 47, 3.7, 4.8) + brows(52, 13, 42) + frown(52, 55) + sweat(33, 50) + sweat(71, 50))), 0, 1.2) +
                `<g class="m-sorry">${part('cloud', path('M34 31C24 31 20 17 32 14C32 1 52 -3 58 6C66 -7 90 -7 95 6C104 -1 122 5 121 16C134 17 134 31 122 31Z', 'hb2'))}${[[22, 40], [138, 36], [10, 74], [150, 72]].map(([x, y]) => at(x, y, part('rain', water), 0, 0.7)).join('')}</g>`,
            hands: pair(path('M14 2C15 14 18 23 24 31Q29 24 34 29Q39 32 42 25Q48 16 50 2Z', 'hw') + line('M26 6Q27 14 25 22M38 6Q39 13 38 20', 'stroke-width="1.6"')),
            token: lit(sun, 'hy', 1.45),
            bits: [bit(twinkle)], way: 'twinkle',
            come() {   // thả xuống trên sợi dây rồi đung đưa
                go(me(), ['translateY(-130%)', 'translateY(9%) rotate(5deg)', 'translateY(-4%) rotate(-5deg)', 'rotate(3deg)', 'none'], 720, { pivot: '50% -60%' });
            },
            win() {   // xoay tròn, mặt trời ló ra sau lưng
                go(me(), ['none', 'scaleX(-1)', 'none', 'scaleX(-1)', 'none'], 760, { easing: 'ease-out' });
                each('sun', ['scale(.3) rotate(-120deg)', 'none'], 820, { easing: SPRING });
                cry(this.cries.win);
            },
            lose() {   // mây đen kéo tới, mưa trút xuống
                const { left, top, width, height } = box();
                each('cloud', ['translateY(-50px) scale(.3)', 'none'], 420, { easing: SPRING });
                each('rain', [{ transform: 'translateY(-34px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 380, { delay: 200, step: 90 });
                for (let i = 0; i < less(26); i++) {
                    const x = left - width * 0.1 + random(0, 1.2) * width, size = random(8, 14);
                    send(bit(water), size, t => [x - t * 8, top + height * (0.05 + t * 0.8), 6, t > 0.9 ? 0 : 1], random(380, 560), 260 + i * 46);
                }
                go(me(), ['none', { transform: 'translateY(5%) rotate(3deg)', offset: 0.2 }, 'translateY(5%) rotate(-3deg)', { transform: 'translateY(5%) rotate(2deg)', offset: 0.8 }, 'none'], 1900, { pivot: '50% -60%' });
                cry(this.cries.lose, 200);
            },
            idle: () => go(me(), ['none', 'rotate(5deg)', 'rotate(-4deg)', 'rotate(2deg)', 'none'], 2000, { pivot: '50% -60%' }),   // gió đưa
            streak: rainbow,
            rain: () => { Fx.confetti(64, [bit(twinkle), bit(sun), 'hs', 'hy']); rainbow(); },
            lines: {
                hi: ['いいてんき|だね！', 'Trời đẹp nhỉ!'],
                praise: [['はれ！', 'Nắng lên rồi!'], ['ひがさしたよ！', 'Có nắng rồi!'], ['にじがでたよ！', 'Có cầu vồng!'], ['ぽかぽかだね！', 'Ấm áp quá!'], ['かいせいだ！', 'Trời trong vắt!'], ['にほんばれ！', 'Trời quang đãng!']],
                comfort: [['あめのちはれ！', 'Mưa rồi sẽ nắng!'], ['にわかあめ|だよ！', 'Mưa rào thôi!'], ['くもってきた…', 'Mây kéo tới rồi…']],
                parting: ['あしたは|はれるよ！', 'Mai sẽ nắng!'], mile: ['はれて|おめでとう！', 'Chúc mừng nhé!'], again: ['もういっかい、|はれる？', 'Nắng ván nữa?']
            }
        },

        ninja: {
            who: 'ninja', mark: 'fa-user-ninja',
            cries: { win: ['シュッ', 'lướt vút qua', 'hw'], lose: ['ドロン', 'biến mất trong khói', 'hw'] },
            head: part('me', trunk('ha') + at(5.6, 7, HEADS.ninja(faces(look(eyes(62, 19, 55.5, 4.6, 5.6)) + line('M32 45L51 48.5M92 45L73 48.5', 'stroke-width="3.4"'), arcs(62, 19, 56, 4), cross(62, 19, 55) + sweat(112, 60))), 0, 1.2) + path('M36 94Q80 120 124 94L130 110Q80 136 30 110Z', 'hr')) +
                part('log', path('M46 240V26C46 14 114 14 114 26V240Z', 'ho') + oval(80, 24, 34, 11, 'wd3') + `<g stroke-width="1.5">${oval(80, 24, 23, 7, 'wd3')}${oval(80, 24, 11, 3.4, 'wd3')}</g>` + line('M54 48V76M106 44V62M108 74V92', 'stroke-width="1.8"') + path('M62 40H98V104H62Z', 'hw') + word(80, 57, 'ハ', 18) + word(80, 75, 'ズ', 18) + word(80, 93, 'レ', 18)),
            hands: pair(path('M20 11H52V22C52 28 45 28 44.5 23.5C44 29 37 29 36 24.5C35.5 29 28 29 27.5 23.5C27 28 20 28 20 22Z', 'hp2') + path('M18 1H54V13Q36 18 18 13Z', 'ha')),
            token: lit(star('hr'), 'hr', 1.5),
            bits: [bit(star('hs')), bit(star('hc'))], way: 'spin',
            // Lao từ ngoài vào, kéo theo mấy bóng mờ.
            come() {
                const body = me();
                go(body, ['translateX(-240%) skewX(26deg)', 'translateX(14%) skewX(-12deg)', 'none'], 320, { easing: 'ease-out' });
                [50, 100, 150].forEach((delay, i) => {
                    const copy = body.cloneNode(true);
                    copy.classList.add('is-copy');
                    body.before(copy);
                    Fx.drop(copy, [{ transform: 'translateX(-240%) skewX(26deg)', opacity: 0.5 - i * 0.12 }, { transform: 'none', opacity: 0 }], { duration: 320, delay, easing: 'ease-out' });
                });
            },
            win() {   // nhảy vút lên, chém hai nhát
                const { left, top, width, height } = box();
                go(me(), ['none', 'translateY(20%) scale(1.1, .8)', 'translateY(-36%) scale(.92, 1.12)', 'translateY(6%) scale(1.06, .9)', 'none'], 560, { pivot: EDGE });
                each('tail', ['none', 'rotate(-26deg)', 'rotate(18deg)', 'rotate(-10deg)', 'none'], 700, { pivot: '0 50%' });
                [[-32, 120], [28, 240]].forEach(([deg, delay]) => {
                    const size = width * 1.7, el = Fx.layer(`<svg viewBox="0 0 200 20"><path d="M0 10Q100 -2 200 10Q100 14 0 10Z" fill="var(--hw)" stroke="var(--hk)" stroke-width="2"/></svg>`, size, size / 10), x = left + width / 2 - size / 2, y = top + height * 0.4;
                    el.style.zIndex = 1;
                    Fx.drop(el, [{ transform: `translate(${x}px, ${y}px) rotate(${deg}deg) scaleX(0)`, opacity: 1 }, { transform: `translate(${x}px, ${y}px) rotate(${deg}deg) scaleX(1)`, opacity: 1, offset: 0.4 }, { transform: `translate(${x}px, ${y}px) rotate(${deg}deg) scaleX(1)`, opacity: 0 }], { duration: 380, delay, easing: 'ease-out' });
                });
                cry(this.cries.win);
            },
            lose() {   // 変わり身の術: biến mất trong khói, để lại khúc gỗ ghi ハズレ (trật rồi)
                const gone = [{ opacity: 1 }, { opacity: 1, offset: 0.98 }, { opacity: 0 }];
                each('me', gone, 420);
                each('hand', gone, 420);
                go(me(), ['none', 'translateX(-4%)', 'translateX(4%)', 'translateX(-3%)', 'none'], 380);
                Fx.poof(box(), 340);
                each('log', [{ transform: 'translateY(30px) scale(.7)', opacity: 0 }, { transform: 'translateY(-14px) rotate(-7deg)', opacity: 1, offset: 0.4 }, { transform: 'rotate(6deg)', opacity: 1, offset: 0.65 }, { transform: 'rotate(-3deg)', opacity: 1, offset: 0.82 }, { transform: 'none', opacity: 1 }], 720, { delay: 420, pivot: FOOT });
                cry(this.cries.lose, 340);
            },
            idle: () => each('tail', ['none', 'rotate(-18deg)', 'rotate(14deg)', 'rotate(-10deg)', 'none'], 1000, { pivot: '0 50%' }),   // khăn bay trong gió
            streak: clones,
            rain: () => { Fx.confetti(56, [bit(star('hc')), 'hr', 'ha', bit(star('hs'))]); clones(5); },
            lines: {
                hi: ['まっていた|でござる！', 'Đợi bạn đã lâu!'],
                praise: [['せいかい|でござる！', 'Đúng, bái phục!'], ['はやわざ|でござる！', 'Nhanh như chớp!'], ['ぶんしんの|じゅつ！', 'Phân thân!'], ['おみごと|でござる！', 'Tuyệt chiêu!'], ['むてき|でござる！', 'Vô địch rồi!'], ['まさに|たつじん！', 'Đúng là cao thủ!']],
                comfort: [['かわりみの|じゅつ！', 'Thuật thế thân!'], ['ふかく|でござる…', 'Sơ suất rồi…'], ['しゅぎょう|あるのみ！', 'Phải khổ luyện!']],
                parting: ['このふだは|あずかる！', 'Xin giữ lá này!'], mile: ['めでたい|でござる！', 'Thật đáng mừng!'], again: ['もういっかい|でござるか？', 'Ván nữa chăng?']
            }
        },

        yuki: {
            who: 'người tuyết', mark: 'fa-snowman',
            cries: { win: ['キラキラ', 'lấp lánh', 'hs'], lose: ['ポタポタ', 'nước nhỏ tong tong', 'hs'] },
            head: part('body', dot(80, 158, 62, 'hw') + path('M44 92Q80 114 116 92L122 106Q80 130 38 106Z', 'hr')) + at(5, -2, HEADS.yuki(faces(
                look(eyes(60, 12, 49, 3.9, 4.8)) + [[48, 66], [53.5, 69.5], [60, 71], [66.5, 69.5], [72, 66]].map(([x, y]) => dot(x, y, 1.8, 'hk', 0)).join(''),
                arcs(60, 13, 51, 3) + laugh(60, 63), eyes(60, 12, 50, 3.7, 4.5) + brows(60, 12, 45) + frown(60, 65))), 0, 1.25) +
                `<g class="m-happy">${[[8, 60, 0.8], [14, 18, 1.1], [141, 32, 1]].map(([x, y, s]) => at(x, y, part('flake', flake), 0, s)).join('')}</g><g class="m-sorry">${[[34, 86, 0.8], [126, 82, 0.9], [44, 40, 0.7]].map(([x, y, s]) => at(x, y, part('melt', water), 0, s)).join('')}</g>`,
            hands: pair(path('M23 6V19C23 27 28 31 34 31C40 31 44 28 45 23C49 28 56 26 56 19C56 13 51 11 49 6Z', 'hr') + path('M20 1H52V9H20Z', 'hw') + line('M28 1.5V8.5M36 1.5V8.5M44 1.5V8.5', 'stroke-width="1.6"')),
            token: token(dot(22, 14, 3.2, 'hy') + '<circle class="body" cx="22" cy="34" r="18"/>' + at(22, 34, `<g stroke="var(--hw)" stroke-width="2.4">${arms}</g>`), 'hb'),
            bits: [bit(flake), bit(flake), bit(snow)], way: 'drift',
            come(first) {   // lăn vào như quả cầu tuyết, rồi mũ mới rơi xuống
                go(me(), first ? ['translateX(200%) rotate(720deg)', 'none'] : ['translateY(45%)', 'none'], first ? 640 : 320, { delay: first ? 0 : 60, easing: first ? 'ease-out' : SPRING });
                if (first) each('body', [{ opacity: 0 }, { opacity: 0, offset: 0.99 }, { opacity: 1 }], 640);
                each('hat', [{ transform: 'translateY(-60px) rotate(40deg)', opacity: 0 }, { transform: 'translateY(-40px) rotate(26deg)', opacity: 1, offset: 0.3 }, { transform: 'translateY(3px) rotate(-8deg)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], 420, { delay: first ? 560 : 120, easing: 'ease-in' });
            },
            win() {   // mũ nảy lên, bông tuyết nở
                go(me(), ['none', 'scale(1.09, .88)', 'translateY(-9%) scale(.96, 1.06)', 'scale(1.04, .95)', 'none'], 720, { pivot: EDGE });
                each('hat', ['none', 'translateY(6px)', 'translateY(-34px) rotate(26deg)', 'translateY(-26px) rotate(-18deg)', 'none'], 860, { pivot: FOOT });
                each('flake', ['scale(0) rotate(-200deg)', 'none'], 640, { step: 120, easing: SPRING });
                cry(this.cries.win);
            },
            lose() {   // chảy ra một chút rồi đông lại
                go(me(), ['none', { transform: 'scale(1.2, .7)', offset: 0.35 }, { transform: 'scale(1.18, .73)', offset: 0.7 }, 'none'], 2100, { pivot: EDGE });
                each('hat', ['none', { transform: 'rotate(18deg)', offset: 0.35 }, { transform: 'rotate(18deg)', offset: 0.7 }, 'none'], 2100, { pivot: FOOT });
                each('melt', [{ transform: 'translateY(-16px) scale(0)', opacity: 1 }, { transform: 'none', opacity: 1, offset: 0.4 }, { transform: 'translateY(16px)', opacity: 0, offset: 0.8 }, { transform: 'none', opacity: 1 }], 1700, { step: 200 });
                cry(this.cries.lose);
            },
            idle: () => each('hat', ['none', 'rotate(-14deg)', 'rotate(6deg)', 'none'], 900, { pivot: FOOT }),
            streak: storm,
            rain: () => { Fx.confetti(100, [bit(flake), bit(snow), bit(flake)]); cry(['しんしん', '', 'hs'], 500); },
            lines: {
                hi: ['ゆきみに|きたの？', 'Ngắm tuyết à?'],
                praise: [['せいかい、|ひんやり！', 'Đúng, mát lạnh!'], ['きらきらだね！', 'Lấp lánh quá!'], ['ふぶきみたい！', 'Như bão tuyết!'], ['つもって|きたよ！', 'Tuyết dày rồi!'], ['まっしろ、|かんぺき！', 'Trắng tinh tươm!'], ['とけちゃうほど|すごい！', 'Giỏi tan chảy!']],
                comfort: [['とけちゃう…', 'Tôi tan mất…'], ['すべったね！', 'Trượt chân rồi!'], ['またつもるよ！', 'Tuyết lại rơi mà!']],
                parting: ['はるまで|あずかるね！', 'Giữ tới xuân!'], mile: ['ゆきのはな、|どうぞ！', 'Tặng hoa tuyết!'], again: ['もういっかい、|ころがる？', 'Lăn ván nữa?']
            }
        }
    };

    /* ───── Món bày trong phòng cũng góp vui, mỗi món một kiểu. big: đang ăn liền nhiều lá ───── */
    const koban = bit(oval(0, 0, 8.5, 13, 'hy') + line('M-4 -6H4M-4 -2H4M0 3V9', 'stroke="var(--ho)" stroke-width="1.8"'));
    const THINGS = {
        furin(el, big) {
            go(el, ['none', 'rotate(13deg)', 'rotate(-10deg)', 'rotate(7deg)', 'rotate(-4deg)', 'none'], 1500, { pivot: TOP });
            const { left, top, width, height } = el.getBoundingClientRect();
            for (let i = 0; i < (big ? 3 : 1); i++) Fx.ripple(left + width / 2, top + height * 0.3, width * 1.7, { color: 'hb', delay: 150 + i * 260 });
        },
        koinobori: (el, big) => go(el, ['none', 'skewY(-9deg) scaleX(1.05)', 'skewY(7deg) scaleX(.96)', 'skewY(-7deg) scaleX(1.04)', 'skewY(4deg)', 'none'], big ? 1200 : 1800, { pivot: '6% 50%' }),
        maneki(el, big) {
            go(el.querySelector('.p-arm'), ['none', 'rotate(-26deg)', 'rotate(6deg)', 'rotate(-26deg)', 'rotate(6deg)', 'none'], 1300, { pivot: '70% 100%' });
            if (big) Fx.burst(el.getBoundingClientRect(), [koban], 10, 18, 260, 'splash');
        }
    };
    return { HOSTS, THINGS };
})();
