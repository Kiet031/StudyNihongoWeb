// Cửa hàng GEM và kho đồ (/api/daily-exercise/shop). Phần sau dấu # của địa chỉ chọn màn: #hang hoặc #hang-<chỗ> là cửa hàng,
// #<id món> là xem một món trước khi mua, #kho hoặc #kho-<chỗ> là kho đồ.
// Món đang xem thử hay đang dùng đều được bày ra thật: trong căn phòng quanh tủ (daily-room.js), trên thanh đầu trang và khắp trang (global-utils.js).
(() => {
    const byId = id => document.getElementById(id);
    const { GEMS, PLACES, ITEMS } = window.ShopItems;
    const { ART, ORIGINAL, bead } = window.DailyItems;
    const { HOSTS } = window.DailyHosts;
    const Room = window.DailyRoom;
    const Fx = window.DailyFx;
    const room = byId('daily-room');
    const main = room.parentElement;
    const status = byId('shop-status');
    const slots = byId('shop-slots');
    const choices = byId('shop-choices');
    const VIEWS = ['hang', 'item', 'kho'];
    const GUEST = { balance: 0, owned: [], placed: {}, charms: 0, streak: null };
    // Xem bùa thì bảng chuỗi hiện một tuần mẫu, để thấy ngày lỡ được bùa che trông ra sao.
    const SAMPLE = { current: 3, week: [{ done: true }, { done: true }, { saved: true }, { done: true, today: true }, {}, {}, {}] };
    let mine = null;       // của người học, như máy chủ trả về: balance, owned, placed, charms (số bùa đã mua từ trước tới nay), streak. null khi chưa tải xong
    let bought = null;     // món vừa mua: màn kho báo tin và bày món đó ra
    let busy = false;
    let request = 0;
    let saving = Promise.resolve();   // các lần đổi món, gửi lần lượt để máy chủ giữ đúng lần cuối
    let changes = 0;
    let listTop = 0;       // cửa hàng cuộn tới đâu trước khi xem một món

    const signedIn = () => window.authSession.isSignedIn();
    const placeOf = id => PLACES.find(place => place.id === id);
    const homeOf = item => placeOf(item.places[0]);   // ngăn tủ của món
    const held = () => mine.streak?.charms ?? 0;   // bùa còn giữ
    const full = item => (item.hold ? held() >= item.hold : mine.owned.includes(item.id));   // không mua thêm được nữa
    const kind = ({ learn }) => `<span class="shop-kind${learn ? ' is-learn' : ''}">${learn ? 'Giúp việc học' : 'Trang trí'}</span>`;
    const inUse = ({ id }) => (['header', 'window', 'mat'].includes(id) ? 'Đang bày' : 'Đang dùng');
    // Món đang dùng ở từng chỗ nếu đặt món id vào các chỗ places; id là null thì các chỗ đó như ban đầu.
    const placedWith = (places, id) => ({ ...mine.placed, ...Object.fromEntries(places.map(place => [place, id])) });
    // Mẫu giấy nền: đúng hoa văn và cỡ nét như ở mọi trang.
    const paper = (id, text = '') => `<span class="shop-paper" data-paper="${id}">${text}</span>`;
    const artAt = (place, id) => (place === 'paper' ? paper(id ?? 'plain') : ART[id] ?? ORIGINAL[place]);
    const setCurrent = (link, on) => (on ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current'));

    function say(message, isError) {
        status.textContent = message;
        status.classList.toggle('is-error', Boolean(isError));
    }
    // Trạng thái mới từ máy chủ: các trang khác của web dùng theo.
    function keep(state) {
        mine = state;
        if (signedIn()) window.hananoDecor.save(state.placed);
    }
    // Bày món ra ở trang này, chưa lưu gì.
    function furnish(placed) {
        Room.dress(placed);
        Room.hang(10);
        const { paper, header, air } = placed;
        window.hananoDecor.show({ ...window.hananoDecor.get(), paper, header, air });
    }
    // Món vừa đổi nhúc nhích một nhịp để thấy nó nằm ở đâu.
    function show(place) {
        if (place.id === 'back') byId('daily-cells').querySelectorAll('.daily-slot').forEach((slot, i) => Fx.move(slot, [{ transform: 'rotateY(180deg)' }, { transform: 'none' }], { duration: 420, delay: i * 35 }));
        const ornament = place.id === 'header' && document.querySelector('.header-ornament');
        if (ornament) {
            ornament.classList.remove('is-moving');
            ornament.getBoundingClientRect();   // để cử động chạy lại từ đầu
            ornament.classList.add('is-moving');
        }
        if (place.id === 'host') Room.act('come', true);
        if (['window', 'mat'].includes(place.id)) Room.liven(true);
        if (place.id === 'air') window.dispatchEvent(new Event('hanano-gust'));
        if (place.id === 'streak') Fx.pop(room.querySelector('.streak-day.is-saved b, .streak-charms'), 80);
    }
    // Tục ngữ đọc cả câu có kanji cho đúng ngữ điệu; tên món thì đọc theo kana vì có chữ nhiều cách đọc.
    const LISTEN = '<button class="daily-button shop-listen" type="button"><i class="fa-solid fa-volume-high" aria-hidden="true"></i> Nghe</button>';
    const listen = (box, item) => box.querySelector('.shop-listen').addEventListener('click', () => window.speakText(item.places[0] === 'reader' ? item.name : item.reading, 'ja-JP'));

    // Xem thử quản trò lúc chơi: đúng một câu, đúng liền năm câu, sai, hết ván.
    const TRY = `<div class="shop-try" role="group" aria-label="Xem thử lúc làm bài"><p aria-hidden="true">Xem thử lúc làm bài</p>${[['win', 'Khi đúng'], ['streak', '5 câu liền'], ['lose', 'Khi sai'], ['rain', 'Hết ván']].map(([act, name]) => `<button class="daily-button" type="button" value="${act}">${name}</button>`).join('')}</div>`;
    let turns = 0;   // số lần đã bấm xem thử, để mỗi lần nghe một câu khác
    function tryOut(act) {
        const run = act === 'streak' ? 5 : act === 'win' ? 1 : 0;
        byId('daily-reader').scrollIntoView({ block: 'nearest' });
        room.dataset.mood = act === 'lose' ? 'sorry' : 'happy';
        Room.lamps().forEach((lamp, i) => lamp.classList.toggle('is-lit', i < run));
        if (run) {
            Room.tell('praise', run > 1 ? 4 + turns++ % 2 : turns++ % 4, run > 1);
            Room.scatter(room.querySelector('.daily-host').getBoundingClientRect(), ['hp', 'hp2', 'hw'], 12 + run * 3, 50 + run * 12);
            Room.act('win', run);
            Room.liven(run > 1);
        } else Room.tell(act === 'lose' ? 'comfort' : 'again', turns++);
        if (act !== 'win') Room.act(act, run);
    }
    // Thử xong thì quản trò về nét mặt lúc đứng quầy.
    function rest() {
        room.dataset.mood = 'happy';
        Room.lamps().forEach(lamp => lamp.classList.remove('is-lit'));
    }

    // Cách chơi với hiệu ứng bay, hoặc vì sao nó đang không bay.
    function playAir(box, { touch }) {
        const off = !window.hananoAir.on();
        box.innerHTML = Fx.calm() ? '<p>Máy của bạn đang bật giảm chuyển động nên hiệu ứng này không bay.</p>'
            : `<p>${off ? 'Bạn đang tắt hiệu ứng ở Cài đặt.' : `<b>Thử ngay trên trang này.</b> ${touch}`}</p><button class="daily-button" type="button">${off ? 'Bật lại' : 'Thổi gió'}</button>`;
        box.querySelector('button')?.addEventListener('click', () => {
            if (!off) return window.dispatchEvent(new Event('hanano-gust'));
            window.hananoAir.set('true');
            playAir(box, { touch });
            box.querySelector('button').focus();
        });
    }

    // ───── Cửa hàng: mỗi loại món một ngăn tủ ─────
    function good(item) {
        const own = full(item), used = item.places.some(place => mine.placed[place] === item.id);
        const tag = !own ? `${bead} ${item.price}<span class="ds-visually-hidden"> GEM.</span>` : item.hold ? `Giữ đủ ${item.hold}` : used ? inUse(homeOf(item)) : 'Đã có';
        return `<a class="shop-good" href="#${item.id}"><span class="shop-art">${ART[item.id]}</span>`
            + `<span class="shop-tag${own ? ' is-own' : signedIn() && mine.balance < item.price ? ' is-short' : ''}">${tag}</span>`
            + `<span class="shop-name"><b lang="ja">${item.name}</b> <span>${item.vi}</span></span></a>`;
    }
    function showList() {
        const group = learn => `<section class="shop-group"><h2>${kind({ learn })}</h2><div class="shop-row">${PLACES.filter(place => Boolean(place.learn) === learn && ITEMS.some(item => homeOf(item) === place)).map(place => {
            const { name, use, note = '' } = place.shelf ?? place;
            return `<section class="shop-place is-${place.id}"><div class="shop-sign"><h3>${name}</h3><p>${use} ${note}</p></div><div class="shop-goods">${ITEMS.filter(item => homeOf(item) === place).map(good).join('')}</div></section>`;
        }).join('')}</div></section>`;
        const ways = [['Câu đúng ngay lần đầu', GEMS.quick], ['Câu đúng khi làm lại', GEMS.redo], ['Xong ván đầu trong ngày', GEMS.first], ['Chuỗi tròn 7, 14, 21… ngày', GEMS.week]];
        byId('shop-hang').innerHTML = `${group(true)}${group(false)}<section class="shop-earn"><h2>Kiếm GEM</h2>
            <dl>${ways.map(([way, gems]) => `<dt>${way}</dt><dd>${bead} ${gems}</dd>`).join('')}</dl>
            <p>Mỗi ngày ${GEMS.rounds} ván đầu có GEM.</p><a class="daily-button" href="daily.html">Làm bài</a></section>`;
        Room.tell('hi');
    }

    // ───── Xem một món trước khi mua: món được bày thử vào đúng các chỗ của nó ─────
    function showItem(item) {
        const places = item.places.map(placeOf), own = full(item), left = mine.balance - item.price;
        function swap(place) {
            if (item.hold) return `Đang giữ ${held()} / ${item.hold} bùa.`;
            const now = Room.using(place.id), before = now?.vi ?? place.original;
            return now === item ? `${inUse(place)} rồi.` : before ? `Thay cho “${before}”.` : 'Chỗ này đang để trống.';
        }
        const several = item.words.length > 1, { cries } = item.act ? HOSTS[item.id] : {};
        const cards = own || (item.hold && mine.charms) ? 'đã có trong bộ thẻ “Đồ trong phòng”.' : 'sẽ vào bộ thẻ “Đồ trong phòng” để bạn ôn.';
        const button = !signedIn() ? '<button class="daily-button daily-button-go" id="shop-login" type="button">Đăng nhập để mua</button>'
            : own ? `<a class="daily-button daily-button-primary" href="#kho-${item.places[0]}">Xem trong kho</a>`
                : `<button class="daily-button daily-button-go" id="shop-buy" type="button"${left < 0 ? ' disabled' : ''}>Mua ${bead} ${item.price}<span class="ds-visually-hidden"> GEM</span></button>`;
        const wallet = !signedIn() || own ? '' : left < 0
            ? `Bạn có ${mine.balance} GEM, còn thiếu ${-left}. Đúng ngay cả mười câu được ${10 * GEMS.quick} GEM, ván đầu trong ngày thêm ${GEMS.first}.`
            : `Bạn có ${mine.balance} GEM, mua xong còn ${left}.`;
        byId('shop-item').innerHTML = `
            <div class="shop-top"><div class="shop-art">${ART[item.id]}</div><div>
                <h2 id="shop-item-name" lang="ja">${item.name}</h2><p lang="ja">${item.reading}</p><p class="shop-vi">${item.vi}</p>${LISTEN}</div></div>
            ${item.act ? `${TRY}<p>${item.act} ${[cries.win, cries.lose].map(([text, meaning]) => `<b lang="ja">${text}</b> là ${meaning}`).join(', ')}.</p>` : ''}
            <div class="shop-where"><p>${kind(places[0])}</p>${places.map(place => `<p><b>${place.name}.</b> ${place.use} ${swap(place)}</p>`).join('')}${item.hold ? '' : '<p>Đổi lại lúc nào cũng được ở kho đồ.</p>'}</div>
            ${item.places.includes('paper') ? paper(item.id, 'Nền mọi trang sẽ như thế này.') : ''}
            ${item.touch ? '<div class="shop-air"></div>' : ''}
            <div class="daily-actions">${button}<a class="daily-button" href="#hang">${own ? 'Về cửa hàng' : 'Để sau'}</a></div>
            <p class="shop-left" id="shop-left" role="status">${wallet}</p>
            <p>${item.about}</p>
            ${several ? `<ul class="shop-words">${item.words.map(([word, reading, meaning]) => `<li><b lang="ja">${word}</b><span lang="ja">${reading}</span><span>${meaning}</span></li>`).join('')}</ul>` : ''}
            <p>${several ? `${item.words.length} từ trên` : 'Câu này'} ${cards}</p>`;
        listen(byId('shop-item'), item);
        byId('shop-item').querySelectorAll('.shop-try button').forEach(button => button.addEventListener('click', () => tryOut(button.value)));
        if (item.touch) playAir(byId('shop-item').querySelector('.shop-air'), item);
        byId('shop-login')?.addEventListener('click', () => window.openAuthModal?.(true));
        byId('shop-buy')?.addEventListener('click', () => buy(item));
        furnish(item.hold ? mine.placed : placedWith(item.places, item.id));
        if (item.act) Room.tell('hi');
        else Room.speak(item.places[0] === 'reader' ? [item.name, item.vi] : ['お目が高い！', 'Bạn tinh mắt đấy!']);
        places.forEach(show);
    }
    async function buy(item) {
        if (busy) return;
        busy = true;
        const turn = request, button = byId('shop-buy'), label = button.innerHTML;
        button.disabled = true;
        button.textContent = 'Đang mua…';
        try {
            const state = await Room.call('/shop/buy', { id: item.id, owned: item.hold ? mine.charms : 0 });
            if (turn === request) {
                keep(state);
                bought = item;
                location.replace(`#kho-${item.places[0]}`);
            }
        } catch (error) {
            if (turn === request) {
                byId('shop-left').textContent = `Chưa mua được. ${error.message}`;
                button.innerHTML = label;
                button.disabled = false;
            }
        }
        busy = false;
    }

    // ───── Kho đồ: mỗi chỗ một ô, bấm vào ô thì chọn món dùng ở đó ─────
    const GROUPS = [['Giúp việc học', ({ learn }) => learn], ['Ở mọi trang', ({ site }) => site], ['Ở Bài tập mỗi ngày', ({ learn, site }) => !learn && !site]];
    slots.innerHTML = GROUPS.map(([label, has]) => `<div role="group" aria-label="${label}"><p aria-hidden="true">${label}</p>${PLACES.filter(has).map(({ id, name }) => `<a href="#kho-${id}"><span class="shop-art"></span>${name}</a>`).join('')}</div>`).join('');
    const charm = on => `<span class="shop-art${on ? '' : ' is-none'}">${ART.omamori}</span>`;
    function showStore(place) {
        const items = ITEMS.filter(item => item.places.includes(place.id)), more = items.filter(item => !full(item)).length;
        const choice = (id, art, name) => `<label class="shop-choice"><input type="radio" name="shop-choice" value="${id}"><span class="shop-art">${art}</span><span>${name}</span><span class="shop-tag is-own" aria-hidden="true">${inUse(place)}</span></label>`;
        byId('shop-place').innerHTML = `${place.name} ${kind(place)}`;
        byId('shop-use').textContent = place.use;
        choices.hidden = place.id === 'streak';
        choices.dataset.place = place.id;
        choices.innerHTML = choices.hidden ? '' : choice('', artAt(place.id), place.original ?? 'Để trống') + items.filter(full).map(({ id, vi }) => choice(id, artAt(place.id, id), vi)).join('');
        byId('shop-more').innerHTML = !signedIn() ? '<button class="daily-button" type="button">Đăng nhập để xem món đã mua</button>'
            : more ? `<a class="daily-button" href="#${choices.hidden ? 'omamori' : `hang-${place.id}`}">${choices.hidden ? 'Mua bùa' : `Còn ${more} món ở cửa hàng`}</a>` : '';
        byId('shop-more').querySelector('button')?.addEventListener('click', () => window.openAuthModal?.(true));
        mark(place);
    }
    // Cho thấy món đang dùng: ở đúng chỗ của nó, ở các ô và trong danh sách.
    function mark(place) {
        furnish(mine.placed);
        rest();
        if (place.id === 'reader') Room.welcome();
        else if (place.id === 'host') Room.tell('hi');
        else Room.speak(null);
        PLACES.forEach(({ id }) => {
            const slot = slots.querySelector(`[href="#kho-${id}"]`);
            setCurrent(slot, id === place.id);
            slot.firstElementChild.innerHTML = id === 'streak' ? charm(held()) : artAt(id, mine.placed[id]);
        });
        const item = Room.using(place.id);
        if (!choices.hidden) choices.querySelector(`input[value="${item?.id ?? ''}"]`).checked = true;
        byId('shop-now').innerHTML = choices.hidden ? `<div class="shop-charms">${charm(held() > 0)}${charm(held() > 1)}</div><p>Đang giữ <b>${held()}</b> / ${ITEMS.find(({ hold }) => hold).hold} bùa.</p>`
            : item ? `<p><b lang="ja">${item.name}</b> <span lang="ja">${item.reading}</span></p>${LISTEN}${item.touch ? '<div class="shop-air"></div>' : ''}` : '';
        if (item) listen(byId('shop-now'), item);
        if (item?.touch) playAir(byId('shop-now').querySelector('.shop-air'), item);
    }
    function use(place, id) {
        const turn = ++changes, session = request;
        mine = { ...mine, placed: placedWith([place.id], id) };
        say('');
        mark(place);
        show(place);
        saving = saving.then(async () => {
            try {
                const state = await Room.call('/shop/place', { place: place.id, id }, 'PUT');
                if (session === request && turn === changes) keep(state);
            } catch (error) {
                if (session !== request) return;
                await load();   // hỏi lại máy chủ để phòng khớp với những gì đã lưu
                if (mine) say(`Chưa đổi được. ${error.message}`, true);
            }
        });
    }

    // ───── Chọn màn theo địa chỉ ─────
    function render(moved) {
        const [name, spot] = location.hash.slice(1).split('-');
        const item = ITEMS.find(({ id }) => id === name);
        const view = item ? 'item' : name === 'kho' ? 'kho' : 'hang', before = room.dataset.view;
        // Mở kho thì vào chỗ đầu tiên đã có món.
        const place = item ? placeOf(item.places.at(-1)) : placeOf(spot) ?? PLACES.find(({ id }) => ITEMS.some(entry => entry.places.includes(id) && (entry.hold ? held() : full(entry)))) ?? PLACES[0];
        if (before === 'hang' && view !== 'hang') listTop = main.scrollTop;
        room.dataset.view = view;
        room.dataset.place = view === 'hang' ? '' : place.id;
        VIEWS.forEach(id => { byId(`shop-${id}`).hidden = id !== view; });
        setCurrent(byId('shop-tab-hang'), view !== 'kho');
        setCurrent(byId('shop-tab-kho'), view === 'kho');
        byId('shop-balance').innerHTML = signedIn() ? `${bead} ${mine.balance} <span>GEM</span>` : '';
        byId('shop-streak').hidden = false;
        window.NihongoStreak.render(byId('shop-streak-body'), item?.hold ? SAMPLE : mine.streak,
            item?.hold ? 'Ví dụ: lỡ thứ Tư, bùa che ngày đó nên chuỗi không về 0.' : signedIn() ? '' : 'Đăng nhập để chuỗi ngày của bạn được lưu lại.');
        say(view === 'kho' && signedIn() && !mine.owned.length && !held() ? 'Kho đang trống. Món đã mua sẽ nằm ở đây.' : '');
        furnish(mine.placed);
        rest();
        if (view === 'hang') showList();
        if (view === 'item') showItem(item);
        if (view === 'kho') showStore(place);
        byId('shop-title').textContent = item ? item.vi : view === 'kho' ? 'Kho đồ' : 'Cửa hàng';
        document.title = `${byId('shop-title').textContent} · Hanano`;
        if (moved && view !== before) {
            main.scrollTop = view === 'hang' ? listTop : 0;
            byId('shop-title').focus({ preventScroll: true });
        }
        const shelf = ITEMS.find(({ places }) => places.includes(spot))?.places[0];
        if (view === 'hang' && shelf) main.scrollTop += room.querySelector(`.shop-place.is-${shelf}`).getBoundingClientRect().top - main.getBoundingClientRect().top - 16;
        // Bấm một ô trên màn thấp thì các lựa chọn của ô đó nằm dưới mép màn.
        if (view === 'kho' && moved && view === before) byId(choices.hidden ? 'shop-now' : 'shop-choices').scrollIntoView({ block: 'nearest' });
        if (view === 'kho' && bought) {
            // Món bày hai chỗ thì lời của ngăn tủ kể đủ cả hai.
            const { learn, use, shelf } = homeOf(bought), lower = text => text[0].toLowerCase() + text.slice(1);
            const spread = learn ? use : `Đang ${lower(bought.places.length > 1 || bought.touch ? shelf.use : `Bày ${lower(use)}`)}`;
            say(`Đã mua “${bought.vi}”. ${spread}${bought.hold && mine.charms > 1 ? '' : ' Từ mới đã vào bộ thẻ “Đồ trong phòng”.'}`);
            bought.places.forEach(id => show(placeOf(id)));
            Room.act('rain');
        }
        bought = null;
    }
    async function load() {
        const turn = ++request;
        window.stopSpeaking?.();
        await window.authSession.ready;
        if (turn !== request) return;
        mine = null;
        room.dataset.view = 'wait';
        [...VIEWS, 'streak', 'retry'].forEach(id => { byId(`shop-${id}`).hidden = true; });
        say('Đang mở cửa hàng…');
        try {
            const state = signedIn() ? await Room.call('/shop') : GUEST;
            if (turn !== request) return;
            if (state === GUEST) mine = state;
            else keep(state);
            render();
        } catch (error) {
            if (turn !== request) return;
            say(error.message, true);
            byId('shop-retry').hidden = false;
        }
    }

    choices.addEventListener('change', event => use(placeOf(choices.dataset.place), event.target.value || null));
    byId('shop-retry').addEventListener('click', load);
    window.addEventListener('hashchange', () => mine && render(true));
    window.addEventListener('pagehide', () => window.stopSpeaking?.());
    document.addEventListener('nihongo:auth-changed', load);
    Room.dress({});
    Room.hang(10);
    load();
})();
