// Chạy đồng bộ trong <head> trước CSS: áp giao diện đã chọn trước khi trang được vẽ, để không nháy trắng.
// Lựa chọn: 'light' | 'dark' | 'system'. 'system' bỏ data-theme để @media (prefers-color-scheme) quyết định.
(function () {
    var KEY = 'nihongo.theme';
    var root = document.documentElement;
    var systemDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function saved() {
        try { var value = localStorage.getItem(KEY); return value === 'light' || value === 'dark' ? value : 'system'; } catch (e) { return 'system'; }
    }
    function paint(choice) {
        if (choice === 'light' || choice === 'dark') root.setAttribute('data-theme', choice);
        else root.removeAttribute('data-theme');
    }
    // Thanh trạng thái của điện thoại (và của app đã cài) cùng màu với header: --ds-surface sáng và tối.
    var bar = document.createElement('meta');
    bar.name = 'theme-color';
    document.head.appendChild(bar);
    function paintBar() { bar.content = isDark() ? '#222530' : '#ffffff'; }
    function announce() { paintBar(); window.dispatchEvent(new CustomEvent('nihongo-theme', { detail: { choice: saved(), dark: isDark() } })); }
    function isDark() {
        var forced = root.getAttribute('data-theme');
        return forced ? forced === 'dark' : Boolean(systemDark && systemDark.matches);
    }
    // Đổi màu cả trang: mờ dần qua View Transitions nếu có và người dùng không tắt chuyển động.
    function apply(choice) {
        var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (document.startViewTransition && !calm && document.visibilityState === 'visible') document.startViewTransition(function () { paint(choice); announce(); });
        else { paint(choice); announce(); }
    }
    function set(choice) {
        var ok = true;
        try {
            if (choice === 'light' || choice === 'dark') localStorage.setItem(KEY, choice);
            else localStorage.removeItem(KEY);
        } catch (e) { ok = false; }
        apply(choice);
        return ok;
    }

    paint(saved());
    paintBar();

    // Kiểu chữ kanji (Cài đặt): 'mincho' | 'gothic' on <html data-kanji-font>; nothing for the default mix (nihongo.css).
    var FONT_KEY = 'nihongo.kanjiFont';
    function savedFont() {
        try { var value = localStorage.getItem(FONT_KEY); return value === 'mincho' || value === 'gothic' ? value : 'default'; } catch (e) { return 'default'; }
    }
    function paintFont(choice) {
        if (choice === 'mincho' || choice === 'gothic') root.setAttribute('data-kanji-font', choice);
        else root.removeAttribute('data-kanji-font');
    }
    paintFont(savedFont());
    window.addEventListener('storage', function (event) { if (event.key === FONT_KEY || event.key === null) paintFont(savedFont()); });
    window.nihongoKanjiFont = {
        key: FONT_KEY,
        set: function (choice) {
            var ok = true;
            try {
                if (choice === 'mincho' || choice === 'gothic') localStorage.setItem(FONT_KEY, choice);
                else localStorage.removeItem(FONT_KEY);
            } catch (e) { ok = false; }
            paintFont(choice);
            return ok;
        }
    };

    // Đồ trang trí dùng ở mọi trang, mua bằng GEM và đổi ở Kho đồ (DailyUI/shop.html): paper là hoa văn nền giấy, header là món trên thanh
    // đầu trang, air là hiệu ứng bay (Global/air.js). Máy giữ một bản, kèm lúc hỏi máy chủ gần nhất (at), để trang vẽ ra là có ngay; global-utils.js hỏi lại và vẽ món.
    var DECOR_KEY = 'hanano.decor';
    var decor = savedDecor();
    function savedDecor() {
        try { return JSON.parse(localStorage.getItem(DECOR_KEY)) || {}; } catch (e) { return {}; }
    }
    function showDecor(next) {
        decor = next;
        if (decor.paper) root.setAttribute('data-paper', decor.paper);
        else root.removeAttribute('data-paper');
        window.dispatchEvent(new CustomEvent('hanano-decor'));
    }
    showDecor(decor);
    window.addEventListener('storage', function (event) { if (event.key === DECOR_KEY || event.key === null) showDecor(savedDecor()); });
    // Đổi món ở Kho đồ rồi bấm Quay lại: trình duyệt mở lại trang cũ còn nguyên trong bộ nhớ.
    window.addEventListener('pageshow', function (event) { if (event.persisted) showDecor(savedDecor()); });
    window.hananoDecor = {
        get: function () { return decor; },
        show: showDecor,   // chỉ vẽ ở trang này, để xem thử ở cửa hàng
        // null: cất hết, khi máy không còn phiên đăng nhập
        save: function (next) {
            var saved = next ? { paper: next.paper, header: next.header, air: next.air, at: Date.now() } : {};
            try {
                if (next) localStorage.setItem(DECOR_KEY, JSON.stringify(saved));
                else localStorage.removeItem(DECOR_KEY);
            } catch (e) { /* bộ nhớ bị chặn: trang sau hỏi lại máy chủ */ }
            showDecor(saved);
        }
    };
    // Công tắc hiệu ứng bay (Cài đặt), riêng từng máy: tắt thì không trang nào trên máy này vẽ nữa, món vẫn nằm trong kho đồ.
    var AIR_KEY = 'hanano.air';
    window.addEventListener('storage', function (event) { if (event.key === AIR_KEY) showDecor(decor); });
    window.hananoAir = {
        key: AIR_KEY,
        on: function () { try { return localStorage.getItem(AIR_KEY) !== 'false'; } catch (e) { return true; } },
        set: function (choice) {
            var ok = true;
            try {
                if (choice === 'false') localStorage.setItem(AIR_KEY, choice);
                else localStorage.removeItem(AIR_KEY);
            } catch (e) { ok = false; }
            showDecor(decor);
            return ok;
        }
    };

    if (systemDark && systemDark.addEventListener) systemDark.addEventListener('change', function () { if (saved() === 'system') announce(); });
    // Đổi ở tab khác thì tab này theo luôn.
    window.addEventListener('storage', function (event) { if (event.key === KEY || event.key === null) apply(saved()); });

    window.nihongoTheme = { key: KEY, get: saved, set: set, apply: apply, isDark: isDark };
})();
