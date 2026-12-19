// Hanano như một ứng dụng: đăng ký service worker, nút "Cài ứng dụng" và báo mất mạng.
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
})();
