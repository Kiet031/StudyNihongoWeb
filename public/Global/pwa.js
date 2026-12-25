// Hanano như một ứng dụng: đăng ký service worker, nút "Cài ứng dụng", báo mất mạng và báo có bản mới.
(() => {
    const standalone = window.matchMedia('(display-mode: standalone)');
    let promptEvent = null;
    let justInstalled = false;

    // 'installed' | 'ready' (trình duyệt cho cài ngay) | 'manual-apple' (Safari: tự thêm từ menu Chia sẻ) | 'manual'
    function state() {
        if (justInstalled || standalone.matches || navigator.standalone === true) return 'installed';
        if (promptEvent) return 'ready';
        return 'standalone' in navigator ? 'manual-apple' : 'manual';
    }
    // Menu chỉ hiện mục cài khi bấm vào là làm được việc.
    const offered = () => ['ready', 'manual-apple'].includes(state());

    function announce() {
        const item = document.getElementById('nav-install-app');
        if (item) item.hidden = !offered();
        window.dispatchEvent(new CustomEvent('hanano-install'));
    }

    async function install() {
        if (!promptEvent) return false;
        const event = promptEvent;
        promptEvent = null; // mỗi sự kiện chỉ hỏi được một lần
        event.prompt();
        const { outcome } = await event.userChoice;
        announce();
        return outcome === 'accepted';
    }

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        promptEvent = event;
        announce();
    });
    window.addEventListener('appinstalled', () => {
        promptEvent = null;
        justInstalled = true;
        announce();
        window.showToast?.('Đã cài Hanano. Mở từ màn hình chính của máy.');
    });
    document.addEventListener('click', event => {
        const item = event.target.closest('#nav-install-app');
        if (!item) return;
        window.setSidebarOpen?.(false, true);
        if (state() === 'ready') install();
        else window.location.href = item.dataset.help;
    });

    const offlineMessage = 'Đang mất mạng. Tra cứu, AI và lưu tiến độ tạm thời chưa dùng được.';
    window.addEventListener('offline', () => window.showToast?.(offlineMessage, 'warning'));
    window.addEventListener('online', () => window.showToast?.('Đã có mạng trở lại.'));
    window.addEventListener('load', () => {
        if (!navigator.onLine) window.showToast?.(offlineMessage, 'warning');
        if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Không đăng ký được service worker:', error));
    });

    window.hananoInstall = { state, offered, install };

    // ───── Có bản mới ─────
    // Trang mở mới luôn là bản mới nhất. Phần này dành cho app đang mở sẵn: hỏi máy chủ mã phiên bản khi quay lại app,
    // khi có mạng lại và mỗi nửa giờ; mã khác lúc mở trang thì hiện nút Cập nhật.
    const VERSION_KEY = 'hanano.version', UPDATED_KEY = 'hanano.updated';
    const MINUTE = 60_000;
    // Việc đang làm mà tải lại trang sẽ mất: chờ xong mới báo. Trang mới có việc như vậy thì thêm vào đây.
    const WORK = [
        '#exam-player',                                                          // thi thử, ôn đề JLPT
        '.daily-room:is([data-view="quiz"], [data-view="mile"])',                // Bài tập mỗi ngày
        '#review-card',                                                          // ôn thẻ
        '#learn-wrapper', '#listening-wrapper',                                  // Học, Luyện nghe
        '#game-control-box',                                                     // ghép từ
        '#creator-form-view', '#creator-upload-view',                            // tạo bộ thẻ
        '#chat-box .msg-user',                                                   // cuộc trò chuyện với AI Sensei
        '#video-player iframe'
    ].join(',');
    const typed = new Set();
    let current = null, latest = null, later = null, checkedAt = 0, checking = null, bar = null, watch = 0;

    document.addEventListener('input', event => {
        if (event.target.matches?.('textarea, input:not([type="search"], [type="checkbox"], [type="radio"], [type="range"])')) typed.add(event.target);
    });
    const shown = element => element.getClientRects().length > 0;
    const busy = () => [...document.querySelectorAll(WORK)].some(shown) || [...typed].some(field => shown(field) && field.value.trim());
    const available = () => Boolean(latest && current && latest !== current);

    function stored(storage, key, value) {
        // Trình duyệt chặn lưu thì chỉ mất phần nhớ giữa hai lần mở trang.
        try { return value === undefined ? storage().getItem(key) : storage().setItem(key, value); } catch { return null; }
    }

    // true/false: có bản mới hay không; null: chưa hỏi được máy chủ.
    function check() {
        checking ??= (async () => {
            try {
                const response = await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
                const { version } = response.ok ? await response.json() : {};
                if (!version) return null;
                checkedAt = Date.now();
                latest = version;
                current ??= version;
                if (!available()) stored(() => localStorage, VERSION_KEY, version);
                showUpdate();
                return available();
            } catch { return null; } finally { checking = null; }
        })();
        return checking;
    }

    function showUpdate() {
        window.dispatchEvent(new CustomEvent('hanano-update'));
        if (available() && !watch) watch = setInterval(placeBar, 2000);
        placeBar();
    }

    function placeBar() {
        const show = available() && later !== latest && !busy();
        if (!show) { if (bar) bar.hidden = true; return; }
        if (bar) { bar.hidden = false; return; }
        bar = document.createElement('div');
        bar.className = 'update-bar';
        bar.setAttribute('role', 'status');
        document.body.append(bar); // vùng role="status" phải có trước nội dung thì trình đọc màn hình mới đọc
        bar.innerHTML = `
            <p class="update-bar__text"><strong>Hanano có bản mới</strong> Bấm Cập nhật để dùng ngay.</p>
            <div class="update-bar__actions">
                <button type="button" class="update-bar__button" data-update="later">Để sau</button>
                <button type="button" class="update-bar__button is-main" data-update="now">Cập nhật</button>
            </div>`;
        bar.addEventListener('click', event => {
            const action = event.target.closest('[data-update]')?.dataset.update;
            if (action === 'now') update();
            if (action === 'later') { later = latest; placeBar(); }
        });
    }

    let updating = false;
    async function update() {
        if (updating) return;
        updating = true;
        const button = bar?.querySelector('[data-update="now"]');
        if (button) { button.disabled = true; button.textContent = 'Đang cập nhật…'; }
        try {
            if (await check() === null) {
                window.showToast?.('Chưa cập nhật được. Kiểm tra mạng rồi bấm lại.', 'warning');
                return;
            }
            if (busy() && !await window.showConfirm?.('Cập nhật ngay?', 'Trang sẽ tải lại, phần đang làm dở trên trang này sẽ mất.', { okLabel: 'Vẫn cập nhật', cancelLabel: 'Để sau' })) return;
            // Service worker mới (nếu có) vào thay trước khi tải lại; chờ tối đa 4 giây.
            const registration = await navigator.serviceWorker?.getRegistration().catch(() => null);
            if (registration) await Promise.race([registration.update().catch(() => {}), new Promise(done => setTimeout(done, 4000))]);
            stored(() => sessionStorage, UPDATED_KEY, '1');
            window.location.reload();
        } finally {
            updating = false;
            if (button) { button.disabled = false; button.textContent = 'Cập nhật'; }
        }
    }

    const checkAgain = age => { if (!document.hidden && navigator.onLine && Date.now() - checkedAt > age) check(); };
    document.addEventListener('visibilitychange', () => checkAgain(MINUTE));
    window.addEventListener('pageshow', event => { if (event.persisted) checkAgain(MINUTE); });
    window.addEventListener('online', () => checkAgain(0));
    setInterval(() => checkAgain(30 * MINUTE), 5 * MINUTE);
    window.addEventListener('load', async () => {
        if (stored(() => sessionStorage, UPDATED_KEY)) {
            stored(() => sessionStorage, UPDATED_KEY, '');
            window.showToast?.('Đã cập nhật Hanano lên bản mới nhất.');
        }
        // Mở lúc mất mạng thì trang đến từ bản lưu trên máy: so với mã của lần mở có mạng gần nhất.
        if (await check() === null) current ??= stored(() => localStorage, VERSION_KEY);
    });

    window.hananoUpdate = { check, update, available, version: () => current };
})();
