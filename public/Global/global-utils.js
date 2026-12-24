/* =========================================================
   GLOBAL-UTIL.JS - HỆ THỐNG DÙNG CHUNG CHO TOÀN TRANG WEB
   Bao gồm: Layout (Header, Sidebar), Popup, Auth Modal, Google Login
========================================================= */

// Trạng thái Auth Form
let isLoginMode = true;
let authReturnFocus;
let accessToken = null;
let accessExpiresAt = 0;
let sessionId = null;
let sessionProfile = null;
let authRevision = 0;
let refreshRequest = null;

// Dọn khóa đăng nhập cũ; khi trình duyệt chặn bộ nhớ thì bỏ qua để phần còn lại của trang vẫn chạy.
try {
    for (const key of ['token', 'refreshToken', 'username', 'avatar', 'role']) localStorage.removeItem(key);
} catch { /* storage blocked */ }

const sessionEvents = typeof BroadcastChannel === 'function' ? new BroadcastChannel('nihongo-session') : null;
sessionEvents?.addEventListener('message', ({ data }) => {
    if (data && data === sessionId) forgetSession();
});

function withSessionCookie(operation) {
    return navigator.locks ? navigator.locks.request('nihongo-session-cookie', operation) : operation();
}

function cookieRequest(path, body, expectedSessionId, token) {
    const headers = { 'X-Nihongo-Session': '1' };
    if (expectedSessionId) headers['X-Nihongo-Session-Id'] = expectedSessionId;
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    return fetch(path, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', headers,
        body: body ? JSON.stringify(body) : undefined
    });
}

function setAccessToken(data) {
    accessToken = data.accessToken;
    accessExpiresAt = data.accessExpiresAt;
    sessionId = data.sessionId;
}

function notifyAuthChange() {
    window.checkLoginStatus();
    document.dispatchEvent(new Event('nihongo:auth-changed'));
}

function forgetSession({ notifyTabs = false } = {}) {
    if (notifyTabs && sessionId) sessionEvents?.postMessage(sessionId);
    authRevision += 1;
    accessToken = null;
    accessExpiresAt = 0;
    sessionId = null;
    sessionProfile = null;
    window.hananoDecor?.save(null);
    if (document.readyState !== 'loading') notifyAuthChange();
}

function refreshSession() {
    if (refreshRequest) return refreshRequest;
    const revision = authRevision;
    const expectedSession = sessionId;
    refreshRequest = withSessionCookie(async () => {
        if (authRevision !== revision) return false;
        const res = await cookieRequest('/api/auth/refresh-token', undefined, expectedSession);
        if (!res.ok) {
            if (res.status === 401 && authRevision === revision) {
                if (expectedSession) forgetSession();
                else window.hananoDecor?.save(null);   // phiên đã hết từ lần mở web trước
            }
            return false;
        }
        const data = await res.json();
        if (authRevision !== revision) return false;
        setAccessToken(data);
        if (expectedSession) return true;
        const profile = await fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store'
        });
        if (!profile.ok) {
            if (authRevision === revision) forgetSession();
            return false;
        }
        const user = await profile.json();
        if (authRevision !== revision) return false;
        sessionProfile = user;
        return true;
    }).catch(() => {
        if (!expectedSession && authRevision === revision && accessToken) forgetSession();
        return false;
    }).finally(() => { refreshRequest = null; });
    return refreshRequest;
}

function signIn(path, credentials) {
    return withSessionCookie(async () => {
        const res = await cookieRequest(path, credentials);
        const data = await res.json();
        if (res.ok) {
            authRevision += 1;
            setAccessToken(data);
            sessionProfile = { username: data.username, avatar: data.avatar, role: data.role };
            window.hananoDecor?.save(null);   // món của người vừa đăng nhập: checkLoginStatus hỏi máy chủ
            notifyAuthChange();
        }
        return { ok: res.ok, data };
    });
}

window.authSession = {
    ready: refreshSession(),
    isSignedIn: () => Boolean(accessToken && sessionProfile),
    getProfile: () => sessionProfile,
    revision: () => authRevision,
    updateProfile(user) {
        sessionProfile = user;
        window.checkLoginStatus();
    },
    clear: forgetSession
};

// Hàm hỗ trợ tìm basePath để link không bị lỗi khi ở thư mục con
function getBasePath() {
    const currentPath = window.location.pathname;
    const isSubFolder = currentPath.includes('/AIUI/') ||
        currentPath.includes('/FlashCard/') ||
        currentPath.includes('/DailyUI/') ||
        currentPath.includes('/HistoryUI/') ||
        currentPath.includes('/AdminUI/') ||
        currentPath.includes('/JLPTUI/') ||
        currentPath.includes('/RssNews/') ||
        currentPath.includes('/MatchGame/') ||
        currentPath.includes('/ProfileUI/') ||
        currentPath.includes('/ReportUI/') ||
        currentPath.includes('/AboutUI/') ||
        currentPath.includes('/SettingsUI/') ||
        currentPath.includes('/VideoUI/') ||
        currentPath.includes('/TranslateUI/');
    return isSubFolder ? '../' : './';
}

// ==========================================
// 1. KHỞI CHẠY KHI TẢI TRANG
// ==========================================
document.addEventListener("DOMContentLoaded", async () => {
    renderLayout(); // Bơm Header & Sidebar
    renderPopups(); // Bơm Auth Modal, Confirm, Toast
    loadAir();

    await window.authSession.ready;
    checkLoginStatus();

    // Tự động mở Auth Modal nếu URL chứa action=login và chưa đăng nhập
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('action') === 'login' && !window.authSession.isSignedIn()) {
        if (urlParams.get('reason') === 'password-changed') {
            window.showToast('Đã đổi mật khẩu và đăng xuất mọi phiên. Vui lòng đăng nhập lại.');
        }
        setTimeout(() => openAuthModal(true), 200);
    }

    if (typeof window.checkTtsLanguagesSupport === 'function') {
        window.checkTtsLanguagesSupport();
    }
});

// ==========================================
// 2. HÀM TẠO GIAO DIỆN (BƠM HTML)
// ==========================================
function renderLayout() {
    const appLayout = document.querySelector('.app-layout');
    const mainBody = document.querySelector('.main-body');

    if (!appLayout || !mainBody) return;

    const basePath = getBasePath();
    const currentPath = window.location.pathname;

    // --- BƠM HEADER ---
    if (!document.querySelector('.top-header')) {
        const headerHTML = `
            <header class="top-header">
                <div class="header-left">
                    <button id="sidebar-toggle" class="icon-btn" type="button" aria-label="Menu Hanano" aria-controls="app-sidebar" aria-expanded="false">
                        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h12M4 18h16"/></svg>
                    </button>
                    <!-- Chữ "Hana" viết tay cùng nét bút với の trong logo, đọc liền thành Hanano -->
                    <a class="brand" href="${basePath}index.html" aria-label="Hanano, về trang tra cứu"><svg class="hanano-mark hanano-wordmark" viewBox="-20 45 1285 422" aria-hidden="true" focusable="false"><path class="hanano-no" d="M66 104C80 78 98 90 92 124C82 190 68 262 46 338M208 80C192 152 178 226 178 290C178 332 200 346 226 324M4 264C40 216 130 190 226 202M384 194C362 170 320 168 290 198C258 232 260 316 296 334C338 352 372 280 384 194C372 262 368 338 402 338C416 338 426 332 434 322M460 198C474 172 488 178 486 204C484 250 476 296 466 338M476 282C498 214 534 170 564 180C594 192 576 262 576 300C576 334 596 344 620 324M774 194C752 170 710 168 680 198C648 232 650 316 686 334C728 352 762 280 774 194C762 262 758 338 792 338C806 338 816 332 824 322"/><g transform="translate(798 0)"><path class="hanano-flower" d="M180 124.4A80 80 0 0 1 332 124.4A80 80 0 0 1 408 256A80 80 0 0 1 332 387.6A80 80 0 0 1 180 387.6A80 80 0 0 1 104 256A80 80 0 0 1 180 124.4Z"/><path class="hanano-no" transform="translate(256 256) scale(1.12) translate(-258 -258)" d="M270 190C266 240 244 304 214 310C188 314 174 284 180 252C188 210 226 186 270 186C314 186 340 218 338 256C336 296 308 322 274 332"/></g></svg></a>
                </div>

                <nav class="top-navigation" aria-label="Lối tắt học tập">
                    <a href="${basePath}index.html" data-path="index.html">Tra cứu</a>
                    <a href="${basePath}AIUI/aiChat.html" data-path="aiChat.html">AI Sensei</a>
                    <a href="${basePath}FlashCard/flashcard.html" data-path="flashcard.html">Thẻ ghi nhớ</a>
                    <a href="${basePath}RssNews/news.html" data-path="news.html">Luyện đọc</a>
                    <a href="${basePath}VideoUI/video.html" data-path="video.html">Luyện nghe</a>
                    <a href="${basePath}JLPTUI/jlpt.html" data-path="jlpt.html">Ôn/thi JLPT</a>
                </nav>

                <div class="header-right">
                    <div id="header-auth-buttons">
                        <button id="btn-show-login" class="btn-outline">Đăng nhập</button>
                        <button id="btn-show-register" class="btn-fill">Đăng ký</button>
                    </div>

                    <div id="header-user-menu" style="display: none;">
                        <button type="button" class="user-avatar-btn" id="user-avatar-btn" aria-label="Menu tài khoản" aria-controls="user-dropdown-menu" aria-expanded="false">K</button>
                        <div class="user-dropdown" id="user-dropdown-menu">
                            <div class="dropdown-info">
                                <strong id="dropdown-username">User</strong>
                                <span class="dropdown-role-label" id="user-dropdown-role">Học viên</span>
                            </div>
                            <hr style="border-top: 1px solid var(--border-color); width: 100%; height=1px;">

                            <a href="${basePath}ProfileUI/profile.html" class="dropdown-item" style="text-decoration: none; color: inherit; display: block;"><i class="fa-solid fa-user"></i> Thông tin tài khoản</a>
                            <a href="${basePath}SettingsUI/settings.html" class="dropdown-item" id="btn-open-settings" style="text-decoration: none; color: inherit; display: block;"><i class="fa-solid fa-gear" aria-hidden="true"></i> Cài đặt</a>
                            <a href="${basePath}DailyUI/shop.html#kho" class="dropdown-item"><i class="fa-solid fa-box-open" aria-hidden="true"></i> Kho đồ</a>
                            <button type="button" class="dropdown-item" id="btn-toggle-theme" aria-pressed="false"><i class="fa-regular fa-moon" aria-hidden="true"></i> Giao diện tối</button>
                            <button class="dropdown-item text-danger" id="btn-logout"><i class="fa-solid fa-sign-out-alt"></i> Đăng xuất</button>
                        </div>
                    </div>
                </div>
            </header>
        `;
        appLayout.insertAdjacentHTML('afterbegin', headerHTML);
        showOrnament();
    }

    // --- BƠM SIDEBAR ---
    if (!document.getElementById('app-sidebar')) {
        const sidebarHTML = `
            <div class="sidebar-overlay" id="sidebar-overlay" aria-hidden="true"></div>
            <aside class="sidebar" id="app-sidebar" inert>
                <nav class="sidebar-nav" aria-label="Điều hướng chính">
                    <a href="${basePath}index.html" class="nav-item" data-path="index.html">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-magnifying-glass"></i></span>
                        <span class="nav-label">Tra cứu</span>
                    </a>
                    <a href="${basePath}AIUI/aiChat.html" class="nav-item" data-path="aiChat.html">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-chalkboard-user"></i></span>
                        <span class="nav-label">AI Sensei</span>
                    </a>
                    <a href="${basePath}TranslateUI/translate.html" class="nav-item" data-path="translate.html">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-language"></i></span>
                        <span class="nav-label">AI Dịch thuật</span>
                    </a>
                    
                    <hr class="nav-divider">
                    
                    <div class="nav-group">
                        <button class="nav-item nav-parent" type="button" aria-controls="practice-navigation" aria-expanded="false">
                            <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-book-open-reader"></i></span>
                            <span class="nav-label">Góc Ôn Luyện</span>
                            <i aria-hidden="true" class="fa-solid fa-chevron-down nav-chevron"></i>
                        </button>
                        
                        <div class="nav-submenu" id="practice-navigation" hidden>
                          <div class="nav-submenu-inner">
                            <a href="${basePath}DailyUI/daily.html" class="nav-item sub-item" data-path="daily.html">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-calendar-check"></i></span>
                                <span class="nav-label">Bài tập mỗi ngày</span>
                            </a>
                            <a href="${basePath}FlashCard/flashcard.html" class="nav-item sub-item" data-path="flashcard.html">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-clone"></i></span>
                                <span class="nav-label">Thẻ Ghi Nhớ</span>
                            </a>
                            <a href="${basePath}FlashCard/explore.html" class="nav-item sub-item" data-path="explore.html">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-globe"></i></span>
                                <span class="nav-label">Khám phá bộ thẻ</span>
                            </a>
                            <a href="${basePath}MatchGame/matchword.html" class="nav-item sub-item" data-path="matchword.html">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-table-cells-large"></i></span>
                                <span class="nav-label">Ghép Thẻ</span>
                            </a>
                            <a href="${basePath}RssNews/news.html" class="nav-item sub-item" data-path="news.html">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-newspaper"></i></span>
                                <span class="nav-label">Đọc báo</span>
                            </a>
                            <a href="${basePath}VideoUI/video.html" class="nav-item sub-item" data-path="video.html">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-circle-play"></i></span>
                                <span class="nav-label">Nghe qua video</span>
                            </a>
                            <a href="${basePath}JLPTUI/jlpt.html" class="nav-item sub-item" data-path="jlpt.html">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-clipboard-check"></i></span>
                                <span class="nav-label">Ôn/thi JLPT</span>
                            </a>
                          </div>
                        </div>
                    </div>
                    
                    <hr class="nav-divider">
                    
                    <div class="sidebar-folders-section">
                        <div id="sidebar-folders-list" class="sidebar-folders-list">
                            <!-- Thư mục của tôi sẽ render động ở đây -->
                        </div>
                        <button id="btn-sidebar-create-folder" class="nav-item sub-item" type="button">
                            <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-folder-plus"></i></span>
                            <span class="nav-label">Thư mục mới</span>
                        </button>
                    </div>
                    
                    <a href="${basePath}AdminUI/admin.html" class="nav-item" id="nav-admin-link" data-path="admin.html" style="display: none;">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-user-shield"></i></span>
                        <span class="nav-label">Quản trị viên</span>
                    </a>
                    
                    <hr class="nav-divider">
                    
                    <a href="${basePath}SettingsUI/settings.html" class="nav-item" data-path="settings.html">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-gear"></i></span>
                        <span class="nav-label">Cài đặt</span>
                    </a>
                    <button type="button" class="nav-item" id="nav-install-app" data-help="${basePath}SettingsUI/settings.html#app"${window.hananoInstall?.offered() ? '' : ' hidden'}>
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-download"></i></span>
                        <span class="nav-label">Cài ứng dụng</span>
                    </button>
                    <a href="${basePath}ReportUI/report.html" class="nav-item" data-path="report.html">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-comment-dots"></i></span>
                        <span class="nav-label">Báo cáo</span>
                    </a>
                    <a href="${basePath}AboutUI/about.html" class="nav-item" data-path="about.html">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-circle-info"></i></span>
                        <span class="nav-label">Giới thiệu</span>
                    </a>
                </nav>
            </aside>
        `;
        mainBody.insertAdjacentHTML('afterbegin', sidebarHTML);
    }

    // --- LOGIC: TỰ ĐỘNG BÔI ĐẬM ---
    const urlParams = new URLSearchParams(window.location.search);
    const hasFolderId = urlParams.get('folderId');
    const page = currentPath.split('/').pop() || 'index.html';
    // Pages inside a section light up that section's link: an article under Luyện đọc, the review under Thẻ ghi nhớ, the GEM shop under Bài tập mỗi ngày.
    const sectionPage = { 'article.html': 'news.html', 'review.html': 'flashcard.html', 'explore.html': 'flashcard.html', 'privacy.html': 'about.html', 'shop.html': 'daily.html' }[page];
    document.querySelectorAll('.sidebar-nav [data-path], .top-navigation [data-path]').forEach(item => {
        const dataPath = item.dataset.path;
        const currentReadingSection = sectionPage === dataPath;

        if (currentReadingSection || (page === dataPath && !(hasFolderId && dataPath === 'flashcard.html'))) {
            item.classList.add('active');
            item.setAttribute('aria-current', currentReadingSection ? 'location' : 'page');
            const parentGroup = item.closest('.nav-group');
            if (parentGroup) {
                parentGroup.classList.add('active-group');
                const toggle = parentGroup.querySelector('.nav-parent');
                toggle.setAttribute('aria-expanded', 'true');
                document.getElementById(toggle.getAttribute('aria-controls')).hidden = false;
            }
        }
    });
}

function setSidebarOpen(open, restoreFocus = false) {
    const sidebar = document.getElementById('app-sidebar');
    const toggle = document.getElementById('sidebar-toggle');
    if (!sidebar || !toggle) return;

    sidebar.inert = !open;
    sidebar.classList.toggle('show', open);
    document.getElementById('sidebar-overlay').classList.toggle('show', open);
    toggle.setAttribute('aria-expanded', String(open));

    if (open) {
        requestAnimationFrame(() => {
            if (!sidebar.inert) sidebar.querySelector('.nav-item').focus({ preventScroll: true });
        });
    }
    if (restoreFocus) toggle.focus();
}

// Bottom sheet below 64rem (CSS in nihongo.css shows the same content inline on desktop).
// Opens from the toggle, closes on its close button, Escape, a tap outside or a switch to desktop.
// Returns setOpen so the page can close it after a pick.
window.initBottomSheet = function (sheet, toggle, inertTargets = []) {
    if (!sheet || !toggle) return () => {};
    const closeButton = sheet.querySelector('.ds-sheet-close');
    function setOpen(open, returnFocus = false) {
        if (sheet.classList.contains('is-open') === open) return;
        sheet.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        for (const node of inertTargets) if (node) node.inert = open;
        if (open) (sheet.querySelector('[aria-current="step"]') || sheet.querySelector('input, select, button:not(.ds-sheet-close)') || closeButton)?.focus();
        else if (returnFocus) toggle.focus();
    }
    toggle.addEventListener('click', () => setOpen(!sheet.classList.contains('is-open')));
    closeButton?.addEventListener('click', () => setOpen(false, true));
    document.addEventListener('keydown', event => { if (event.key === 'Escape') setOpen(false, true); });
    document.addEventListener('click', event => {
        if (!sheet.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
    });
    matchMedia('(min-width: 64rem)').addEventListener('change', event => { if (event.matches) setOpen(false); });
    return setOpen;
};

function renderPopups() {
    if (!document.getElementById('toast-container')) {
        document.body.insertAdjacentHTML('beforeend', `<div id="toast-container" class="toast-container" role="status"></div>`);
    }

    if (!document.getElementById('confirm-modal')) {
        document.body.insertAdjacentHTML('beforeend', `
            <div id="confirm-modal" class="confirm-modal-overlay">
                <div class="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
                    <div class="confirm-icon"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i></div>
                    <h3 id="confirm-title">Xác nhận</h3>
                    <p id="confirm-message">Bạn có chắc chắn không?</p>
                    <div class="confirm-buttons">
                        <button type="button" id="confirm-cancel-btn" class="btn-cancel">Hủy bỏ</button>
                        <button type="button" id="confirm-ok-btn" class="btn-ok">Đồng ý</button>
                    </div>
                </div>
            </div>
            
            <div id="input-modal" class="confirm-modal-overlay">
                <div class="confirm-box">
                    <div class="confirm-icon" style="color: var(--ds-ink);"><i class="fa-solid fa-file-signature"></i></div>
                    <h3 id="input-modal-title">Nhập thông tin</h3>
                    <p id="input-modal-message">Vui lòng nhập:</p>
                    <input type="text" id="custom-prompt-input" class="auth-input" style="width: 100%; margin-bottom: 20px; text-align: center;" autocomplete="off">
                    <div class="confirm-buttons">
                        <button id="input-cancel-btn" class="btn-cancel">Hủy</button>
                        <button id="input-ok-btn" class="btn-ok" style="background: var(--ds-ink); color: var(--ds-surface);">Hoàn tất</button>
                    </div>
                </div>
            </div>
        `);
    }

    // BƠM AUTH MODAL
    if (!document.getElementById('auth-modal')) {
        const authHTML = `
            <div class="auth-modal-overlay" id="auth-modal">
                <div class="auth-box" role="dialog" aria-modal="true" aria-labelledby="auth-title">
                    <button class="close-modal" id="close-auth-modal" type="button" aria-label="Đóng đăng nhập">✕</button>
                    <h2 id="auth-title">Đăng nhập</h2>

                    <input type="text" id="auth-username" class="auth-input" aria-label="Tên đăng nhập" placeholder="Tên đăng nhập" autocomplete="username">
                    <div style="position: relative; margin-bottom: 15px;">
                        <input type="password" id="auth-password" class="auth-input" aria-label="Mật khẩu" placeholder="Mật khẩu" autocomplete="new-password">
                        <button type="button" id="toggle-password" aria-label="Hiện mật khẩu">
                            <svg id="eye-icon-open" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                            <svg id="eye-icon-closed" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: none;"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>
                        </button>
                    </div>
                    
                    <div id="register-fields" style="display: none;">
                        <input type="email" id="reg-email" class="auth-input" aria-label="Email nhận mã xác nhận" placeholder="Email (Để nhận mã xác nhận)" style="margin-bottom: 15px;">
                        <div id="otp-message" style="font-size: 13px; text-align: center; margin-bottom: 15px; min-height: 18px; display: none;"></div>
                        <div style="display: flex; gap: 10px; margin-bottom: 15px;">
                            <input type="text" id="reg-otp" class="auth-input" aria-label="Mã OTP" autocomplete="one-time-code" inputmode="numeric" placeholder="Nhập mã OTP (6 số)" style="flex: 1; margin-bottom: 0;">
                            <button type="button" id="btn-get-otp" class="btn-outline" style="white-space: nowrap; padding: 0 15px;">Lấy mã</button>
                        </div>
                    </div>

                    <button id="auth-submit-btn" class="auth-btn">Đăng nhập</button>
                    
                    <div style="text-align: center; margin: 20px 0; position: relative;">
                        <hr style="border: 0; border-top: 1px solid var(--border-color); position: absolute; width: 100%; top: 50%; z-index: 1;">
                        <span style="color: var(--text-muted); font-size: 14px; background: var(--ds-surface); padding: 0 10px; position: relative; z-index: 2;">HOẶC</span>
                    </div>
                    
                    <div id="google-btn-container" style="display: flex; justify-content: center; width: 100%;"></div>
                    <div class="g_id_signin" data-type="standard" data-shape="rectangular" data-theme="outline" data-text="signin_with" data-size="large" data-logo_alignment="left" style="display: flex; justify-content: center; width: 100%;"></div>

                    <p class="auth-switch">
                        <span id="auth-switch-text">Chưa có tài khoản?</span> 
                        <a href="#" id="auth-switch-link">Đăng ký ngay</a>
                    </p>
                    <p id="auth-message" style="color: var(--primary); font-size: 14px; text-align: center; margin-top: 10px;"></p>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', authHTML);
    }
}

// Món người học bày trên thanh đầu trang (window.hananoDecor ở theme.js), cạnh ảnh đại diện. Có món thì mới tải tranh.
let ornamentScript;
function showOrnament() {
    const menu = document.getElementById('header-user-menu');
    const shown = menu?.querySelector('.header-ornament');
    const item = window.hananoDecor?.get().header;
    if (!menu || shown?.dataset.item === item) return;
    shown?.remove();
    const art = window.HananoOrnaments?.ART[item];
    if (art) {
        menu.insertAdjacentHTML('afterbegin', `<a class="header-ornament" data-item="${item}" href="${getBasePath()}DailyUI/shop.html#kho-header" aria-label="Đổi món bày trên thanh đầu trang">${art}</a>`);
    } else if (item && !window.HananoOrnaments && !ornamentScript) {
        ornamentScript = document.createElement('script');
        ornamentScript.src = `${getBasePath()}Global/ornaments.js`;
        ornamentScript.addEventListener('load', showOrnament);
        document.head.append(ornamentScript);
    }
}
window.addEventListener('hanano-decor', showOrnament);

// Hiệu ứng bay (Global/air.js) chỉ tải khi đang dùng một hiệu ứng và không tắt ở Cài đặt, sau khi trang đã hiện xong.
let airScript;
function loadAir() {
    if (airScript || !window.hananoDecor?.get().air || !window.hananoAir.on()) return;
    if (document.readyState !== 'complete') return window.addEventListener('load', loadAir, { once: true });
    airScript = document.createElement('script');
    airScript.src = `${getBasePath()}Global/air.js`;
    document.head.append(airScript);
}
window.addEventListener('hanano-decor', loadAir);

// Người học có thể đã đổi món ở máy khác, nên mười phút hỏi lại máy chủ một lần.
async function syncDecor() {
    const decor = window.hananoDecor, at = decor?.get().at, revision = authRevision;
    if (!decor || Math.abs(Date.now() - at) < 600000) return;
    try {
        const res = await fetchWithAuth('/api/daily-exercise/decor');
        const latest = res.ok && await res.json();
        // Trong lúc chờ, người học có thể đã đăng xuất hoặc vừa đổi món ở Kho đồ.
        if (latest && revision === authRevision && at === decor.get().at) decor.save(latest);
    } catch { /* mất mạng: giữ món đang có */ }
}

// ==========================================
// 3. EVENT DELEGATION (LẮNG NGHE TOÀN TRANG)
// ==========================================
document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.getElementById('auth-modal')?.classList.contains('show')) {
        closeAuthModal();
    } else if (document.getElementById('user-dropdown-menu')?.classList.contains('show')) {
        setAccountMenuOpen(false);
        document.getElementById('user-avatar-btn').focus();
    } else if (document.getElementById('app-sidebar')?.classList.contains('show')) {
        setSidebarOpen(false, true);
    }
});

function setAccountMenuOpen(open) {
    document.getElementById('user-dropdown-menu')?.classList.toggle('show', open);
    document.getElementById('user-avatar-btn')?.setAttribute('aria-expanded', String(open));
}

document.addEventListener('click', (e) => {
    // 0. Tạo thư mục mới từ Sidebar
    if (e.target.closest('#btn-sidebar-create-folder')) {
        e.preventDefault();
        handleCreateFolderFromSidebar();
        return;
    }

    // 1. Sidebar Toggle
    const sidebarToggle = e.target.closest('#sidebar-toggle');
    if (sidebarToggle || e.target.closest('#sidebar-overlay')) {
        const open = sidebarToggle?.getAttribute('aria-expanded') === 'false';
        setSidebarOpen(open, !open);
    }

    const practiceToggle = e.target.closest('.nav-parent[aria-controls]');
    if (practiceToggle) {
        const open = practiceToggle.getAttribute('aria-expanded') === 'false';
        practiceToggle.setAttribute('aria-expanded', String(open));
        document.getElementById(practiceToggle.getAttribute('aria-controls')).hidden = !open;
    }

    // 2. User Menu Dropdown
    const avatarBtn = e.target.closest('#user-avatar-btn');
    const userDropdown = document.getElementById('user-dropdown-menu');
    if (avatarBtn) {
        e.stopPropagation();
        if (userDropdown) setAccountMenuOpen(!userDropdown.classList.contains('show'));
    } else if (userDropdown && !userDropdown.contains(e.target)) {
        setAccountMenuOpen(false);
    }

    // Chuyển nhanh sáng/tối; menu giữ mở để thấy ngay kết quả.
    if (e.target.closest('#btn-toggle-theme')) {
        window.nihongoTheme?.set(window.nihongoTheme.isDark() ? 'light' : 'dark');
    }

    // 3. ĐĂNG XUẤT (ĐÃ SỬA LẠI ĐỂ GỌI API LOGOUT BẰNG FETCH_WITH_AUTH)
    if (e.target.closest('#btn-logout')) {
        const btnLogout = e.target.closest('#btn-logout');
        btnLogout.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xử lý...';
        btnLogout.disabled = true;
        withSessionCookie(async () => {
            const res = await cookieRequest('/api/auth/logout', undefined, sessionId, accessToken);
            if (!res.ok) throw new Error('Logout failed');
            forgetSession({ notifyTabs: true });
            window.location.href = getBasePath() + 'index.html'; // Đẩy về trang chủ an toàn
        }).catch(() => {
            btnLogout.disabled = false;
            btnLogout.textContent = 'Đăng xuất';
            window.showToast('Chưa thể đăng xuất. Vui lòng thử lại.', 'error');
        });
    }

    // --- CÁC NÚT CỦA FORM AUTH ---
    if (e.target.closest('#btn-show-login')) openAuthModal(true);
    if (e.target.closest('#btn-show-register')) openAuthModal(false);

    if (e.target.closest('#close-auth-modal') || e.target.classList.contains('auth-modal-overlay')) {
        closeAuthModal();
    }

    if (e.target.closest('#auth-switch-link')) {
        e.preventDefault();
        isLoginMode = !isLoginMode;
        resetAuthForm();
        updateAuthModalUI();
    }

    if (e.target.closest('#toggle-password')) {
        const pwdInput = document.getElementById('auth-password');
        const eyeOpen = document.getElementById('eye-icon-open');
        const eyeClosed = document.getElementById('eye-icon-closed');
        if (pwdInput) {
            const isPwd = pwdInput.type === 'password';
            pwdInput.type = isPwd ? 'text' : 'password';
            document.getElementById('toggle-password').setAttribute('aria-label', isPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
            if (eyeOpen) eyeOpen.style.display = isPwd ? 'none' : 'block';
            if (eyeClosed) eyeClosed.style.display = isPwd ? 'block' : 'none';
        }
    }

    if (e.target.closest('#btn-get-otp')) handleGetOTP(e.target.closest('#btn-get-otp'));
    if (e.target.closest('#auth-submit-btn')) handleSubmitAuth(e.target.closest('#auth-submit-btn'));
});

// ==========================================
// 4. LOGIC GIAO DIỆN AUTH
// ==========================================
function openAuthModal(isLogin) {
    const authModal = document.getElementById('auth-modal');
    if (!authModal) return;
    if (!authModal.classList.contains('show')) authReturnFocus = document.activeElement;
    authModal.classList.add('show');
    const workspace = document.querySelector('.app-layout, .history-page-wrapper');
    if (workspace) workspace.inert = true;
    isLoginMode = isLogin;
    resetAuthForm();
    updateAuthModalUI();
    document.getElementById('auth-username').focus();
}

function closeAuthModal() {
    const authModal = document.getElementById('auth-modal');
    if (!authModal?.classList.contains('show')) return;

    authModal.classList.remove('show');
    const workspace = document.querySelector('.app-layout, .history-page-wrapper');
    if (workspace) workspace.inert = false;
    const focusTarget = authReturnFocus?.getClientRects().length ? authReturnFocus : document.getElementById('user-avatar-btn');
    focusTarget?.focus();
    authReturnFocus = null;
}

function resetAuthForm() {
    document.getElementById('auth-username').value = '';
    document.getElementById('auth-password').value = '';
    const regEmail = document.getElementById('reg-email');
    if (regEmail) regEmail.value = '';
    const regOtp = document.getElementById('reg-otp');
    if (regOtp) regOtp.value = '';

    const otpMsg = document.getElementById('otp-message');
    if (otpMsg) {
        otpMsg.innerText = '';
        otpMsg.style.display = 'none';
    }

    const pwdInput = document.getElementById('auth-password');
    const eyeOpen = document.getElementById('eye-icon-open');
    const eyeClosed = document.getElementById('eye-icon-closed');
    if (pwdInput) {
        pwdInput.type = 'password';
        document.getElementById('toggle-password').setAttribute('aria-label', 'Hiện mật khẩu');
        if (eyeOpen) eyeOpen.style.display = 'block';
        if (eyeClosed) eyeClosed.style.display = 'none';
    }
}

function updateAuthModalUI() {
    const authTitle = document.getElementById('auth-title');
    const authSubmitBtn = document.getElementById('auth-submit-btn');
    const authSwitchText = document.getElementById('auth-switch-text');
    const authSwitchLink = document.getElementById('auth-switch-link');
    const registerFields = document.getElementById('register-fields');
    const authMessage = document.getElementById('auth-message');

    if (authMessage) authMessage.innerText = '';

    if (isLoginMode) {
        document.getElementById('auth-password').autocomplete = 'current-password';
        if (authTitle) authTitle.innerText = 'Đăng nhập';
        if (authSubmitBtn) authSubmitBtn.innerText = 'Đăng nhập';
        if (authSwitchText) authSwitchText.innerText = 'Chưa có tài khoản?';
        if (authSwitchLink) authSwitchLink.innerText = 'Đăng ký ngay';
        if (registerFields) {
            registerFields.style.display = 'none';
            registerFields.classList.remove('show');
        }
    } else {
        document.getElementById('auth-password').autocomplete = 'new-password';
        if (authTitle) authTitle.innerText = 'Đăng ký Tài khoản';
        if (authSubmitBtn) authSubmitBtn.innerText = 'Đăng ký';
        if (authSwitchText) authSwitchText.innerText = 'Đã có tài khoản?';
        if (authSwitchLink) authSwitchLink.innerText = 'Đăng nhập';
        if (registerFields) {
            registerFields.style.display = 'block';
            registerFields.classList.add('show');
        }
    }
}

async function handleGetOTP(btn) {
    const email = document.getElementById('reg-email').value.trim();
    const otpMessage = document.getElementById('otp-message');
    if (otpMessage) { otpMessage.innerText = ''; otpMessage.style.display = 'none'; }

    if (!email) {
        otpMessage.style.display = 'block';
        otpMessage.innerText = "Vui lòng nhập email trước khi lấy mã!";
        otpMessage.style.color = 'var(--primary)';
        return;
    }

    btn.innerText = 'Đang gửi...';
    btn.disabled = true;

    try {
        const res = await fetch('/api/auth/send-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        const data = await res.json();

        if (res.ok) {
            otpMessage.style.display = 'block';
            otpMessage.innerText = data.message;
            otpMessage.style.color = 'var(--ds-moss)';
            let countdown = 60;
            const timer = setInterval(() => {
                btn.innerText = `Chờ ${countdown}s`;
                countdown--;
                if (countdown < 0) {
                    clearInterval(timer);
                    btn.innerText = 'Lấy lại mã';
                    btn.disabled = false;
                }
            }, 1000);
        } else {
            otpMessage.style.display = 'block';
            otpMessage.innerText = data.error;
            otpMessage.style.color = 'var(--primary)';
            btn.innerText = 'Lấy mã';
            btn.disabled = false;
        }
    } catch (err) {
        otpMessage.style.display = 'block';
        otpMessage.innerText = 'Lỗi kết nối máy chủ!';
        otpMessage.style.color = 'var(--primary)';
        btn.innerText = 'Lấy mã';
        btn.disabled = false;
    }
}

async function handleSubmitAuth(btn) {
    const username = document.getElementById('auth-username').value.trim();
    const password = document.getElementById('auth-password').value.trim();
    const email = document.getElementById('reg-email')?.value.trim() || '';
    const otp = document.getElementById('reg-otp')?.value.trim() || '';
    const authMessage = document.getElementById('auth-message');

    if (!username || !password || (!isLoginMode && !email)) {
        authMessage.innerText = 'Vui lòng điền đầy đủ thông tin!';
        return;
    }
    if (!isLoginMode && !otp) {
        authMessage.innerText = 'Vui lòng nhập mã OTP xác nhận!';
        return;
    }

    const originalBtnText = btn.innerText;
    btn.innerText = 'Đang xử lý...';
    btn.disabled = true;

    const endpoint = isLoginMode ? '/api/auth/login' : '/api/auth/register';
    const bodyData = isLoginMode ? { username, password } : { username, password, email, otp };

    try {
        const { ok, data } = isLoginMode
            ? await signIn(endpoint, bodyData)
            : await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(bodyData)
            }).then(async (response) => ({ ok: response.ok, data: await response.json() }));

        if (ok) {
            if (isLoginMode) {
                closeAuthModal();
                if (typeof loadSearchHistory === 'function') loadSearchHistory();
            } else {
                authMessage.innerText = 'Đăng ký thành công! Vui lòng đăng nhập.';
                authMessage.style.color = 'var(--ds-moss)';
                setTimeout(() => document.getElementById('auth-switch-link').click(), 1500);
            }
        } else {
            authMessage.innerText = data.error;
            authMessage.style.color = 'var(--primary)';
        }
    } catch (error) {
        authMessage.innerText = 'Lỗi kết nối máy chủ!';
    } finally {
        btn.innerText = originalBtnText;
        btn.disabled = false;
    }
}

// ==========================================
// 5. CÁC HÀM GLOBAL (TOAST, CONFIRM, CHECK LOGIN)
// ==========================================
window.checkLoginStatus = function () {
    const signedIn = window.authSession.isSignedIn();
    const username = sessionProfile?.username;
    const authButtons = document.getElementById('header-auth-buttons');
    const userMenu = document.getElementById('header-user-menu');
    const dropdownUsername = document.getElementById('dropdown-username');
    const avatarBtn = document.getElementById('user-avatar-btn');
    const dropdownRole = document.getElementById('user-dropdown-role');
    const adminLink = document.getElementById('nav-admin-link');

    if (signedIn && authButtons && userMenu) {
        authButtons.style.display = 'none';
        userMenu.style.display = 'block';
        if (dropdownUsername) dropdownUsername.innerText = username;

        const avatarUrl = safeMediaUrl(sessionProfile.avatar);
        if (avatarUrl) {
            const image = document.createElement('img');
            image.src = avatarUrl;
            image.alt = '';
            image.className = 'user-avatar-image';
            image.width = 36;
            image.height = 36;
            avatarBtn.replaceChildren(image);
        } else {
            avatarBtn.textContent = username?.charAt(0).toUpperCase() || '?';
        }

        const userRole = sessionProfile.role || 'user';
        if (userRole === 'admin') {
            if (dropdownRole) {
                dropdownRole.innerText = 'Quản trị viên';
                dropdownRole.style.color = 'var(--ds-shu-deep)';
                dropdownRole.style.fontWeight = 'bold';
            }
            if (adminLink) adminLink.style.display = 'flex';
        } else {
            if (dropdownRole) {
                dropdownRole.innerText = 'Học viên';
            }
            if (adminLink) adminLink.style.display = 'none';
        }
    } else if (authButtons && userMenu) {
        authButtons.style.display = 'flex';
        userMenu.style.display = 'none';
        if (adminLink) adminLink.style.display = 'none';
    }

    if (signedIn) {
        window.loadSidebarFolders();
        syncDecor();
    } else {
        const folderListContainer = document.getElementById('sidebar-folders-list');
        if (folderListContainer) folderListContainer.innerHTML = '';
    }
};

function safeMediaUrl(value) {
    if (typeof value !== 'string' || !value) return '';
    try {
        const url = new URL(value, window.location.origin);
        return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch {
        return '';
    }
}
window.safeMediaUrl = safeMediaUrl;

window.escapeHtml = function (value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
};

window.textFromHtml = function (html) {
    const template = document.createElement('template');
    template.innerHTML = String(html ?? '');
    return template.content.textContent.trim();
};

window.safeFlashcardHtml = function (html) {
    if (!window.DOMPurify) return window.escapeHtml(html);
    return window.DOMPurify.sanitize(String(html ?? ''), {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['form', 'input', 'textarea', 'button', 'select', 'iframe']
    });
};

window.showToast = function (message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const kind = ['success', 'error', 'warning', 'info'].includes(type) ? type : 'info';
    toast.className = 'toast ' + kind;
    const icon = document.createElement('i');
    icon.className = 'fa-solid ' + ({ error: 'fa-circle-xmark', warning: 'fa-triangle-exclamation' }[kind] || 'fa-circle-check');
    icon.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.textContent = message;
    toast.append(icon, text);
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
};

// options: { okLabel, cancelLabel } name the buttons after the action ("Xóa câu" rather than "Đồng ý").
// Focus starts on Hủy, stays inside the box (Tab), Esc cancels, and goes back where it was when the box closes.
window.showConfirm = function (title, message, options = {}) {
    return new Promise((resolve) => {
        const modal = document.getElementById('confirm-modal');
        if (!modal) return resolve(false);
        const ok = document.getElementById('confirm-ok-btn');
        const cancel = document.getElementById('confirm-cancel-btn');
        const returnFocus = document.activeElement;
        document.getElementById('confirm-title').innerText = title || "Xác nhận";
        document.getElementById('confirm-message').innerText = message || "Bạn có chắc chắn không?";
        ok.textContent = options.okLabel || 'Đồng ý';
        cancel.textContent = options.cancelLabel || 'Hủy bỏ';
        modal.style.display = 'flex';
        cancel.focus();

        const onKey = (event) => {
            if (event.key === 'Escape') { event.preventDefault(); cleanup(false); }
            if (event.key === 'Tab') { event.preventDefault(); (document.activeElement === ok ? cancel : ok).focus(); }
        };
        document.addEventListener('keydown', onKey, true);

        const cleanup = (value) => {
            modal.style.display = 'none';
            modal.onclick = null;
            modal.ontouchend = null;
            ok.onclick = null;
            cancel.onclick = null;
            document.removeEventListener('keydown', onKey, true);
            if (returnFocus?.isConnected) returnFocus.focus();
            resolve(value);
        };

        ok.onclick = () => cleanup(true);
        cancel.onclick = () => cleanup(false);

        modal.onclick = (e) => {
            if (e.target === modal) cleanup(false);
        };
        modal.ontouchend = (e) => {
            if (e.target === modal) {
                e.preventDefault();
                cleanup(false);
            }
        };
    });
};

window.showPrompt = function (title, message, defaultValue = "") {
    return new Promise((resolve) => {
        const modal = document.getElementById('input-modal');
        const inputField = document.getElementById('custom-prompt-input');
        if (!modal) return resolve(null);
        document.getElementById('input-modal-title').innerText = title || "Nhập thông tin";
        document.getElementById('input-modal-message').innerText = message || "Vui lòng nhập:";
        inputField.value = defaultValue;
        modal.style.display = 'flex';
        inputField.focus();

        const cleanup = (value) => {
            modal.style.display = 'none';
            modal.onclick = null;
            modal.ontouchend = null;
            document.getElementById('input-ok-btn').onclick = null;
            document.getElementById('input-cancel-btn').onclick = null;
            inputField.onkeydown = null;
            resolve(value);
        };

        document.getElementById('input-ok-btn').onclick = () => cleanup(inputField.value.trim());
        document.getElementById('input-cancel-btn').onclick = () => cleanup(null);
        inputField.onkeydown = (e) => { if (e.key === 'Enter') cleanup(inputField.value.trim()); };

        modal.onclick = (e) => {
            if (e.target === modal) cleanup(null);
        };
        modal.ontouchend = (e) => {
            if (e.target === modal) {
                e.preventDefault();
                cleanup(null);
            }
        };
    });
};

// ==========================================
// 6. GOOGLE AUTHENTICATION
// ==========================================
window.addEventListener('load', () => { setTimeout(renderGoogleButton, 500); });

async function renderGoogleButton() {
    const container = document.getElementById('google-btn-container');
    if (!container || !window.google?.accounts?.id || window.authSession.isSignedIn()) return;
    try {
        const configRes = await fetch('/api/config');
        const configData = await configRes.json();

        if (window.google && window.google.accounts) {
            google.accounts.id.initialize({
                client_id: configData.googleClientId,
                callback: handleGoogleLogin
            });
            if (container) {
                google.accounts.id.renderButton(container, { theme: "outline", size: "large", type: "standard", shape: "rectangular", text: "signin_with", logo_alignment: "left" });
            }
        }
    } catch (error) { console.error("Lỗi tải Google config:", error); }
}

async function handleGoogleLogin(response) {
    try {
        const { ok, data } = await signIn('/api/auth/google', { credential: response.credential });
        if (ok) window.location.reload();
        else showToast('Đăng nhập Google thất bại: ' + data.error, 'error');
    } catch {
        showToast('Lỗi kết nối tới máy chủ', 'error');
    }
}

let googleSdkRequest;
function loadGoogleSdk() {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!googleSdkRequest) {
        googleSdkRequest = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.addEventListener('load', resolve, { once: true });
            script.addEventListener('error', () => {
                script.remove();
                googleSdkRequest = null;
                reject(new Error('Chưa tải được xác thực Google. Vui lòng thử lại.'));
            }, { once: true });
            document.head.append(script);
        });
    }
    return googleSdkRequest;
}

async function renderGoogleDeletionButton(container, onCredential, targetUserId) {
    const response = await fetchWithAuth('/api/auth/account/delete-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetUserId ? { targetUserId } : {})
    });
    if (!response.ok) throw new Error('Chưa thể chuẩn bị xác thực Google.');
    const { nonce, googleClientId } = await response.json();
    await loadGoogleSdk();
    if (!container.isConnected) return;
    const google = window.google.accounts.id;
    google.initialize({
        client_id: googleClientId,
        nonce,
        auto_select: false,
        callback: ({ credential }) => {
            if (container.isConnected && credential) onCredential(credential);
        }
    });
    container.replaceChildren();
    google.renderButton(container, { theme: 'outline', size: 'large', type: 'standard', text: 'signin_with' });
}

window.requestAccountDeletion = function (message, targetUserId) {
    if (document.querySelector('.account-deletion-dialog')) return Promise.resolve(null);
    const dialog = document.createElement('dialog');
    dialog.className = 'account-deletion-dialog';
    dialog.setAttribute('aria-labelledby', 'account-deletion-title');
    dialog.setAttribute('aria-describedby', 'account-deletion-message');
    dialog.innerHTML = `
        <form>
            <h2 id="account-deletion-title">Xác thực để xóa tài khoản</h2>
            <p id="account-deletion-message"></p>
            <label class="account-deletion-password" hidden>
                Mật khẩu hiện tại
                <input type="password" autocomplete="current-password" maxlength="100">
            </label>
            <div class="account-deletion-google" hidden></div>
            <p class="account-deletion-status" role="status"></p>
            <div class="account-deletion-actions">
                <button type="button" class="btn-outline" data-cancel autofocus>Hủy</button>
                <button type="submit" class="btn-fill" disabled>Xóa tài khoản</button>
            </div>
        </form>`;
    dialog.querySelector('#account-deletion-message').textContent = message;
    const passwordInput = dialog.querySelector('input');
    const confirm = dialog.querySelector('[type=submit]');
    const googleContainer = dialog.querySelector('.account-deletion-google');
    const status = dialog.querySelector('.account-deletion-status');
    let proof = null;
    let googleCredential;

    document.body.append(dialog);
    dialog.showModal();
    if (window.authSession.getProfile()?.google_id) {
        googleContainer.hidden = false;
        status.textContent = 'Đang tải xác thực Google…';
        renderGoogleDeletionButton(googleContainer, (credential) => {
            googleCredential = credential;
            status.textContent = 'Đã nhận xác thực Google. Bấm Xóa tài khoản để tiếp tục.';
            confirm.disabled = false;
        }, targetUserId).then(() => {
            if (!googleCredential) status.textContent = 'Xác thực lại bằng tài khoản Google đã liên kết.';
        }).catch((error) => { status.textContent = error.message; });
    } else {
        passwordInput.closest('label').hidden = false;
        passwordInput.required = true;
        passwordInput.addEventListener('input', () => { confirm.disabled = !passwordInput.value; });
    }

    return new Promise((resolve) => {
        dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
        dialog.querySelector('form').addEventListener('submit', (event) => {
            event.preventDefault();
            if (confirm.disabled) return;
            proof = googleCredential ? { googleCredential } : { password: passwordInput.value };
            dialog.close();
        });
        dialog.addEventListener('close', () => {
            dialog.remove();
            resolve(proof);
        }, { once: true });
    });
};

async function fetchWithAuth(url, options = {}) {
    const target = new URL(url, window.location.href);
    if (target.origin !== window.location.origin) throw new TypeError('Yêu cầu xác thực phải cùng origin.');
    await window.authSession.ready;
    const revision = authRevision;
    if (accessToken && accessExpiresAt <= Date.now()) await refreshSession();
    if (revision !== authRevision) return Response.json({ error: 'SessionRevoked' }, { status: 401 });

    const headers = new Headers(options.headers);
    const send = (token) => {
        if (token) headers.set('Authorization', `Bearer ${token}`);
        else headers.delete('Authorization');
        return fetch(target, { ...options, headers });
    };

    const sentToken = accessToken;
    let response = await send(sentToken);
    if (revision !== authRevision) return Response.json({ error: 'SessionRevoked' }, { status: 401 });
    if (!sentToken || response.status !== 401) return response;

    let error = await response.clone().json().catch(() => ({}));
    if (error.error === 'TokenExpired') {
        const renewed = sentToken !== accessToken || await refreshSession();
        if (renewed && revision === authRevision && accessToken) {
            response = await send(accessToken);
            if (response.status === 401) error = await response.clone().json().catch(() => ({}));
        }
    }
    if (response.status === 401 && error.error === 'SessionRevoked' && revision === authRevision) forgetSession();
    return response;
}

window.fetchWithAuth = fetchWithAuth;

// =========================================================
// HÀM HIỂN THỊ THÔNG BÁO YÊU CẦU ĐĂNG NHẬP VÀ ĐIỀU HƯỚNG
// =========================================================
window.showAuthRedirectModal = function (message) {
    if (document.getElementById('auth-redirect-modal')) return;

    const basePath = getBasePath();
    const modalHTML = `
        <div id="auth-redirect-modal" class="confirm-modal-overlay" style="display: flex; z-index: 9999;">
            <div class="confirm-box" style="animation: scaleUp 0.3s ease;">
                <div class="confirm-icon" style="color: var(--ds-shu);"><i class="fa-solid fa-circle-exclamation"></i></div>
                <h3>Yêu cầu đăng nhập</h3>
                <p id="auth-redirect-message"></p>
                <div class="confirm-buttons" style="justify-content: center;">
                    <button id="auth-redirect-close-btn" class="btn-ok" style="background: var(--ds-ink); border: none; padding: 10px 20px; color: var(--ds-surface); border-radius: 8px; font-weight: bold; cursor: var(--ds-cursor-pointer, pointer);">Đăng nhập ngay</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    document.getElementById('auth-redirect-message').textContent = message;

    let redirected = false;
    const redirectToLogin = () => {
        if (redirected) return;
        redirected = true;
        const modal = document.getElementById('auth-redirect-modal');
        if (modal) modal.remove();
        window.location.href = basePath + 'index.html?action=login';
    };

    const timer = setTimeout(redirectToLogin, 2000);

    document.getElementById('auth-redirect-close-btn').onclick = () => {
        clearTimeout(timer);
        redirectToLogin();
    };
};

// =========================================================
// 7. HỆ THỐNG PHÁT ÂM TỰ ĐỘNG (WEB SPEECH API CORE ENGINE)
// =========================================================
// Tiếng Nhật ưu tiên giọng Azure của máy chủ (/api/tts). Khi máy chủ từ chối (hết hạn mức tháng,
// chưa cấu hình, lỗi mạng) trang dùng Web Speech và chỉ thử lại Azure sau một phút.
let serverSpeech = null;
let serverSpeechRetryAt = 0;

// Tốc độ đọc do người học chọn ở trang Cài đặt (SettingsUI), lưu trên trình duyệt này.
const SPEECH_RATE_KEY = 'nihongo.speechRate';
const SPEECH_RATES = [
    { value: '0.7', label: 'Chậm · 0,7×' },
    { value: '0.9', label: 'Vừa · 0,9× (mặc định)' },
    { value: '1', label: 'Tự nhiên · 1×' }
];
function speechRate() {
    try {
        const saved = localStorage.getItem(SPEECH_RATE_KEY);
        if (SPEECH_RATES.some(rate => rate.value === saved)) return Number(saved);
    } catch { /* storage blocked: use the default */ }
    return 0.9;
}

window.speakText = function (text, langCode, lifecycle = {}) {
    window.stopSpeaking();
    if (!text || !text.trim()) return null;

    // Loại bỏ các thẻ HTML
    const cleanText = window.textFromHtml(text).trim();
    const japanese = langCode === 'ja' || langCode === 'ja-JP';
    if (japanese && cleanText && [...cleanText].length <= 500 && Date.now() >= serverSpeechRetryAt) {
        const audio = new Audio('/api/tts?text=' + encodeURIComponent(cleanText));
        serverSpeech = audio;
        audio.playbackRate = lifecycle.rate ?? speechRate();
        audio.addEventListener('playing', () => lifecycle.onstart?.(), { once: true });
        audio.addEventListener('ended', () => {
            if (serverSpeech === audio) serverSpeech = null;
            lifecycle.onend?.();
        });
        audio.addEventListener('error', () => {
            if (serverSpeech !== audio) return;
            serverSpeech = null;
            serverSpeechRetryAt = Date.now() + 60000;
            if (!speakWithBrowser(cleanText, 'ja-JP', lifecycle)) lifecycle.onerror?.();
        });
        audio.play().catch(error => {
            if (error.name !== 'NotAllowedError' || serverSpeech !== audio) return;
            serverSpeech = null;
            lifecycle.onerror?.();
        });
        return audio;
    }
    return speakWithBrowser(cleanText, langCode, lifecycle);
};

function speakWithBrowser(cleanText, langCode, lifecycle) {
    if (!window.speechSynthesis) {
        console.warn("Speech Synthesis không được hỗ trợ trên trình duyệt này.");
        return null;
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = lifecycle.rate ?? speechRate();

    // Thiết lập thuộc tính ngôn ngữ
    let lang = 'ja-JP';
    if (langCode === 'vi' || langCode === 'vi-VN') {
        lang = 'vi-VN';
    } else if (langCode === 'ja' || langCode === 'ja-JP') {
        lang = 'ja-JP';
    } else if (langCode === 'en' || langCode === 'en-US') {
        lang = 'en-US';
    } else {
        lang = langCode;
    }
    utterance.lang = lang;

    // Ưu tiên chọn giọng đọc tự nhiên chuẩn bản xứ
    const voices = window.speechSynthesis.getVoices();
    let selectedVoice = null;

    const langVoices = voices.filter(v => v.lang.toLowerCase().replace('_', '-') === lang.toLowerCase());

    if (langVoices.length > 0) {
        // Giọng neural (Microsoft "Online (Natural)") tự nhiên hơn giọng Google cài sẵn trong Chrome.
        selectedVoice = ['natural', 'online', 'google'].map(word => langVoices.find(v => v.name.toLowerCase().includes(word)))
            .find(Boolean) || langVoices[0];
        utterance.voice = selectedVoice;
    } else {
        // Fallback: Tìm giọng có mã ngôn ngữ tương tự
        const partialVoices = voices.filter(v => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
        if (partialVoices.length > 0) {
            utterance.voice = partialVoices[0];
        } else {
            console.warn(`Không tìm thấy gói giọng nói nào cho ngôn ngữ: ${lang}. Trình duyệt sẽ dùng giọng mặc định (có thể đọc sai).`);
        }
    }
    if (typeof lifecycle.onstart === 'function') utterance.onstart = lifecycle.onstart;
    if (typeof lifecycle.onend === 'function') utterance.onend = lifecycle.onend;
    if (typeof lifecycle.onerror === 'function') utterance.onerror = lifecycle.onerror;
    window.speechSynthesis.speak(utterance);
    return utterance;
}

window.stopSpeaking = function () {
    if (serverSpeech) {
        const audio = serverSpeech;
        serverSpeech = null;
        audio.pause();
    }
    if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
    }
};

window.ttsSupportedLanguages = {
    ja: false,
    vi: false
};

window.isLangSupported = function (langCode) {
    if (!window.speechSynthesis) return false;
    const voices = window.speechSynthesis.getVoices();
    let normalized = langCode.toLowerCase().replace('_', '-');
    let base = normalized.split('-')[0];
    return voices.some(v => {
        const vLang = v.lang.toLowerCase().replace('_', '-');
        return vLang === normalized || vLang === base || vLang.startsWith(normalized + '-') || vLang.startsWith(base + '-');
    });
};

window.checkTtsLanguagesSupport = function () {
    if (!window.speechSynthesis) return;

    // Máy chủ phát được tiếng Nhật kể cả khi trình duyệt không có giọng tiếng Nhật.
    const jaSupported = true;
    const viSupported = window.isLangSupported('vi-VN');

    window.ttsSupportedLanguages.ja = jaSupported;
    window.ttsSupportedLanguages.vi = viSupported;

    if (document.body) {
        if (!jaSupported) {
            document.body.classList.add('no-tts-ja');
        } else {
            document.body.classList.remove('no-tts-ja');
        }

        if (!viSupported) {
            document.body.classList.add('no-tts-vi');
        } else {
            document.body.classList.remove('no-tts-vi');
        }
    }

    document.dispatchEvent(new CustomEvent('ttsVoicesUpdated'));
};

// Khởi chạy nạp trước danh sách voices và kiểm tra hỗ trợ
if (window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    setTimeout(window.checkTtsLanguagesSupport, 100);

    if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = () => {
            window.speechSynthesis.getVoices();
            window.checkTtsLanguagesSupport();
        };
    }
}

// =========================================================
// HỆ THỐNG QUẢN LÝ THƯ MỤC SIDEBAR (FOLDERS CORE LOGIC)
// =========================================================
window.loadSidebarFolders = async function () {
    const folderListContainer = document.getElementById('sidebar-folders-list');
    if (!folderListContainer) return;

    if (!window.authSession.isSignedIn()) {
        folderListContainer.innerHTML = '';
        return;
    }

    try {
        const revision = window.authSession.revision();
        const basePath = getBasePath();
        const response = await window.fetchWithAuth('/api/folders');
        if (response.ok) {
            const data = await response.json();
            if (revision !== window.authSession.revision()) return;
            const urlParams = new URLSearchParams(window.location.search);
            const currentFolderId = urlParams.get('folderId');

            folderListContainer.innerHTML = data.folders.map(folder => {
                const isActive = currentFolderId && currentFolderId.toString() === folder.id.toString();
                const activeClass = isActive ? 'active' : '';
                const safeName = String(folder.name ?? '').replace(/[&<>"']/g, (char) => ({
                    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
                })[char]);
                return `
                    <a href="${basePath}FlashCard/flashcard.html?folderId=${folder.id}" class="nav-item sub-item ${activeClass}"${isActive ? ' aria-current="page"' : ''} title="${safeName}">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid ${isActive ? 'fa-folder-open' : 'fa-folder'}"></i></span>
                        <span class="nav-label nav-label--truncate">${safeName}</span>
                    </a>
                `;
            }).join('');
        }
    } catch (err) {
        console.error("Lỗi lấy danh sách thư mục sidebar:", err);
    }
};

async function handleCreateFolderFromSidebar() {
    const folderName = await window.showPrompt("Tạo thư mục mới", "Nhập tên thư mục:");
    if (!folderName || folderName.trim() === '') return;

    try {
        const response = await window.fetchWithAuth('/api/folders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: folderName })
        });
        const data = await response.json();
        if (response.ok) {
            window.showToast("Đã tạo thư mục thành công!", "success");
            await window.loadSidebarFolders();
            const basePath = getBasePath();
            window.location.href = `${basePath}FlashCard/flashcard.html?folderId=${data.folderId}`;
        } else {
            window.showToast(data.error || "Không thể tạo thư mục.", "error");
        }
    } catch (err) {
        window.showToast("Lỗi kết nối máy chủ.", "error");
    }
}


// Nút "Giao diện tối" trong menu tài khoản luôn khớp giao diện đang hiển thị.
function syncThemeToggle() {
    const button = document.getElementById('btn-toggle-theme');
    if (!button || !window.nihongoTheme) return;
    const dark = window.nihongoTheme.isDark();
    button.setAttribute('aria-pressed', String(dark));
    button.querySelector('i').className = dark ? 'fa-solid fa-moon' : 'fa-regular fa-moon';
}
window.addEventListener('nihongo-theme', syncThemeToggle);
document.addEventListener('DOMContentLoaded', syncThemeToggle);
