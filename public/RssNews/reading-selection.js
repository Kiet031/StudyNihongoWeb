// Selecting words in the article body opens a small toolbar: look the words up, translate them or copy them.
(() => {
    const body = document.getElementById('reading-body');
    const tools = document.getElementById('reading-tools');
    if (!body || !tools) return;

    const part = name => tools.querySelector(`[data-tools="${name}"]`);
    const result = part('result');
    const LOOKUP_MAX = 30;
    const TRANSLATE_MAX = 500;
    // Beside the selection only with a mouse on a wide screen; touch screens show their own copy menu there.
    const floating = window.matchMedia('(min-width: 48rem) and (pointer: fine)');
    let text = '';
    let reading = '';   // the selection read by its furigana; '' when it has none
    let context = '';   // the sentence (paragraph) the selection sits in
    let range = null;
    let pointerDown = false;
    let timer = 0;
    let request = null;

    // Text as printed: furigana (rt, rp) are left out, so 日本 is not read as "日本にっぽん".
    function printed(node) {
        const copy = node.cloneNode ? node.cloneNode(true) : node;
        copy.querySelectorAll('rt, rp').forEach(item => item.remove());
        return copy.textContent.replace(/\s+/g, ' ').trim();
    }

    // Text to copy: as printed, with a line break after each paragraph (and <br>) so pasted paragraphs stay apart.
    function copiedText(fragment) {
        fragment.querySelectorAll('rt, rp').forEach(item => item.remove());
        fragment.querySelectorAll('br').forEach(item => item.replaceWith('\n'));
        fragment.querySelectorAll('p, li, tr, h2, h3, h4, h5, h6, dt, dd, blockquote, figcaption')
            .forEach(item => item.append('\n'));
        return fragment.textContent.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    // Kana only, katakana folded to hiragana, so a reading can be compared with the dictionary's.
    const kana = value => value.normalize('NFKC').replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
        .replace(/[^ぁ-ゖー]/g, '');

    // { text, reading, context } of the selection inside the article body, or null.
    function selectedText(selection) {
        if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
        const selected = selection.getRangeAt(0);
        const common = selected.commonAncestorContainer;
        if (!body.contains(common)) return null;
        const fragment = selected.cloneContents();
        const words = printed(fragment);
        if (!words) return null;
        let spoken = '';
        if (fragment.querySelector('rt')) {
            const copy = fragment.cloneNode(true);
            copy.querySelectorAll('rp').forEach(item => item.remove());
            copy.querySelectorAll('ruby').forEach(ruby => ruby.replaceWith(ruby.querySelector('rt')?.textContent ?? ruby.textContent));
            spoken = kana(copy.textContent);
        }
        const block = (common.nodeType === Node.ELEMENT_NODE ? common : common.parentElement)
            .closest('p, li, td, th, dt, dd, h2, h3, h4, h5, h6, figcaption, blockquote');
        return { text: words, reading: spoken, context: block && body.contains(block) ? printed(block).slice(0, 1000) : words };
    }

    function element(tag, className, content, attributes = {}) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (content != null) node.textContent = content;
        for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
        return node;
    }

    const note = (message, kind = '') => element('p', 'reading-tools-note' + (kind ? ' reading-tools-note-' + kind : ''), message);

    // Above the selection when it fits under the header, else below it; kept inside the viewport.
    function place() {
        if (tools.hidden || !range || !floating.matches) return;
        const box = range.getBoundingClientRect();
        // The origin of the box it is placed in, measured: an ancestor's transform can make that box differ from offsetParent.
        tools.style.setProperty('--reading-tools-left', '0px');
        tools.style.setProperty('--reading-tools-top', '0px');
        const parent = tools.getBoundingClientRect();
        const margin = 12;
        const width = tools.offsetWidth;
        const height = tools.offsetHeight;
        const viewport = document.documentElement.clientWidth;
        const header = document.querySelector('.top-header')?.getBoundingClientRect().bottom ?? 0;
        const left = Math.min(Math.max(margin, box.left + box.width / 2 - width / 2), viewport - width - margin);
        const top = box.top - height - margin >= header + margin ? box.top - height - margin : box.bottom + margin;
        tools.style.setProperty('--reading-tools-left', `${Math.round(left - parent.left)}px`);
        tools.style.setProperty('--reading-tools-top', `${Math.round(top - parent.top)}px`);
    }

    function show(selection, found) {
        request?.abort();
        ({ text, reading, context } = found);
        range = selection.getRangeAt(0).cloneRange();
        result.replaceChildren();
        result.hidden = true;
        tools.hidden = false;
        place();
    }

    function hide() {
        if (tools.hidden) return;
        request?.abort();
        if (tools.contains(document.activeElement)) document.activeElement.blur();   // Tab then goes on from where the tools were
        tools.hidden = true;
        text = '';
        range = null;
    }

    function update() {
        const selection = window.getSelection();
        if (tools.contains(selection?.anchorNode)) return;
        const found = selectedText(selection);
        if (found && found.text !== text) show(selection, found);
    }

    function schedule() {
        clearTimeout(timer);
        timer = setTimeout(update, 150);
    }

    // Runs one action; its answer (or error) replaces the result area, which screen readers announce.
    async function run(task) {
        request?.abort();
        const current = new AbortController();
        request = current;
        result.hidden = false;
        result.setAttribute('aria-busy', 'true');
        result.replaceChildren(note('Đang xử lý…'));
        place();
        try {
            const nodes = await task(current.signal);
            if (!current.signal.aborted) result.replaceChildren(...nodes);
        } catch (error) {
            if (!current.signal.aborted) result.replaceChildren(note(error.message || 'Không thực hiện được. Hãy thử lại.', 'error'));
        } finally {
            if (request === current) {
                result.removeAttribute('aria-busy');
                place();
            }
        }
    }

    async function readJson(response, fallback) {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) throw new Error(data?.error || data?.message || fallback);
        return data;
    }

    function dictionaryLink(words) {
        const link = element('a', 'reading-tools-link', 'Mở trong trang Tra cứu', { href: '../index.html' });
        // The dictionary page runs a lookup kept under this key when it loads.
        link.addEventListener('click', () => {
            try { sessionStorage.setItem('pending_search', words); } catch { /* storage blocked: the page opens empty */ }
        });
        return link;
    }

    async function lookUp(signal) {
        const words = text;
        if ([...words].length > LOOKUP_MAX) {
            return [note(`Tra cứu dành cho từ hoặc cụm từ ngắn (tối đa ${LOOKUP_MAX} ký tự). Với câu dài, hãy bấm Dịch.`)];
        }
        const response = await window.fetchWithAuth(`/api/dictionary/search?${new URLSearchParams({ q: words })}`, { signal });
        const data = await readJson(response, 'Không tra cứu được từ này.');
        if (data.vocab) {
            const vocab = data.vocab;
            const heading = element('p', 'reading-tools-heading');
            heading.append(element('span', 'reading-tools-word', vocab.kanji || words, { lang: 'ja' }));
            if (vocab.reading && vocab.reading !== vocab.kanji) heading.append(element('span', 'reading-tools-reading', vocab.reading, { lang: 'ja' }));
            if (vocab.han_tu) heading.append(element('span', 'reading-tools-reading', vocab.han_tu));
            const meanings = String(vocab.meaning ?? vocab.meaning_vi ?? '').split(';').map(item => item.trim()).filter(Boolean).slice(0, 3);
            const list = element('ol', 'reading-tools-meanings');
            list.append(...meanings.map(meaning => element('li', '', meaning)));
            const nodes = [heading, meanings.length ? list : note('Từ điển chưa có nghĩa tiếng Việt cho từ này.'), dictionaryLink(words)];
            // Same characters, another word: 千尋 read ちひろ in the article is a name, not the dictionary's せんじん.
            if (reading && vocab.reading && kana(vocab.reading) !== reading) {
                nodes.unshift(note(`Trong bài, chữ này đọc là ${reading}, khác với mục từ điển dưới đây: có thể là tên riêng hoặc một từ khác. Bấm Dịch để xem nghĩa trong câu.`, 'warning'));
            }
            return nodes;
        }
        if (data.translatedText) {
            return [note('Từ điển chưa có mục này. Bản dịch tự động:'), element('p', 'reading-tools-translation', data.translatedText), dictionaryLink(words)];
        }
        throw new Error('Không tìm thấy từ này trong từ điển.');
    }

    async function translate(signal) {
        const words = text;
        if ([...words].length > TRANSLATE_MAX) return [note(`Chọn tối đa ${TRANSLATE_MAX} ký tự mỗi lần dịch.`)];
        await window.authSession?.ready;
        if (!window.authSession?.isSignedIn()) {
            const params = new URLSearchParams(location.search);
            params.set('action', 'login');
            return [note('Đăng nhập để dịch đoạn đã chọn.'),
                element('a', 'reading-tools-link', 'Đăng nhập', { href: `${location.pathname}?${params}` })];
        }
        const response = await window.fetchWithAuth('/api/ai/translate', {
            method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: words, context, direction: 'ja-vi' })
        });
        const data = await readJson(response, 'Không dịch được đoạn này. Hãy thử lại.');
        if (!data.translatedText) throw new Error('Không dịch được đoạn này. Hãy thử lại.');
        return [note('Bản dịch theo câu trong bài:'), element('p', 'reading-tools-translation', data.translatedText)];
    }

    async function copy() {
        try {
            const selection = window.getSelection();
            const selected = selection?.rangeCount && !selection.isCollapsed ? copiedText(selection.getRangeAt(0).cloneContents()) : '';
            await navigator.clipboard.writeText(selected || text);
            return [note('Đã sao chép đoạn đã chọn.', 'success')];
        } catch {
            throw new Error('Trình duyệt không cho sao chép. Hãy dùng Ctrl+C hoặc menu của trình duyệt.');
        }
    }

    part('lookup').addEventListener('click', () => run(lookUp));
    part('translate').addEventListener('click', () => run(translate));
    part('copy').addEventListener('click', () => run(copy));
    part('close').addEventListener('click', hide);
    // A mouse press on a button would otherwise clear the highlight of the selected words.
    tools.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });

    document.addEventListener('pointerdown', event => {
        if (tools.contains(event.target)) return;
        pointerDown = true;
        hide();
    });
    document.addEventListener('pointerup', () => {
        if (!pointerDown) return;
        pointerDown = false;
        schedule();
    });
    document.addEventListener('pointercancel', () => {
        pointerDown = false;
        schedule();
    });
    // Keyboard selection and the drag handles on touch screens only report selectionchange.
    document.addEventListener('selectionchange', () => { if (!pointerDown) schedule(); });
    // Ctrl+C and the browser's Copy menu would also copy the furigana (日本 → "日本にっぽん"): copy the printed text only.
    document.addEventListener('copy', event => {
        const selection = window.getSelection();
        if (!event.clipboardData || !selection?.rangeCount || selection.isCollapsed) return;
        const selected = selection.getRangeAt(0);
        if (!selected.intersectsNode(body)) return;
        const fragment = selected.cloneContents();
        if (!fragment.querySelector('rt, rp')) return;
        event.clipboardData.setData('text/plain', copiedText(fragment));
        event.preventDefault();
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !tools.hidden) hide(); });
    window.addEventListener('resize', place);
    floating.addEventListener('change', place);
})();
