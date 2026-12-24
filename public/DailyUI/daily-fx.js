// Hiệu ứng của trang Bài tập mỗi ngày. Chỉ chạy transform và opacity, không chặn thao tác nào.
// Mọi hiệu ứng đều diễn ra trên màn hình đã ở trạng thái cuối, nên người học tắt chuyển động
// (prefers-reduced-motion) hoặc bấm sang câu mới giữa chừng vẫn thấy đủ nội dung.
window.DailyFx = (() => {
    const room = document.getElementById('daily-room');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const SPRING = 'cubic-bezier(.34,1.56,.64,1)', OUT = 'cubic-bezier(.16,1,.3,1)', SOFT = 'cubic-bezier(.35,.1,.35,1)';
    const PETAL = 'M0 10C-9 4 -8 -8 -1.6 -11L0 -8.5L1.6 -11C8 -8 9 4 0 10Z';
    const random = (from, to) => from + Math.random() * (to - from);
    const less = count => Math.round(innerWidth < 700 ? count * 0.6 : count);   // máy nhỏ vẽ ít mảnh hơn
    let turn = 0;

    const calm = () => still.matches;
    const move = (el, frames, options) => (el && !calm() ? el.animate(frames, { easing: OUT, fill: 'backwards', ...options }) : null);
    // Việc hẹn giờ bị bỏ khi người học đã sang câu khác.
    const later = (ms, run) => { const mine = turn; if (!calm()) setTimeout(() => mine === turn && run(), ms); };
    const nextTurn = () => { turn++; };

    // ───── Chuyển động có sẵn cho một phần tử ─────
    const pop = (el, delay = 0, from = 0) => move(el, [{ transform: `scale(${from})` }, { transform: 'none' }], { duration: 420, delay, easing: SPRING });
    const shake = el => move(el, [0, -8, 7, -5, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 340, easing: 'linear' });
    const slap = el => move(el, [
        { transform: 'translateY(.35rem) scale(1.05,.86)' },
        { transform: 'translateY(-.8rem) scale(.97,1.06)', offset: 0.4 },
        { transform: 'translateY(.1rem) scale(1.02,.98)', offset: 0.75 },
        { transform: 'none' }
    ], { duration: 460, easing: 'ease-out' });
    const swing = (el, deg, delay = 0) => move(el, [0, deg, -deg * 0.7, deg * 0.4, -deg * 0.2, 0].map(a => ({ transform: `rotate(${a}deg)` })), { duration: 950, delay, easing: 'ease-in-out' });
    const hop = (el, high, delay = 0) => move(el, [
        { transform: 'scale(1.05,.93)' },
        { transform: `translateY(-${high}px) scale(.97,1.05)`, offset: 0.38 },
        { transform: 'scale(1.05,.94)', offset: 0.78 },
        { transform: 'none' }
    ], { duration: 520, delay, easing: 'ease-out' });
    const tilt = (el, deg) => move(el, [0, deg, deg * 0.7, 0].map(a => ({ transform: `rotate(${a}deg)` })), { duration: 800, easing: 'ease-in-out' });
    // Nét bút tự chạy khi khoanh đáp án.
    const draw = (path, duration, delay = 0) => {
        if (calm()) return;
        path.style.strokeDasharray = 1;
        move(path, [{ strokeDashoffset: 1, opacity: 0 }, { opacity: 1, offset: 0.04 }, { strokeDashoffset: 0, opacity: 1 }], { duration, delay, easing: 'ease-in-out' });
    };
    // Con dấu nện xuống giấy.
    const stamp = (el, delay = 0) => move(el, [
        { transform: 'scale(2.3) rotate(-22deg)', opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { transform: 'scale(.92) rotate(0deg)', offset: 0.62, easing: 'ease-out' },
        { transform: 'none', opacity: 1 }
    ], { duration: 420, delay, easing: 'ease-in' });
    // Đổi chỗ: el đã nằm ở chỗ mới, cho nó bay từ khung cũ (from) sang, nổi trên các lá khác. Đang bay dở thì bay tiếp từ đúng chỗ đang thấy.
    function glide(el, from, timing) {
        el.getAnimations().forEach(run => run.cancel());
        const to = el.getBoundingClientRect(), size = from.width / to.width;
        const x = from.left + from.width / 2 - to.left - to.width / 2, y = from.top + from.height / 2 - to.top - to.height / 2;
        if (Math.hypot(x, y) < 1 && Math.abs(size - 1) < 0.05) return;
        const options = { duration: 340, easing: SOFT, ...timing };
        move(el, [{ transform: `translate(${x}px, ${y}px) scale(${size})` }, { transform: 'none' }], options);
        move(el.parentNode, [{ zIndex: 3 }, { zIndex: 3 }], options);
    }
    // Con số cũ trôi lên, số mới đẩy vào từ dưới.
    function roll(box, before, delay) {
        if (calm()) return;
        const now = document.createElement('span'), old = document.createElement('span');
        now.textContent = box.textContent;
        old.textContent = before;
        old.className = 'daily-old';
        old.setAttribute('aria-hidden', 'true');
        box.replaceChildren(now, old);
        move(now, [{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: 560, delay, easing: SPRING });
        old.animate([{ transform: 'none' }, { transform: 'translateY(-110%)' }], { duration: 380, delay, easing: 'ease-in', fill: 'both' }).onfinish = () => old.remove();
    }

    // ───── Mảnh rời bay trong phòng ─────
    function layer(html, width, height, host = room) {
        const el = document.createElement('div');
        el.className = 'daily-fx';
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = html;
        el.style.width = `${width}px`;
        el.style.height = `${height}px`;
        host.append(el);
        return el;
    }
    // art: tên màu của một cánh hoa (hoặc hình shape), hay cả tranh svg của quản trò.
    const bit = (art, size, shape = PETAL, host) => layer(art[0] === '<' ? art : `<svg viewBox="-11 -13 22 26" fill="var(--${art})" stroke="var(--hk)" stroke-width="1.8" stroke-linejoin="round"><path d="${shape}"/></svg>`, size, size * 1.2, host);
    // Mọi khung hình viết cùng một chuỗi hàm: khác chuỗi mà có scale(0) thì trình duyệt không nội suy, mảnh giấy sẽ đứng khựng.
    const at = (x, y, turn = 0, size = 1) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.round(turn)}deg) scale(${size})`;
    const drop = (el, frames, options) => { el.animate(frames, { fill: 'both', ...options }).onfinish = () => el.remove(); };

    // Cách bay của từng loại mảnh, từ mép lá bài (x0, y0) tới chỗ (x, y) rồi tan. side: 1 là bên phải, -1 là bên trái. time: ngắn nhất, dài nhất.
    const WAYS = {
        petal: { time: [1000, 1450], path: (x0, y0, x, y, side) => [   // chao xuống như hoa rụng
            { transform: at(x0, y0, 0, 0.2), easing: OUT },
            { transform: at(x, y, side * 160), offset: 0.38, easing: 'ease-in-out' },
            { transform: at(x + side * 16, y + 34, side * 230, 0.9), offset: 0.7, easing: 'ease-in' },
            { transform: at(x - side * 6, y + 86, side * 330, 0) }
        ] },
        drift: { time: [1700, 2400], path: (x0, y0, x, y, side) => [   // lơ lửng như lông chim, bông tuyết
            { transform: at(x0, y0, 0, 0.2), easing: OUT },
            { transform: at(x, y - 12, side * 34), offset: 0.24, easing: 'ease-in-out' },
            { transform: at(x - side * 24, y + 26, side * -30), offset: 0.52, easing: 'ease-in-out' },
            { transform: at(x + side * 14, y + 62, side * 26), offset: 0.8, easing: 'ease-in-out' },
            { transform: at(x - side * 4, y + 96, 0, 0) }
        ] },
        rise: { time: [1100, 1600], path: (x0, y0, x, y, side) => [   // bốc lên như lửa, bong bóng
            { transform: at(x0, y0, 0, 0.2), easing: OUT },
            { transform: at(x, y, side * -8, 1.15), offset: 0.3, easing: 'ease-in-out' },
            { transform: at(x + side * 10, y - 54, side * 9, 0.85), offset: 0.66, easing: 'ease-in-out' },
            { transform: at(x - side * 5, y - 120, 0, 0) }
        ] },
        splash: { time: [720, 1000], path: (x0, y0, x, y, side) => [   // bắn lên rồi rơi nhanh như nước
            { transform: at(x0, y0, side * 50, 0.3), easing: OUT },
            { transform: at(x, y - 44, side * 30), offset: 0.4, easing: 'ease-in' },
            { transform: at(x + side * 24, y + 96, side * -12, 0.9), offset: 0.92 },
            { transform: at(x + side * 25, y + 106, 0, 0) }
        ] },
        spin: { time: [560, 820], path: (x0, y0, x, y, side) => [   // phi thẳng, xoay tít
            { transform: at(x0, y0, 0, 0.4) },
            { transform: at(x0 + (x - x0) * 2.8, y0 + (y - y0) * 2.8, side * 1000), offset: 0.85 },
            { transform: at(x0 + (x - x0) * 3.1, y0 + (y - y0) * 3.1, side * 1180, 0) }
        ] },
        twinkle: { time: [1000, 1500], path: (x0, y0, x, y) => [   // lấp lánh tại chỗ
            { transform: at(x, y, -40, 0), easing: OUT },
            { transform: at(x, y, 0, 1.25), offset: 0.25, easing: 'ease-in-out' },
            { transform: at(x, y, 10, 0.4), offset: 0.5, easing: 'ease-in-out' },
            { transform: at(x, y, 0, 1), offset: 0.72, easing: 'ease-in' },
            { transform: at(x, y, 45, 0) }
        ] },
        bounce: { time: [1500, 2000], path: (x0, y0, x, y, side) => [   // rơi xuống, nảy hai lần rồi đứng yên
            { transform: at(x0, y0, 0, 0.3), easing: OUT },
            { transform: at(x, y - 40, side * 50), offset: 0.2, easing: 'ease-in' },
            { transform: at(x + side * 8, y + 66, side * -24), offset: 0.44, easing: OUT },
            { transform: at(x + side * 14, y + 36, side * 16), offset: 0.58, easing: 'ease-in' },
            { transform: at(x + side * 19, y + 66, side * -10), offset: 0.72, easing: OUT },
            { transform: at(x + side * 22, y + 56, side * 6), offset: 0.8, easing: 'ease-in' },
            { transform: at(x + side * 24, y + 66), offset: 0.88 },
            { transform: at(x + side * 24, y + 66, 0, 0) }
        ] }
    };
    // Mảnh nhỏ bung ra từ mép lá bài. Bay dưới đề bài và ô kết quả (z-index 1) nên không phủ lên chữ.
    function burst(box, arts, count, reach, delay = 0, way = 'petal') {
        if (calm()) return;
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2, all = less(count), { time, path } = WAYS[way];
        for (let i = 0; i < all; i++) {
            const angle = (i + random(0, 0.8)) / all * 6.283, cos = Math.cos(angle), sin = Math.sin(angle), art = arts[i % arts.length], size = art[0] === '<' ? random(17, 27) : random(11, 21);
            const edge = Math.min(box.width / 2 / Math.max(Math.abs(cos), 0.01), box.height / 2 / Math.max(Math.abs(sin), 0.01)), far = edge + reach * random(0.45, 1.05);
            const x = cx - size / 2, y = cy - size / 2, el = bit(art, size);
            el.style.zIndex = 1;
            drop(el, path(x + cos * edge, y + sin * edge, x + cos * far, y + sin * far, cos < 0 ? -1 : 1), { duration: random(...time), delay: way === 'twinkle' ? delay + random(0, 420) : delay });
        }
    }
    // Gió thổi hoa ngang phòng, bay sau các lá bài nên không che chữ.
    function gust(host, count) {
        if (calm()) return;
        const { width, height } = host.getBoundingClientRect(), high = Math.min(height, innerHeight);
        for (let i = 0; i < less(count); i++) {
            const size = random(12, 26), y = random(0, high * 0.75), x = random(-40, -40 - width * 0.35), dip = random(30, 90);
            drop(bit(['hp', 'hp2', 'pk'][i % 3], size, PETAL, host), [
                { transform: at(x, y) },
                { transform: at(width * 0.28, y + dip, 170), offset: 0.33 },
                { transform: at(width * 0.62, y + dip * 0.5, 380), offset: 0.64 },
                { transform: at(width + 60, y + random(60, 220), 620) }
            ], { duration: random(1500, 2700), delay: i * 28 });
        }
    }
    const SCRAP = 'M-6 -9H6V9H-6Z', PAPERS = ['hp', 'hy', 'hb', 'hs', 'hw', 'hr'];
    // Hết ván: giấy màu rơi khắp màn hình, hoặc mảnh riêng của quản trò. up: bay từ dưới lên, không lộn vòng.
    function confetti(count = 90, arts = PAPERS, up) {
        if (calm()) return;
        const width = innerWidth, high = innerHeight, y = [-40, high * 0.35, high * 0.7, high + 40], turn = up ? 8 : 200;
        if (up) y.reverse();
        for (let i = 0; i < less(count); i++) {
            const x = random(0, width), sway = random(30, 90), art = arts[i % arts.length];
            drop(bit(art, art[0] === '<' ? random(18, 32) : random(11, 20), i % 3 ? SCRAP : PETAL), y.map((top, step) => ({ transform: at(x + [0, sway, -sway, 0][step], top, up ? [0, turn, -turn, 0][step] : step * turn) })), { duration: random(1900, 3600), delay: random(0, 700) });
        }
    }
    // Khói nhỏ khi đèn lồng tắt.
    function puff(el, delay = 0) {
        if (calm()) return;
        const box = el.getBoundingClientRect();
        for (let i = 0; i < 3; i++) {
            const size = random(9, 15), side = i - 1, x = box.left + box.width / 2 - size / 2 + side * 7, y = box.top;
            drop(bit('hw', size, 'M-9 0A9 9 0 1 1 9 0A9 9 0 1 1 -9 0Z'), [
                { transform: at(x, y + 8, 0, 0.3) }, { transform: at(x + side * 6, y - 12), offset: 0.5 }, { transform: at(x + side * 9, y - 28, 0, 0) }
            ], { duration: 620, delay: delay + i * 50, easing: 'ease-out' });
        }
    }
    // Khói trùm lấy một chỗ, cho các bạn biết biến hình.
    function poof(box, delay = 0) {
        if (calm()) return;
        const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        for (let i = 0; i < 9; i++) {
            const angle = i / 9 * 6.283, size = random(0.3, 0.46) * box.width, x = cx - size / 2, y = cy - size * 0.6, dx = Math.cos(angle) * box.width * 0.42, dy = Math.sin(angle) * box.height * 0.42;
            const el = bit('hw', size, 'M-9 0A9 9 0 1 1 9 0A9 9 0 1 1 -9 0Z');
            el.style.zIndex = 1;
            drop(el, [
                { transform: at(x, y, 0, 0.3), easing: OUT }, { transform: at(x + dx, y + dy, 0, 1.1), offset: 0.4, easing: 'ease-in' }, { transform: at(x + dx * 1.35, y + dy * 1.35 - 18, 0, 0) }
            ], { duration: random(480, 680), delay });
        }
    }
    // Vòng sóng loang ra từ (x, y); flat dưới 1 thì dẹt như trên mặt nước.
    function ripple(x, y, size, { color = 'hk', flat = 1, delay = 0 } = {}) {
        if (calm()) return;
        const el = layer(`<svg viewBox="-20 -20 40 40" fill="none" stroke="var(--${color})" stroke-width="2.4"><ellipse rx="18" ry="${18 * flat}"/></svg>`, size, size);
        el.style.zIndex = 1;
        drop(el, [{ transform: at(x - size / 2, y - size / 2, 0, 0.2), opacity: 1 }, { transform: at(x - size / 2, y - size / 2, 0, 1.5), opacity: 0 }], { duration: 560, delay, easing: OUT });
    }
    // Chữ tượng thanh như trong truyện tranh, bật từng chữ cạnh quản trò rồi tan. Chỉ để ngắm: nghĩa của nó nằm ở cửa hàng.
    function shout(text, box, color = 'hy', delay = 120, right) {
        if (calm()) return;
        const letters = [...text], width = box.width * Math.min(0.42 + letters.length * 0.12, 1.15), high = width * 46 / (letters.length * 30 + 12);
        const el = layer(`<svg viewBox="0 0 ${letters.length * 30 + 12} 46">${letters.map((letter, i) => `<text x="${21 + i * 30}" y="${i % 2 ? 33 : 38}" transform="rotate(${i % 2 ? 7 : -8} ${21 + i * 30} 26)">${letter}</text>`).join('')}</svg>`, width, high);
        el.classList.add('daily-shout');
        el.style.setProperty('--ink', `var(--${color})`);
        const x = right ? box.right - width * 0.26 : box.left - width * 0.74, y = box.top - high * 0.1;
        drop(el, [
            { transform: at(x + 10, y + 14, 4, 0.2), opacity: 0, easing: SPRING },
            { transform: at(x, y, -9), opacity: 1, offset: 0.2 },
            { transform: at(x - 2, y - 3, -7, 1.03), opacity: 1, offset: 0.78, easing: 'ease-in' },
            { transform: at(x - 6, y - 14, -7, 0.9), opacity: 0 }
        ], { duration: 1250, delay });
        el.querySelectorAll('text').forEach((letter, i) => move(letter, [{ translate: '0 0' }, { translate: '0 -5px' }, { translate: '0 0' }], { duration: 240, delay: delay + 160 + i * 55 }));
    }
    // Một lá bay theo đường cong từ ô này sang ô khác, luồn dưới các lá bài khác (z-index -1) nên không che chữ nào.
    function fly(from, to, html, { duration = 460, delay = 0, spin = 360, tilt = 0, lift = 60 } = {}) {
        if (calm()) return;
        const el = layer(html, to.width, to.height), scale = Math.min(from.width / to.width, from.height / to.height, 3), frames = [];
        const x0 = from.left + from.width / 2 - to.width / 2, y0 = from.top + from.height / 2 - to.height / 2, x1 = (x0 + to.left) / 2, y1 = Math.min(y0, to.top) - lift;
        el.style.zIndex = -1;
        for (let i = 0; i <= 12; i++) {
            const t = i / 12, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t;
            frames.push({ transform: at(a * x0 + b * x1 + c * to.left, a * y0 + b * y1 + c * to.top, tilt + (spin - tilt) * t, scale + (1 - scale) * t) });
        }
        drop(el, frames, { duration, delay, easing: SOFT });
    }
    // Che ô bằng lưng bài đến lúc lá thắng bay tới, rồi lật.
    function cover(slot, back, delay) {
        if (calm()) return;
        const el = document.createElement('span');
        el.className = 'daily-cover';
        el.innerHTML = back;
        slot.append(el);
        el.animate([{ opacity: 1 }, { opacity: 1 }], { duration: delay }).onfinish = () => el.remove();
        move(slot, [{ transform: 'rotateY(180deg) scale(1.3)' }, { transform: 'none' }], { duration: 380, delay, fill: 'none', easing: OUT });
    }

    // ───── Đập bài ─────
    // Lá lún xuống, chiếu rung: vòng sóng loang ra và các lá bên cạnh nảy nhẹ. Chạy ngay khi bấm, không đợi máy chủ.
    function hit(button, faces) {
        if (calm()) return;
        const wave = document.createElement('span');
        wave.className = 'daily-wave';
        button.prepend(wave);
        wave.animate([{ transform: 'scale(.9)', opacity: 1 }, { transform: 'scale(1.32,1.5)', opacity: 0 }], { duration: 420, easing: OUT }).onfinish = () => wave.remove();
        const mine = faces.indexOf(button.querySelector('.daily-face'));
        faces.forEach((face, i) => {
            if (i === mine) return;
            const bounce = `translateY(-.4rem) rotate(${i < mine ? -1.6 : 1.6}deg)`;
            move(face, [{ transform: 'none' }, { transform: bounce, offset: 0.35 }, { transform: 'none' }], { duration: 260, delay: Math.abs(i - mine) * 30, easing: 'ease-out' });
        });
    }
    // Vòng hoa nở quanh lá trúng, chạy theo mép lá nên vừa với lá to lẫn lá nhỏ. Hoa nằm sau mặt lá, không che chữ.
    function wreath(host, blooms, radius) {
        const w = host.offsetWidth, h = host.offsetHeight, around = 2 * (w + h), count = Math.round(around / (radius * 1.42) / 2) * 2, start = random(0, around);
        const html = Array.from({ length: count }, (_, i) => {
            let d = (start + i / count * around) % around, x = 0, y = 0, out = 0;
            if (d < w) [x, y, out] = [d, 0, 0];
            else if ((d -= w) < h) [x, y, out] = [w, d, 90];
            else if ((d -= h) < w) [x, y, out] = [w - d, h, 180];
            else [x, y, out] = [0, h - (d - w), 270];
            const size = (radius * [1.12, 0.72, 0.96, 0.62][i % 4]).toFixed(1), turned = out + (i * 47 % 70) - 35;
            return `<i style="left:${(x / w * 100).toFixed(1)}%;top:${(y / h * 100).toFixed(1)}%;--r:${size}px;--turn:${turned}deg">${blooms[i % blooms.length]}</i>`;
        }).join('');
        host.insertAdjacentHTML('afterbegin', `<span class="daily-wreath" aria-hidden="true">${html}</span>`);
        [...host.firstElementChild.children].forEach(bloom => move(bloom, [{ transform: 'scale(0) rotate(-120deg)' }, { transform: 'none' }], { duration: 460, delay: random(40, 260), easing: SPRING }));
    }

    // Quả cầu giấy tách đôi, dải lụa xổ xuống và giấy màu rơi ra.
    function split(ball, delay) {
        if (calm()) return;
        ball.querySelectorAll('.half').forEach(half => move(half, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(0deg)', offset: 0.1 }, {}], { duration: 620, delay, easing: SPRING }));
        move(ball.querySelector('.ribbons'), [{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 520, delay: delay + 120, easing: SPRING });
        move(ball, [{ transform: 'rotate(0)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(5deg)' }, { transform: 'none' }], { duration: 260, delay: delay - 260, easing: 'ease-in-out' });
        later(delay + 60, () => {
            const box = ball.getBoundingClientRect();
            for (let i = 0; i < less(18); i++) {
                const size = random(9, 16), x = box.left + box.width / 2 + random(-0.2, 0.2) * box.width, y = box.top + box.height * 0.3, far = random(-1, 1) * box.width;
                drop(bit(PAPERS[i % 6], size, i % 2 ? SCRAP : PETAL), [
                    { transform: at(x, y, 0, 0.3), easing: OUT },
                    { transform: at(x + far * 0.7, y - random(0, 30), 180), offset: 0.25, easing: 'ease-in' },
                    { transform: at(x + far, y + random(160, 340), 560, 0.4) }
                ], { duration: random(1100, 1700) });
            }
        });
    }

    // Mắt các bạn chơi nhìn theo con trỏ hoặc nút đang được chọn.
    function watch() {
        let frame = 0;
        const look = (x, y) => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const eyes = [...room.querySelectorAll('.look')].map(el => [el, el.getBoundingClientRect()]);
                for (const [el, box] of eyes) {
                    const dx = x - box.left - box.width / 2, dy = y - box.top - box.height / 2, far = Math.hypot(dx, dy) || 1, pull = Math.min(1, far / 120);
                    el.style.transform = `translate(${(dx / far * 3.2 * pull).toFixed(1)}px, ${(dy / far * 2.6 * pull).toFixed(1)}px)`;
                }
            });
        };
        room.addEventListener('pointermove', event => look(event.clientX, event.clientY), { passive: true });
        room.addEventListener('focusin', event => { const box = event.target.getBoundingClientRect(); look(box.left + box.width / 2, box.top + box.height / 2); });
    }

    return { calm, move, pop, shake, slap, swing, hop, tilt, draw, stamp, glide, roll, later, nextTurn, random, less, layer, bit, at, drop, burst, gust, confetti, puff, poof, ripple, shout, fly, cover, hit, wreath, split, watch, SPRING };
})();
