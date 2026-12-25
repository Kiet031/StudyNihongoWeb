// Trang Cài đặt: mỗi điều khiển có data-setting là một khóa localStorage mà trang dùng nó đọc lại.
(() => {
    const groupsRoot = document.querySelector('.settings-groups');
    if (!groupsRoot) return;
    const status = document.getElementById('settings-status');
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const write = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };
    const remove = key => { try { localStorage.removeItem(key); return true; } catch { return false; } };

    // Các mức tốc độ lấy từ cùng danh sách mà speechRate() dùng để kiểm tra giá trị đã lưu.
    document.querySelector('[data-rates]').innerHTML = SPEECH_RATES.map(rate =>
        `<label class="choice"><input type="radio" name="speech-rate" value="${rate.value}"> ${rate.label}</label>`).join('');
    document.querySelector('[data-setting="nihongo.speechRate"]').dataset.setting = SPEECH_RATE_KEY;

    const settings = [...document.querySelectorAll('[data-setting]')];
    // A slider shows its value beside it and to screen readers ("Tắt" at 0).
    function showRange(control) {
        const text = +control.value ? `${control.value}%` : 'Tắt';
        control.setAttribute('aria-valuetext', text);
        const output = document.querySelector(`output[for="${control.id}"]`);
        if (output) output.textContent = text;
    }
    groupsRoot.addEventListener('input', event => { if (event.target.type === 'range') showRange(event.target); });
    function load() {
        for (const control of settings) {
            const saved = read(control.dataset.setting);
            if (control.type === 'checkbox') {
                control.checked = (saved === 'true' || saved === 'false' ? saved : control.dataset.default) === 'true';
                continue;
            }
            if (control.type === 'range') {
                control.value = saved !== null && saved !== '' && Number.isFinite(+saved) ? saved : control.dataset.default;
                showRange(control);
                continue;
            }
            const radios = [...control.querySelectorAll('input[type="radio"]')];
            (radios.find(radio => radio.value === saved) || radios.find(radio => radio.value === control.dataset.default)).checked = true;
        }
    }

    // Ghi chú nhỏ cạnh tên cài đặt, kèm thông báo cho trình đọc màn hình.
    function report(target, message, ok = true) {
        const row = target.closest('.setting');
        const name = row.querySelector('.setting-name');
        let note = row.querySelector('.setting-saved');
        if (!note) {
            note = document.createElement('span');
            note.className = 'setting-saved';
            note.setAttribute('aria-hidden', 'true');
            name.append(note);
        }
        clearTimeout(note.timer);
        note.classList.remove('is-fading');
        note.classList.toggle('is-error', !ok);
        note.innerHTML = ok ? `<i class="fa-solid fa-check" aria-hidden="true"></i> ${message}` : message;
        if (ok) note.timer = setTimeout(() => note.classList.add('is-fading'), 1600);
        status.textContent = '';
        requestAnimationFrame(() => { status.textContent = `${name.firstChild.textContent.trim()}: ${message}`; });
    }
    const blocked = 'Trình duyệt đang chặn lưu dữ liệu, chưa lưu được.';

    // Kiểu chữ kanji: after a change, the same kanji and sentence in the style before and after, side by side.
    const FONT_NAMES = { default: 'Mặc định', mincho: 'Mincho', gothic: 'Gothic' };
    const fontPreview = document.getElementById('font-preview');
    const currentFont = () => document.documentElement.dataset.kanjiFont || 'default';
    let fontBefore = currentFont();
    function compareFonts(after) {
        if (after === fontBefore) return;
        fontPreview.querySelectorAll('[data-font-cell]').forEach(cell => {
            cell.dataset.font = cell.dataset.fontCell === 'before' ? fontBefore : after;
        });
        document.getElementById('font-preview-title').textContent = `So sánh kiểu chữ: ${FONT_NAMES[fontBefore]} → ${FONT_NAMES[after]}`;
        fontPreview.hidden = false;
        fontBefore = after;
    }

    groupsRoot.addEventListener('change', event => {
        const control = event.target.closest('[data-setting]');
        if (!control) return;
        if (control.dataset.setting === window.nihongoKanjiFont?.key) compareFonts(event.target.value);
        const value = event.target.type === 'checkbox' ? String(event.target.checked) : event.target.value;
        // Giao diện cần áp ngay, nên đi qua theme.js (cũng lưu luôn); các mục khác chỉ cần lưu.
        const live = [window.nihongoTheme, window.nihongoKanjiFont, window.hananoAir].find(setting => setting?.key === control.dataset.setting);
        const saved = live ? live.set(value) : write(control.dataset.setting, value);
        saved ? report(event.target, 'Đã lưu') : report(event.target, blocked, false);
    });

    const preview = document.getElementById('rate-preview');
    preview.addEventListener('click', () => window.speakText('日本語の発音を聞いてみましょう。', 'ja-JP'));
    window.addEventListener('pagehide', () => window.stopSpeaking?.());

    document.getElementById('clear-history').addEventListener('click', event => {
        if (!window.confirm('Xóa toàn bộ lịch sử tra cứu lưu trên trình duyệt này? Không thể hoàn tác.')) return;
        remove('local_search_history') ? report(event.currentTarget, 'Đã xóa') : report(event.currentTarget, blocked, false);
    });

    document.getElementById('reset-settings').addEventListener('click', event => {
        if (!window.confirm('Đưa mọi cài đặt trên trang này về mặc định?')) return;
        const ok = settings.every(control => remove(control.dataset.setting));
        window.nihongoTheme?.apply('system');
        window.nihongoKanjiFont?.set('default');
        window.hananoAir?.set('true');
        fontBefore = 'default';
        fontPreview.hidden = true;
        load();
        ok ? report(event.currentTarget, 'Đã đặt lại') : report(event.currentTarget, blocked, false);
    });

    // Cài ứng dụng: nút chỉ hiện khi trình duyệt cho cài ngay, còn lại là lời chỉ dẫn.
    const installButton = document.getElementById('install-app');
    const installText = {
        installed: 'Hanano đã được cài. Mở từ màn hình chính của máy.',
        ready: 'Mở từ màn hình chính như một ứng dụng, không có thanh địa chỉ.',
        'manual-apple': 'Mở trang này bằng Safari, bấm nút Chia sẻ rồi chọn "Thêm vào Màn hình chính" (trên Mac là "Thêm vào Dock").',
        manual: 'Mở menu của trình duyệt rồi chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính". Không thấy mục này thì hãy dùng Chrome hoặc Edge.'
    };
    function showInstall() {
        const state = window.hananoInstall?.state() ?? 'manual';
        installButton.hidden = state !== 'ready';
        document.getElementById('install-desc').textContent = installText[state];
    }
    installButton.addEventListener('click', () => window.hananoInstall.install());
    window.addEventListener('hanano-install', showInstall);
    showInstall();

    // Phiên bản: một nút, kiểm tra trước rồi thành Cập nhật khi có bản mới.
    const updateButton = document.getElementById('update-app');
    const updateText = document.getElementById('update-desc');
    function showVersion() {
        const ready = window.hananoUpdate.available();
        updateButton.textContent = ready ? 'Cập nhật' : 'Kiểm tra bản mới';
        updateText.textContent = ready ? 'Hanano có bản mới. Bấm Cập nhật để tải lại và dùng ngay.'
            : 'Bạn đang dùng bản mới nhất. Khi web có bản mới, Hanano đang mở sẽ hiện nút Cập nhật.';
    }
    updateButton.addEventListener('click', async () => {
        if (window.hananoUpdate.available()) return window.hananoUpdate.update();
        updateButton.disabled = true;
        updateText.textContent = 'Đang kiểm tra…';
        if (await window.hananoUpdate.check() === null) updateText.textContent = 'Chưa kiểm tra được. Xem lại mạng rồi bấm lần nữa.';
        updateButton.disabled = false;
    });
    window.addEventListener('hanano-update', showVersion);

    // Mục lục: đánh dấu danh mục đang đọc; trên điện thoại kéo tab đó vào tầm nhìn của hàng cuộn ngang.
    const links = [...document.querySelectorAll('.settings-index a')];
    const groups = links.map(link => document.querySelector(link.hash));
    const strip = document.querySelector('.settings-index ul');
    const scroller = document.querySelector('.main-content');
    let current = -1;
    function markCurrent() {
        const ownScroll = scroller.scrollHeight > scroller.clientHeight + 1;
        const line = (ownScroll ? scroller.getBoundingClientRect().top : 0) + 96;
        const atEnd = ownScroll ? scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
            : innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
        const index = atEnd ? groups.length - 1 : Math.max(0, groups.findLastIndex(group => group.getBoundingClientRect().top <= line));
        if (index === current) return;
        current = index;
        links.forEach((link, i) => (i === index ? link.setAttribute('aria-current', 'location') : link.removeAttribute('aria-current')));
        if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: links[index].parentElement.offsetLeft - strip.offsetLeft - 8 });
    }
    let frame = 0;
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(markCurrent); };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    window.addEventListener('nihongo-theme', load);
    load();
    markCurrent();
})();
