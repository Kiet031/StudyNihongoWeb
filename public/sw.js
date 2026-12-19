// Service worker của Hanano (PWA bước 1): giữ giao diện mở được khi mất mạng.
// Trang, CSS và JS của site luôn lấy từ mạng trước, nên mỗi lần deploy người học thấy bản mới ngay;
// bản lưu chỉ dùng khi mạng hỏng. API, ảnh tải lên và trang quản trị không bao giờ được lưu.
const VERSION = 'v1';
const SHELL = `hanano-shell-${VERSION}`;
const CDN = `hanano-cdn-${VERSION}`;
const OFFLINE_PAGE = '/offline.html';
const PRECACHE = [
    OFFLINE_PAGE, '/offline.css', '/offline.js', '/manifest.webmanifest', '/icons/logo.svg', '/icons/favicon.svg', '/icons/icon-192.png',
    '/Global/theme.js', '/Global/pwa.js', '/Global/gloabal.css', '/Global/nihongo.css', '/Global/motion.css'
];
// Địa chỉ có số phiên bản: nội dung không đổi, dùng bản lưu luôn.
const PINNED_HOSTS = ['fonts.gstatic.com', 'cdnjs.cloudflare.com'];
// Địa chỉ "latest" hoặc CSS phông chữ: dùng bản lưu cho nhanh, đồng thời tải bản mới cho lần sau.
const REFRESHED_HOSTS = ['fonts.googleapis.com', 'cdn.jsdelivr.net', 'cdn.sheetjs.com'];

// Cách xử lý một yêu cầu; null nghĩa là để trình duyệt tự lo.
function planFor(request) {
    if (request.method !== 'GET' || request.headers.has('range')) return null;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {
        if (PINNED_HOSTS.includes(url.hostname)) return 'pinned';
        return REFRESHED_HOSTS.includes(url.hostname) ? 'refreshed' : null;
    }
    const path = url.pathname;
    if (path.startsWith('/api/') && !path.startsWith('/api/assets/')) return null;
    if (path.startsWith('/uploads/') || path.startsWith('/sounds/') || path === '/sw.js') return null;
    if (request.mode === 'navigate') return path.startsWith('/AdminUI/') ? 'page-unsaved' : 'page';
    return path.startsWith('/AdminUI/') ? null : 'asset';
}

// Trang lưu theo đường dẫn, bỏ phần ?query: cùng một file HTML, và query có thể chứa thông tin riêng.
function pageKey(request) {
    const path = new URL(request.url).pathname;
    return path === '/' ? '/index.html' : path;
}

async function save(cacheName, key, response) {
    // Hết dung lượng hoặc bị chặn lưu thì bỏ qua: trang vẫn chạy bình thường khi có mạng.
    try { await (await caches.open(cacheName)).put(key, response); } catch { /* không lưu được */ }
}

async function networkFirst(event, key, keep) {
    try {
        const response = await fetch(event.request);
        // Phản hồi đã chuyển hướng không được dùng lại cho một lần mở trang.
        if (keep && response.status === 200 && !response.redirected) event.waitUntil(save(SHELL, key, response.clone()));
        return response;
    } catch (error) {
        const cache = await caches.open(SHELL);
        const saved = keep && await cache.match(key);
        if (saved) return saved;
        if (event.request.mode === 'navigate') {
            const offline = await cache.match(OFFLINE_PAGE);
            if (offline) return offline;
        }
        throw error;
    }
}

// Thẻ <link>/<script> gọi CDN ở chế độ no-cors; tải lại bằng CORS để biết chắc phản hồi thành công trước khi lưu.
async function fetchCdn(event) {
    let response;
    try { response = await fetch(event.request.url, { mode: 'cors', credentials: 'omit' }); } catch { return fetch(event.request); }
    if (response.status === 200) event.waitUntil(save(CDN, event.request.url, response.clone()));
    return response;
}

async function cacheFirst(event, refresh) {
    const saved = await (await caches.open(CDN)).match(event.request.url);
    if (!saved) return fetchCdn(event);
    if (refresh) event.waitUntil(fetchCdn(event).catch(() => {}));
    return saved;
}

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(SHELL);
        await cache.addAll(PRECACHE.map(url => new Request(url, { cache: 'reload' })));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(name => name.startsWith('hanano-') && name !== SHELL && name !== CDN).map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const plan = planFor(event.request);
    if (plan === 'page' || plan === 'page-unsaved') event.respondWith(networkFirst(event, pageKey(event.request), plan === 'page'));
    else if (plan === 'asset') event.respondWith(networkFirst(event, event.request.url, true));
    else if (plan === 'pinned' || plan === 'refreshed') event.respondWith(cacheFirst(event, plan === 'refreshed'));
});
