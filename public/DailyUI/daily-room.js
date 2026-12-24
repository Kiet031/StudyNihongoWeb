// Căn phòng dùng chung cho trang chơi (daily.js) và cửa hàng (shop.js): dựng cảnh, dây bài, quản trò và lời quản trò nói,
// bày các món người học đang dùng, gọi máy chủ. Tranh ở daily-art.js và daily-items.js, quản trò ở daily-hosts.js.
window.DailyRoom = (() => {
    const { DailyArt: Art, DailyFx: Fx, DailyItems: Items, ShopItems: Shop, HananoOrnaments: Ink } = window;
    const { HOSTS, THINGS } = window.DailyHosts;
    const byId = id => document.getElementById(id);
    const room = byId('daily-room');
    const scene = byId('daily-scene');
    const rope = byId('daily-cells');
    scene.innerHTML = Art.room();
    room.querySelectorAll('.daily-flaps').forEach((flaps, i) => { flaps.innerHTML = '<i></i>'.repeat(i === 1 ? 4 : 12); });
    const reader = byId('daily-reader');
    reader.innerHTML = '<div class="daily-lamps"></div><div class="daily-host"></div><div class="daily-say"></div><div class="daily-paws"></div>';
    const [rack, seat, bubble, hands] = reader.children;
    let placed = {};   // món đang dùng ở từng chỗ: { id của chỗ: id của món }
    let host = null;   // quản trò đang ôm lá bài
    Fx.watch();

    // Món đang dùng ở một chỗ (id của chỗ trong shop-items.js); chưa dùng món nào thì là undefined.
    const using = place => Shop.ITEMS.find(({ id }) => id === placed[place]);
    const back = () => Items.ART[using('back')?.id] ?? Art.BACK;
    // Mời quản trò vào chỗ, bày món ngoài hiên và món trên chiếu. Gọi trước hang() để dây bài dùng đúng lưng bài.
    function dress(places) {
        placed = places;
        const id = using('host')?.id ?? 'mike';
        if (host !== HOSTS[id]) {
            host = HOSTS[id];
            reader.dataset.host = id;
            rack.innerHTML = host.token.repeat(5);
            seat.innerHTML = Ink.svg('', 160, 112, host.head);
            hands.innerHTML = Ink.svg('', 160, 34, host.hands);
        }
        room.querySelectorAll('.daily-item').forEach(item => item.remove());
        for (const [place, before] of [['window', scene.querySelector('.daily-grove')], ['mat', scene]]) {
            const item = using(place);
            if (item) before.insertAdjacentHTML('afterend', `<div class="daily-item is-${place} is-${item.id}">${Items.ART[item.id]}</div>`);
        }
    }
    // Dây treo các lá úp.
    function hang(count) {
        rope.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0Q50 200 100 0"/></svg>${`<li class="daily-hang"><div class="daily-slot">${back()}</div></li>`.repeat(count)}`;
        rope.querySelectorAll('li').forEach((item, i) => { const t = (i + 0.5) / count; item.style.setProperty('--sag', (4 * t * (1 - t)).toFixed(3)); });
    }
    // line: [câu tiếng Nhật, nghĩa], dấu | trong câu là chỗ được xuống dòng. loud: khen to, bong bóng vàng.
    function speak(line, loud) {
        bubble.innerHTML = line ? `<b lang="ja">${line[0].replace('|', '<wbr>')}</b><span>${line[1]}</span>` : '';
        bubble.classList.toggle('is-loud', Boolean(loud));
        if (line) Fx.pop(bubble, 60, 0.2);
    }
    // Lời của quản trò cho một dịp (lines ở daily-hosts.js), bạn nào không có thì nói như mèo. nth: dịp có nhiều câu thì lấy câu nào.
    function tell(occasion, nth = 0, loud) {
        const lines = host.lines[occasion] ?? HOSTS.mike.lines[occasion];
        speak(Array.isArray(lines[0]) ? lines[nth % lines.length] : lines, loud);
    }
    // Lời chào, hoặc câu tục ngữ người học đang để quản trò đọc.
    function welcome() {
        const proverb = using('reader');
        if (proverb) speak([proverb.name, proverb.vi]);
        else tell('hi');
        return proverb;
    }
    // Quản trò cử động theo kiểu riêng: come, win, lose, idle, streak, rain (daily-hosts.js).
    function act(name, value) {
        if (!Fx.calm()) host[name]?.(value);
    }
    // Mảnh riêng của quản trò bung quanh một chỗ; mèo thì tung cánh hoa petals của lá trúng.
    const scatter = (box, petals, count, reach, delay) => Fx.burst(box, host.bits ?? petals, count, reach, delay, host.way);
    // Món bày trong phòng góp vui, mỗi món một kiểu.
    function liven(big) {
        if (!Fx.calm()) ['window', 'mat'].forEach(place => THINGS[using(place)?.id]?.(room.querySelector(`.daily-item.is-${place}`), big));
    }
    // Lúc người học còn đang nghĩ, vài giây quản trò lại nhúc nhích một cái.
    setInterval(() => { if (!document.hidden && room.dataset.mood === 'calm' && Math.random() < 0.6) act('idle'); }, 5200);
    async function call(path, body, method = 'POST') {
        let response;
        try {
            response = await window.fetchWithAuth(`/api/daily-exercise${path}`, body && {
                method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
            });
        } catch {
            throw new Error('Mất kết nối mạng. Kiểm tra mạng rồi thử lại.');
        }
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) throw new Error(data?.error || 'Máy chủ chưa phản hồi. Hãy thử lại.');
        return data;
    }
    return { using, back, dress, hang, speak, tell, welcome, act, scatter, liven, host: () => host, lamps: () => [...rack.children], call };
})();
