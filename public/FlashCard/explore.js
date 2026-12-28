// Khám phá bộ thẻ: the public sets (anyone can browse and try them), one set's cards, a practice flip and the copy
// into the signed-in user's own library (services/flashcardService.js: listPublic, getPublicSet, copyPublicSet).
(() => {
    const byId = id => document.getElementById('explore-' + id);
    const api = '/api/public-flashcard-sets';
    const params = new URLSearchParams(location.search);
    const setId = params.get('id');
    const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' });
    const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Unified_Ideograph}]/u;

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    // Card HTML is written by its owner: always through DOMPurify (safeFlashcardHtml), as the set view does.
    function renderFace(face, html) {
        face.innerHTML = window.safeFlashcardHtml(html || '');
        if (face.childElementCount === 0 && face.textContent.trim()) face.replaceChildren(element('p', '', face.textContent));
    }

    function say(target, message, kind = '') {
        target.textContent = message;
        target.dataset.kind = kind;
    }

    async function readJson(response, fallback) {
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) throw Object.assign(new Error(data?.error || fallback), { status: response.status });
        return data;
    }

    // ───── The list ─────
    async function openList() {
        const view = byId('list-view');
        const form = byId('search');
        const grid = byId('grid');
        const more = byId('more');
        const status = byId('list-status');
        let page = 1;
        form.q.value = params.get('q') || '';
        form.sort.value = params.get('sort') === 'popular' ? 'popular' : 'recent';
        view.hidden = false;

        // Every set card has the same size: a title longer than two lines is cut and fades out (explore.css).
        function markClippedTitles() {
            for (const title of grid.querySelectorAll('.explore-item-title')) {
                title.classList.toggle('is-clipped', title.scrollHeight > title.clientHeight + 1);
            }
        }
        let resizeFrame = 0;
        window.addEventListener('resize', () => {
            cancelAnimationFrame(resizeFrame);
            resizeFrame = requestAnimationFrame(markClippedTitles);
        });

        async function load(append = false) {
            const query = new URLSearchParams({ sort: form.sort.value, page });
            if (form.q.value.trim()) query.set('q', form.q.value.trim());
            more.disabled = true;
            if (!append) say(status, 'Đang tải bộ thẻ…');
            try {
                const data = await readJson(await fetch(`${api}?${query}`), 'Không tải được danh sách bộ thẻ.');
                if (!append) grid.replaceChildren();
                grid.append(...data.sets.map(set => {
                    const item = element('li');
                    const link = element('a', 'explore-item');
                    link.href = `explore.html?id=${encodeURIComponent(set.id)}`;
                    const title = element('h2', 'explore-item-title', set.title);
                    const meta = element('p', 'explore-meta', `${set.cards} thẻ · ${set.author} · ${set.copies} lượt lưu`);
                    link.title = set.title;
                    link.append(title, meta);
                    item.append(link);
                    return item;
                }));
                markClippedTitles();
                more.hidden = !data.hasMore;
                say(status, grid.childElementCount ? '' : (form.q.value.trim()
                    ? 'Chưa có bộ thẻ công khai nào khớp với từ khóa này.' : 'Chưa có bộ thẻ nào được công khai.'));
            } catch (error) {
                say(status, error.message, 'error');
            } finally {
                more.disabled = false;
            }
        }

        form.addEventListener('submit', event => {
            event.preventDefault();
            page = 1;
            const query = new URLSearchParams();
            if (form.q.value.trim()) query.set('q', form.q.value.trim());
            if (form.sort.value === 'popular') query.set('sort', 'popular');
            history.replaceState(null, '', `explore.html${query.size ? '?' + query : ''}`);
            load();
        });
        form.sort.addEventListener('change', () => form.requestSubmit());
        more.addEventListener('click', () => { page += 1; load(true); });
        load();
    }

    // ───── One set ─────
    async function openSet() {
        const view = byId('detail');
        const status = byId('detail-status');
        const copyButton = byId('copy');
        view.hidden = false;
        say(status, 'Đang mở bộ thẻ…');
        let set;
        try {
            set = await readJson(await fetch(`${api}/${encodeURIComponent(setId)}`), 'Không mở được bộ thẻ này.');
        } catch (error) {
            byId('set-title').textContent = 'Không tìm thấy bộ thẻ';
            say(status, error.status === 404 ? 'Bộ thẻ này không còn công khai hoặc không tồn tại.' : error.message, 'error');
            view.querySelectorAll('.explore-actions, .explore-subtitle').forEach(node => { node.hidden = true; });
            return;
        }
        say(status, '');
        document.title = `${set.title} · Khám phá bộ thẻ · Hanano`;
        byId('set-title').textContent = set.title;
        const showMeta = () => {
            byId('set-meta').textContent = [`${set.cards.length} thẻ`, `Đăng bởi ${set.author}`, `${set.copies} lượt lưu`,
                set.publishedAt ? `Công khai ngày ${dateFormat.format(new Date(set.publishedAt))}` : ''].filter(Boolean).join(' · ');
        };
        showMeta();
        if (set.source) {
            const source = byId('set-source');
            const link = element('a', '', set.source.title);
            link.href = `explore.html?id=${encodeURIComponent(set.source.id)}`;
            source.append('Sao chép từ ', link, ` của ${set.source.author}`);
            source.hidden = false;
        }
        byId('cards').replaceChildren(...set.cards.map(card => {
            const item = element('li', 'explore-card');
            const front = element('div', 'explore-card-front');
            const back = element('div', 'explore-card-back');
            renderFace(front, card.frontHTML);
            renderFace(back, card.backHTML);
            item.append(front, back);
            return item;
        }));
        practice(set.cards);
        report(status);

        copyButton.addEventListener('click', async () => {
            await window.authSession?.ready;
            if (!window.authSession?.isSignedIn()) {
                status.replaceChildren();
                const login = element('a', '', 'Đăng nhập');
                login.href = `explore.html?id=${encodeURIComponent(setId)}&action=login`;
                status.append(login, ' để lưu bộ thẻ này về thư viện của bạn.');
                return;
            }
            copyButton.disabled = true;
            say(status, 'Đang lưu bộ thẻ…');
            try {
                const data = await readJson(await window.fetchWithAuth(`${api}/${encodeURIComponent(setId)}/copies`, { method: 'POST' }),
                    'Không lưu được bộ thẻ. Hãy thử lại.');
                status.replaceChildren();
                const open = element('a', '', 'Mở bộ thẻ');
                open.href = `flashcard.html?deckId=${encodeURIComponent(data.setId)}`;
                status.append('Đã lưu vào thư viện của bạn. ', open);
                set.copies += 1;
                showMeta();
                status.dataset.kind = 'success';
            } catch (error) {
                say(status, error.message, 'error');
                copyButton.disabled = false;
            }
        });
    }

    // Report the set to the admins: one reason, an optional note, once per learner.
    function report(status) {
        const toggle = byId('report-toggle');
        const form = byId('report');
        const close = () => {
            form.hidden = true;
            toggle.setAttribute('aria-expanded', 'false');
        };
        toggle.addEventListener('click', async () => {
            await window.authSession?.ready;
            if (!window.authSession?.isSignedIn()) {
                status.replaceChildren();
                const login = element('a', '', 'Đăng nhập');
                login.href = `explore.html?id=${encodeURIComponent(setId)}&action=login`;
                status.append(login, ' để báo cáo bộ thẻ này.');
                return;
            }
            form.hidden = !form.hidden;
            toggle.setAttribute('aria-expanded', String(!form.hidden));
            if (!form.hidden) form.querySelector('input[name="reason"]').focus();
        });
        byId('report-cancel').addEventListener('click', () => { close(); toggle.focus(); });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const submit = form.querySelector('[type="submit"]');
            submit.disabled = true;
            try {
                await readJson(await window.fetchWithAuth(`${api}/${encodeURIComponent(setId)}/reports`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reason: form.reason.value, note: form.note.value })
                }), 'Chưa gửi được báo cáo. Hãy thử lại.');
                close();
                form.reset();
                toggle.disabled = true;
                say(status, 'Đã gửi báo cáo. Cảm ơn bạn, quản trị viên sẽ xem xét bộ thẻ này.', 'success');
            } catch (error) {
                say(status, error.message, error.status === 409 ? '' : 'error');
                if (error.status === 409) { close(); toggle.disabled = true; }
            } finally {
                submit.disabled = false;
            }
        });
    }

    // Flip through the cards without saving progress.
    function practice(cards) {
        const panel = byId('practice');
        const toggle = byId('practice-toggle');
        const front = byId('practice-front');
        const back = byId('practice-back');
        const answer = byId('practice-answer');
        const flip = byId('flip');
        const speak = byId('speak');
        let index = 0;
        const spoken = () => window.NihongoCardSpeech?.cardSpeech(front.textContent, back.textContent) ?? front.textContent;

        function show(next) {
            index = (next + cards.length) % cards.length;
            renderFace(front, cards[index].frontHTML);
            renderFace(back, cards[index].backHTML);
            answer.hidden = true;
            flip.firstChild.textContent = 'Lật thẻ ';
            speak.hidden = !JAPANESE.test(spoken());
            byId('practice-count').textContent = `Thẻ ${index + 1} / ${cards.length}`;
        }
        function turn() {
            answer.hidden = !answer.hidden;
            flip.firstChild.textContent = answer.hidden ? 'Lật thẻ ' : 'Úp thẻ ';
        }

        if (!cards.length) { toggle.hidden = true; return; }
        toggle.addEventListener('click', () => {
            panel.hidden = !panel.hidden;
            toggle.setAttribute('aria-expanded', String(!panel.hidden));
            if (!panel.hidden) { show(index); flip.focus(); }
        });
        flip.addEventListener('click', turn);
        byId('prev').addEventListener('click', () => show(index - 1));
        byId('next').addEventListener('click', () => show(index + 1));
        speak.addEventListener('click', () => window.speakText?.(spoken(), 'ja'));
        // Space or Enter turns the card, the arrows move between cards; keys in fields and on other controls are left alone.
        document.addEventListener('keydown', event => {
            if (panel.hidden || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, textarea, select')) return;
            if ((event.key === ' ' || event.key === 'Enter') && !event.target.closest('button, a, summary')) {
                event.preventDefault();
                turn();
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                event.preventDefault();
                show(index + (event.key === 'ArrowRight' ? 1 : -1));
            }
        });
    }

    if (setId) openSet();
    else openList();
})();
