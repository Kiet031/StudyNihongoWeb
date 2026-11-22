/* =========================================================
   GLOBAL-UTIL.JS - HỆ THỐNG DÙNG CHUNG CHO TOÀN TRANG WEB
   Bao gồm: Layout (Header, Sidebar), Popup, Auth Modal, Google Login
========================================================= */

// Trạng thái Auth Form
let isLoginMode = true;
let authReturnFocus;

// Hàm hỗ trợ tìm basePath để link không bị lỗi khi ở thư mục con
function getBasePath() {
    const currentPath = window.location.pathname;
    const isSubFolder = currentPath.includes('/AIUI/') ||
        currentPath.includes('/FlashCard/') ||
        currentPath.includes('/HistoryUI/') ||
        currentPath.includes('/AdminUI/') ||
        currentPath.includes('/RssNews/') ||
        currentPath.includes('/MatchGame/') ||
        currentPath.includes('/ProfileUI/') ||
        currentPath.includes('/ReportUI/') ||
        currentPath.includes('/AboutUI/') ||
        currentPath.includes('/TranslateUI/');
    return isSubFolder ? '../' : './';
}

// ==========================================
// 1. KHỞI CHẠY KHI TẢI TRANG
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
    renderLayout(); // Bơm Header & Sidebar
    renderPopups(); // Bơm Auth Modal, Confirm, Toast

    checkLoginStatus(); // Cập nhật Avatar/User Menu
    if (localStorage.getItem('token')) {
        window.fetchUserProfile();
    }

    // Tự động mở Auth Modal nếu URL chứa action=login và chưa đăng nhập
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('action') === 'login' && !localStorage.getItem('token')) {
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
                    <button id="sidebar-toggle" class="icon-btn" type="button" aria-label="Menu Nihongo" aria-controls="app-sidebar" aria-expanded="false">
                        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h12M4 18h16"/></svg>
                    </button>
                    <a class="brand" href="${basePath}index.html"><span class="brand-mark" aria-hidden="true" lang="ja">日</span><span>Nihongo</span></a>
                </div>

                <nav class="top-navigation" aria-label="Lối tắt học tập">
                    <a href="${basePath}index.html" data-path="index.html">Tra cứu</a>
                    <a href="${basePath}AIUI/aiChat.html" data-path="aiChat.html">AI Sensei</a>
                    <a href="${basePath}FlashCard/flashcard.html" data-path="flashcard.html">Thẻ ghi nhớ</a>
                    <a href="${basePath}RssNews/news.html" data-path="news.html">Luyện đọc</a>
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
                            <button class="dropdown-item"><i class="fa-solid fa-gear"></i> Cài đặt</button>
                            <button class="dropdown-item text-danger" id="btn-logout"><i class="fa-solid fa-sign-out-alt"></i> Đăng xuất</button>
                        </div>
                    </div>
                </div>
            </header>
        `;
        appLayout.insertAdjacentHTML('afterbegin', headerHTML);
    }

    // --- BƠM SIDEBAR ---
    if (!document.getElementById('app-sidebar')) {
        const sidebarHTML = `
            <div class="sidebar-overlay" id="sidebar-overlay" aria-hidden="true"></div>
            <aside class="sidebar" id="app-sidebar" inert>
                <nav class="sidebar-nav" aria-label="Điều hướng chính">
                    <a href="${basePath}index.html" class="nav-item" data-path="index.html" style="text-decoration: none;">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-magnifying-glass"></i></span>
                        <span class="nav-label">Tra cứu</span>
                    </a>
                    <a href="${basePath}AIUI/aiChat.html" class="nav-item" data-path="aiChat.html" style="text-decoration: none;">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-robot"></i></span>
                        <span class="nav-label">AI Sensei</span>
                    </a>
                    <a href="${basePath}TranslateUI/translate.html" class="nav-item" data-path="translate.html" style="text-decoration: none;">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-language"></i></span>
                        <span class="nav-label">AI Dịch thuật</span>
                    </a>
                    
                    <hr style="border: 0; border-top: 1px solid var(--border-color); margin: 5px 15px;">
                    
                    <div class="nav-group">
                        <button class="nav-item nav-parent" type="button" aria-controls="practice-navigation" aria-expanded="false">
                            <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-book"></i></span>
                            <span class="nav-label">Góc Ôn Luyện</span>
                            <i aria-hidden="true" class="fa-solid fa-chevron-down nav-chevron"></i>
                        </button>
                        
                        <div class="nav-submenu" id="practice-navigation" hidden>
                            <a href="${basePath}FlashCard/flashcard.html" class="nav-item sub-item" data-path="flashcard.html" style="text-decoration: none;">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-sticky-note"></i></span>
                                <span class="nav-label">Thẻ Ghi Nhớ</span>
                            </a>
                            <a href="${basePath}MatchGame/matchword.html" class="nav-item sub-item" data-path="matchword.html" style="text-decoration: none;">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-puzzle-piece"></i></span>
                                <span class="nav-label">Ghép Thẻ</span>
                            </a>
                            <a href="${basePath}RssNews/news.html" class="nav-item sub-item" data-path="news.html" style="text-decoration: none;">
                                <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-newspaper"></i></span>
                                <span class="nav-label">Đọc báo</span>
                            </a>
                        </div>
                    </div>
                    
                    <hr style="border: 0; border-top: 1px solid var(--border-color); margin: 5px 15px;">
                    
                    <div class="sidebar-folders-section" style="padding: 0 5px; font-size: 16px; font-weight: 500; color: var(--text-muted);">
                        <div id="sidebar-folders-list" class="sidebar-folders-list" style="display: flex; flex-direction: column; gap: 5px; padding-left: 15px;">
                            <!-- Thư mục của tôi sẽ render động ở đây -->
                        </div>
                        <button id="btn-sidebar-create-folder" class="nav-item sub-item" style="width: 100%; margin-top: 15px;">
                            <span aria-hidden="true" class="nav-icon" style="margin-right: 8px;"><i class="fa-solid fa-folder-plus"></i></span>
                            <span class="nav-label" style="font-size: 16px;">Thư mục mới</span>
                        </button>
                    </div>
                    
                    <a href="${basePath}AdminUI/admin.html" class="nav-item" id="nav-admin-link" data-path="admin.html" style="text-decoration: none; display: none;">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-user-shield"></i></span>
                        <span class="nav-label">Quản trị viên</span>
                    </a>
                    
                    <hr style="border: 0; border-top: 1px solid var(--border-color); margin: 5px 15px;">
                    
                    <a href="${basePath}ReportUI/report.html" class="nav-item" data-path="report.html" style="text-decoration: none;">
                        <span aria-hidden="true" class="nav-icon"><i class="fa-solid fa-flag"></i></span>
                        <span class="nav-label">Báo cáo</span>
                    </a>
                    <a href="${basePath}AboutUI/about.html" class="nav-item" data-path="about.html" style="text-decoration: none;">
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
    document.querySelectorAll('.sidebar-nav [data-path], .top-navigation [data-path]').forEach(item => {
        const dataPath = item.dataset.path;

        if (page === dataPath && !(hasFolderId && dataPath === 'flashcard.html')) {
            item.classList.add('active');
            item.setAttribute('aria-current', 'page');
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

function renderPopups() {
    if (!document.getElementById('toast-container')) {
        document.body.insertAdjacentHTML('beforeend', `<div id="toast-container" class="toast-container"></div>`);
    }

    if (!document.getElementById('confirm-modal')) {
        document.body.insertAdjacentHTML('beforeend', `
            <div id="confirm-modal" class="confirm-modal-overlay">
                <div class="confirm-box">
                    <div class="confirm-icon"><i class="fa-solid fa-circle-exclamation"></i></div>
                    <h3 id="confirm-title">Xác nhận</h3>
                    <p id="confirm-message">Bạn có chắc chắn không?</p>
                    <div class="confirm-buttons">
                        <button id="confirm-cancel-btn" class="btn-cancel">Hủy bỏ</button>
                        <button id="confirm-ok-btn" class="btn-ok">Đồng ý</button>
                    </div>
                </div>
            </div>
            
            <div id="input-modal" class="confirm-modal-overlay">
                <div class="confirm-box">
                    <div class="confirm-icon" style="color: #6c5ce7;"><i class="fa-solid fa-file-signature"></i></div>
                    <h3 id="input-modal-title">Nhập thông tin</h3>
                    <p id="input-modal-message">Vui lòng nhập:</p>
                    <input type="text" id="custom-prompt-input" class="auth-input" style="width: 100%; margin-bottom: 20px; text-align: center;" autocomplete="off">
                    <div class="confirm-buttons">
                        <button id="input-cancel-btn" class="btn-cancel">Hủy</button>
                        <button id="input-ok-btn" class="btn-ok" style="background: #6c5ce7;">Hoàn tất</button>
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
                        <span style="color: var(--text-muted); font-size: 14px; background: white; padding: 0 10px; position: relative; z-index: 2;">HOẶC</span>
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

    // 3. ĐĂNG XUẤT (ĐÃ SỬA LẠI ĐỂ GỌI API LOGOUT BẰNG FETCH_WITH_AUTH)
    if (e.target.closest('#btn-logout')) {
        const btnLogout = e.target.closest('#btn-logout');
        btnLogout.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xử lý...';

        // Gọi lên server để xóa Refresh Token
        window.fetchWithAuth('/api/auth/logout', { method: 'POST' })
            .catch(err => console.error("Lỗi logout server", err))
            .finally(() => {
                localStorage.clear(); // Xóa sạch sẽ toàn bộ token và thông tin user
                window.location.href = getBasePath() + 'index.html'; // Đẩy về trang chủ an toàn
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
            otpMessage.style.color = '#2ed573';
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
        const response = await fetch(`${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyData)
        });
        const data = await response.json();

        if (response.ok) {
            if (isLoginMode) {
                localStorage.setItem('token', data.accessToken);
                localStorage.setItem('refreshToken', data.refreshToken);
                localStorage.setItem('username', data.username);
                if (data.avatar) localStorage.setItem('avatar', data.avatar);
                checkLoginStatus();
                document.dispatchEvent(new Event('nihongo:auth-changed'));
                closeAuthModal();
                if (typeof loadSearchHistory === 'function') loadSearchHistory();
                window.fetchUserProfile();
            } else {
                authMessage.innerText = 'Đăng ký thành công! Vui lòng đăng nhập.';
                authMessage.style.color = '#2ed573';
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
    const token = localStorage.getItem('token');
    const username = localStorage.getItem('username');
    const authButtons = document.getElementById('header-auth-buttons');
    const userMenu = document.getElementById('header-user-menu');
    const dropdownUsername = document.getElementById('dropdown-username');
    const avatarBtn = document.getElementById('user-avatar-btn');
    const dropdownRole = document.getElementById('user-dropdown-role');
    const adminLink = document.getElementById('nav-admin-link');

    if (token && username && authButtons && userMenu) {
        authButtons.style.display = 'none';
        userMenu.style.display = 'block';
        if (dropdownUsername) dropdownUsername.innerText = username;

        const avatarUrl = localStorage.getItem('avatar');
        if (avatarUrl && avatarUrl !== 'undefined' && avatarUrl !== 'null') {
            avatarBtn.innerHTML = `<img src="${avatarUrl}" alt="Avatar" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover;">`;
        } else {
            avatarBtn.innerText = username.charAt(0).toUpperCase();
        }

        const userRole = localStorage.getItem('role') || 'user';
        if (userRole === 'admin') {
            if (dropdownRole) {
                dropdownRole.innerText = 'Quản trị viên';
                dropdownRole.style.color = '#ff4757';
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

    if (token) {
        window.loadSidebarFolders();
    } else {
        const folderListContainer = document.getElementById('sidebar-folders-list');
        if (folderListContainer) folderListContainer.innerHTML = '';
    }
};

window.fetchUserProfile = async function () {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
        const res = await window.fetchWithAuth('/api/auth/me');
        if (res.ok) {
            const data = await res.json();
            localStorage.setItem('role', data.role);
            if (data.avatar) localStorage.setItem('avatar', data.avatar);
            window.checkLoginStatus();
        }
    } catch (err) {
        console.error("❌ Lỗi lấy thông tin vai trò cá nhân:", err);
    }
};

window.showToast = function (message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    let icon = type === 'error' ? 'fa-circle-xmark' : (type === 'warning' ? 'fa-triangle-exclamation' : 'fa-check-circle');
    toast.innerHTML = `<i class="fa-solid ${icon}"></i><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
};

window.showConfirm = function (title, message) {
    return new Promise((resolve) => {
        const modal = document.getElementById('confirm-modal');
        if (!modal) return resolve(false);
        document.getElementById('confirm-title').innerText = title || "Xác nhận";
        document.getElementById('confirm-message').innerText = message || "Bạn có chắc chắn không?";
        modal.style.display = 'flex';

        const cleanup = (value) => {
            modal.style.display = 'none';
            modal.onclick = null;
            modal.ontouchend = null;
            document.getElementById('confirm-ok-btn').onclick = null;
            document.getElementById('confirm-cancel-btn').onclick = null;
            resolve(value);
        };

        document.getElementById('confirm-ok-btn').onclick = () => cleanup(true);
        document.getElementById('confirm-cancel-btn').onclick = () => cleanup(false);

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
    try {
        const configRes = await fetch('/api/config');
        const configData = await configRes.json();

        if (window.google && window.google.accounts) {
            google.accounts.id.initialize({
                client_id: configData.googleClientId,
                callback: handleGoogleLogin
            });
            const container = document.getElementById("google-btn-container");
            if (container) {
                google.accounts.id.renderButton(container, { theme: "outline", size: "large", type: "standard", shape: "rectangular", text: "signin_with", logo_alignment: "left" });
            }
        }
    } catch (error) { console.error("Lỗi tải Google config:", error); }
}

async function handleGoogleLogin(response) {
    try {
        const res = await fetch('/api/auth/google', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: response.credential })
        });
        const data = await res.json();

        if (res.ok) {
            localStorage.setItem('token', data.accessToken);
            localStorage.setItem('refreshToken', data.refreshToken);
            localStorage.setItem('username', data.username);
            if (data.avatar) localStorage.setItem('avatar', data.avatar);
            window.location.reload();
        } else {
            showToast('Đăng nhập Google thất bại: ' + data.error, 'error');
        }
    } catch (error) { showToast('Lỗi kết nối tới máy chủ', 'error'); }
}

// =========================================================
// HÀM FETCH THÔNG MINH (CÓ KHÓA HÀNG ĐỢI CHỐNG VĂNG TÀI KHOẢN)
// =========================================================
let isRefreshing = false; // Cờ theo dõi xem có đang lấy token mới không
let refreshSubscribers = []; // Hàng đợi chứa các API bị kẹt cần chờ token mới

// Hàm lưu các request đang chờ refresh token
const subscribeTokenRefresh = (cb) => {
    refreshSubscribers.push(cb);
};

// Hàm chạy lại toàn bộ các request đang chờ sau khi có token mới
const onRefreshed = (token) => {
    refreshSubscribers.forEach((cb) => cb(token));
    refreshSubscribers = [];
};

async function fetchWithAuth(url, options = {}) {
    let token = localStorage.getItem('token');

    if (!options.headers) options.headers = {};
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    let response = await fetch(url, options);

    if (response.status === 401) {
        // Clone response để đọc lỗi an toàn
        const errorData = await response.clone().json().catch(() => ({}));

        if (errorData.error === "TokenExpired") {

            // BƯỚC 1: Nếu đang có 1 request khác đi đổi token rồi, thì request này phải vào hàng đợi xếp hàng
            if (isRefreshing) {
                return new Promise((resolve) => {
                    subscribeTokenRefresh((newToken) => {
                        options.headers['Authorization'] = `Bearer ${newToken}`;
                        resolve(fetch(url, options)); // Chạy lại API gốc khi có token mới
                    });
                });
            }

            // BƯỚC 2: Nếu chưa có ai đổi, khóa cửa lại (bật cờ) và đi đổi Token
            isRefreshing = true;
            const refreshToken = localStorage.getItem('refreshToken');

            if (refreshToken) {
                try {
                    const refreshRes = await fetch('/api/auth/refresh-token', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ refreshToken })
                    });

                    if (refreshRes.ok) {
                        const newData = await refreshRes.json();

                        // Cập nhật Token mới vào kho lưu trữ
                        localStorage.setItem('token', newData.accessToken);
                        localStorage.setItem('refreshToken', newData.refreshToken);

                        // Mở khóa và gọi lại TẤT CẢ các API đang xếp hàng
                        isRefreshing = false;
                        onRefreshed(newData.accessToken);

                        // Chạy lại API gốc của chính hàm này
                        options.headers['Authorization'] = `Bearer ${newData.accessToken}`;
                        return await fetch(url, options);
                    }
                } catch (err) {
                    console.error("Lỗi khi refresh token:", err);
                }
            }

            // BƯỚC 3: Nếu Refresh Token thất bại (Do hết hạn 7 ngày hoặc bị revoke thật)
            isRefreshing = false;
            localStorage.clear();
            window.showToast("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại!", "warning");

            // XÓA ĐOẠN CŨ: setTimeout(() => window.location.reload(), 1500);

            // THAY BẰNG ĐOẠN NÀY:
            setTimeout(() => {
                // Đẩy user về đúng trang hiện tại nhưng XÓA tham số ?deckId=... 
                // và THÊM tham số ?action=login để tự động bật popup Đăng nhập
                window.location.href = window.location.pathname + '?action=login';
            }, 1500);
            return response;
        }
    }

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
                <div class="confirm-icon" style="color: #ff4757;"><i class="fa-solid fa-circle-exclamation"></i></div>
                <h3>Yêu cầu đăng nhập</h3>
                <p>${message}</p>
                <div class="confirm-buttons" style="justify-content: center;">
                    <button id="auth-redirect-close-btn" class="btn-ok" style="background: #6c5ce7; border: none; padding: 10px 20px; color: white; border-radius: 8px; font-weight: bold; cursor: pointer;">Đăng nhập ngay</button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHTML);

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
window.speakText = function (text, langCode, lifecycle = {}) {
    if (!window.speechSynthesis) {
        console.warn("Speech Synthesis không được hỗ trợ trên trình duyệt này.");
        return null;
    }

    // Ngắt toàn bộ âm thanh đang phát trước đó
    window.speechSynthesis.cancel();

    if (!text || !text.trim()) return null;

    // Loại bỏ các thẻ HTML
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = text;
    const cleanText = tempDiv.textContent || tempDiv.innerText || "";

    const utterance = new SpeechSynthesisUtterance(cleanText);

    // 🛠️ FIX 1: GIẢM TỐC ĐỘ ĐỌC (Rate)
    // Mặc định là 1. Đặt 0.85 để âm thanh phát ra rõ ràng, tròn vành rõ chữ hơn
    utterance.rate = 0.6;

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
        selectedVoice = langVoices.find(v => {
            const name = v.name.toLowerCase();
            return name.includes('google') || name.includes('natural') || name.includes('haruka') || name.includes('ichiro') || name.includes('an') || name.includes('standard');
        }) || langVoices[0];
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
    console.log(lang);
    if (typeof lifecycle.onstart === 'function') utterance.onstart = lifecycle.onstart;
    if (typeof lifecycle.onend === 'function') utterance.onend = lifecycle.onend;
    if (typeof lifecycle.onerror === 'function') utterance.onerror = lifecycle.onerror;
    window.speechSynthesis.speak(utterance);
    return utterance;
};

window.stopSpeaking = function () {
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

    const jaSupported = window.isLangSupported('ja-JP');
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
    const token = localStorage.getItem('token');
    const folderListContainer = document.getElementById('sidebar-folders-list');
    if (!folderListContainer) return;

    if (!token) {
        folderListContainer.innerHTML = '';
        return;
    }

    try {
        const basePath = getBasePath();
        const response = await window.fetchWithAuth('/api/folders');
        if (response.ok) {
            const data = await response.json();
            const urlParams = new URLSearchParams(window.location.search);
            const currentFolderId = urlParams.get('folderId');

            folderListContainer.innerHTML = data.folders.map(folder => {
                const isActive = currentFolderId && currentFolderId.toString() === folder.id.toString();
                const activeClass = isActive ? 'active' : '';
                const safeName = String(folder.name ?? '').replace(/[&<>"']/g, (char) => ({
                    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
                })[char]);
                return `
                    <a href="${basePath}FlashCard/flashcard.html?folderId=${folder.id}" class="nav-item sub-item ${activeClass}" style="text-decoration: none; padding: 10px 15px; border-radius: 8px; display: flex; align-items: center; justify-content: flex-start;">
                        <span aria-hidden="true" class="nav-icon" style="margin-right: 8px; font-size: 14px;"><i class="fa-solid fa-folder"></i></span>
                        <span class="nav-label" style="font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${safeName}</span>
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

