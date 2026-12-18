(() => {
    const page = document.querySelector('[data-reading-view]');
    if (!page) return;

    const byId = id => document.getElementById('reading-' + id);
    const escape = window.escapeHtml;
    const api = '/api/rss-news';
    const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
    const dateLabel = value => value ? dateFormat.format(new Date(value)) : 'Chưa có ngày đăng';
    const levelLabel = value => value.replace('-', '–');
    const levels = ['N5-N4', 'N3-N1'];
    // Cấp độ mặc định và furigana chọn ở trang Cài đặt; URL vẫn được ưu tiên.
    const savedSetting = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const defaultLevel = levels.includes(savedSetting('nihongo.reading.level')) ? savedSetting('nihongo.reading.level') : levels[0];
    const illustrations = ['station', 'streets', 'skyline'];

    async function request(path = '', options = {}) {
        const response = await fetch(api + path, options);
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.success) throw new Error(payload?.error || 'unavailable');
        return payload;
    }

    function post(path, body, signal) {
        return request(path, { method: 'POST', signal,
            headers: { 'Content-Type': 'application/json', 'X-Nihongo-Session': '1' }, body: JSON.stringify(body) });
    }

    function safeUrl(value) {
        if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return '';
        return window.safeMediaUrl(value);
    }

    function renderMeta(item) {
        const published = item.publishedAt ? '<time datetime="' + escape(item.publishedAt) + '">' +
            escape(dateLabel(item.publishedAt)) + '</time>' : '<span>Chưa có ngày đăng</span>';
        return '<span class="reading-level">' + escape(levelLabel(item.level)) + '</span>' +
            '<span>' + escape(item.publisher) + '</span>' + published;
    }

    function renderImage(item, className = '') {
        const preview = safeUrl(item.imageUrl);
        const index = (Number.parseInt(item.id.slice(0, 6), 16) || 0) % illustrations.length;
        const illustration = illustrations[index];
        const fallback = 'images/' + illustration + '.webp';
        return '<figure class="reading-media reading-media-' + illustration + ' ' + className + '"><img src="' + escape(preview || fallback) +
            '" data-illustration="' + fallback + '" alt="" width="768" height="432" loading="lazy" decoding="async" referrerpolicy="no-referrer">' +
            '<figcaption>Ảnh minh họa</figcaption></figure>';
    }

    function watchImages(target) {
        for (const image of target.querySelectorAll('img[data-illustration]')) {
            const isIllustration = () => image.getAttribute('src') === image.dataset.illustration;
            const fallback = () => {
                if (!isIllustration()) image.src = image.dataset.illustration;
            };
            const loaded = () => {
                if (isIllustration()) return;
                image.closest('.reading-media').classList.add('reading-media-ready');
                image.nextElementSibling.hidden = true;
            };
            if (image.complete) {
                if (image.naturalWidth) loaded();
                else fallback();
            } else {
                image.addEventListener('error', fallback, { once: true });
                image.addEventListener('load', loaded, { once: true });
            }
        }
    }

    function renderCards(target, items, topics, back) {
        target.innerHTML = items.map(item => {
            const articleUrl = 'article.html?' + new URLSearchParams({ id: item.id, back });
            const topic = item.topics.map(key => topics.find(entry => entry.id === key)?.label).filter(Boolean)[0];
            const heading = 'reading-title-' + item.id;
            return '<article class="reading-card"><a class="reading-card-link" href="' + escape(articleUrl) +
                '" aria-labelledby="' + escape(heading) + '">' + renderImage(item) +
                '<div class="reading-card-content"><div class="reading-meta">' + renderMeta(item) + '</div>' +
                '<h3 lang="ja" id="' + escape(heading) + '">' + escape(item.title) + '</h3>' +
                (item.summary ? '<p class="reading-summary" lang="ja">' + escape(item.summary) + '</p>' : '') +
                (topic ? '<p class="reading-card-topic">' + escape(topic) + '</p>' : '') +
                '<span class="reading-card-action">Đọc bài <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>' +
                '</div></a></article>';
        }).join('');
        watchImages(target);
    }

    function openCatalog() {
        const form = byId('search');
        const controls = Object.fromEntries(['q', 'topic', 'source', 'days', 'sort'].map(name => [name, form.elements[name]]));
        const levelLinks = [...page.querySelectorAll('[data-reading-level]')];
        const status = byId('status');
        const cards = byId('cards');
        const pagination = byId('pagination');
        const savedButton = byId('save');
        const refreshButton = byId('refresh');
        const discoverButton = byId('discover');
        const discoveryStatus = byId('discovery-status');
        const externalCards = byId('external-cards');
        const storageKey = 'nihongo.reading.follows.v1';
        let listController;
        let discoveryController;
        let topics = [];
        let publishers = [];
        let current = new URLSearchParams();
        let currentItems = [];
        let discoveryAvailable = false;
        let followed = [];
        let notice = '';

        try {
            const saved = JSON.parse(localStorage.getItem(storageKey));
            if (Array.isArray(saved)) followed = saved.filter(value => typeof value === 'string' && value.length < 700).slice(0, 15);
        } catch { /* The catalog remains usable with storage disabled. */ }

        function populate(select, options, selected) {
            select.replaceChildren(new Option('Tất cả', ''));
            for (const option of options) select.add(new Option(option.label, option.id));
            if (selected && !options.some(option => option.id === selected)) select.add(new Option('Mục đã chọn', selected));
            select.value = selected || '';
        }

        function syncForm() {
            for (const [name, control] of Object.entries(controls)) {
                if (name === 'topic' || name === 'source') continue;
                control.value = current.get(name) || (name === 'sort' ? 'recent' : '');
            }
            populate(controls.topic, topics, current.get('topic'));
            populate(controls.source, publishers, current.get('source'));
        }

        function followKey(params) {
            return new URLSearchParams(['q', 'topic', 'source', 'level', 'days']
                .filter(name => params.get(name)).map(name => [name, params.get(name)])).toString();
        }

        function renderFollowed() {
            const key = followKey(current);
            const active = Boolean(key && followed.includes(key));
            const savedList = byId('saved-list');
            savedButton.disabled = !key;
            savedButton.setAttribute('aria-pressed', String(active));
            savedButton.querySelector('span').textContent = active ? 'Bỏ theo dõi' : 'Theo dõi';
            savedButton.querySelector('i').classList.toggle('fa-solid', active);
            savedButton.querySelector('i').classList.toggle('fa-regular', !active);
            byId('reset').hidden = !Object.keys(controls).some(name => current.has(name));
            byId('followed').hidden = !followed.length;
            savedList.replaceChildren();
            for (const saved of followed) {
                const filters = new URLSearchParams(saved);
                const label = [filters.get('q'), topics.find(entry => entry.id === filters.get('topic'))?.label,
                    publishers.find(entry => entry.id === filters.get('source'))?.label, filters.get('level') && levelLabel(filters.get('level')),
                    filters.get('days') && filters.get('days') + ' ngày'].filter(Boolean).join(' · ');
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'reading-button reading-followed-button';
                button.textContent = label || 'Bộ lọc đã lưu';
                button.setAttribute('aria-pressed', String(saved === key));
                button.addEventListener('click', () => apply(filters, { focus: true }));
                savedList.append(button);
            }
        }

        function renderSources(sources) {
            const latest = sources.map(source => source.syncedAt).filter(Boolean).sort().at(-1);
            const failures = sources.filter(source => source.unavailable).length;
            byId('sync').hidden = !sources.length;
            byId('sync-summary').textContent = (latest ? 'Đồng bộ gần nhất · ' + dateLabel(latest) : 'Đang chờ đồng bộ nguồn tin') +
                (failures ? ' · ' + failures + ' nguồn gián đoạn' : '');
            byId('source-status').innerHTML = sources.map(source => '<li><strong>' + escape(source.label) + '</strong>' +
                (source.latestArticleAt ? ' · Bài mới nhất ' + escape(dateLabel(source.latestArticleAt)) : '') +
                (source.syncedAt ? ' · Đã đồng bộ ' + escape(dateLabel(source.syncedAt)) : '') +
                (source.unavailable ? ' · Nguồn tạm gián đoạn' : '') + '</li>').join('');
        }

        function renderPagination(data) {
            pagination.hidden = data.pages <= 1;
            pagination.innerHTML = '<button type="button" class="reading-button" data-step="-1"' + (data.page <= 1 ? ' disabled' : '') +
                '>Trang trước</button><span>Trang ' + data.page + ' / ' + data.pages + '</span>' +
                '<button type="button" class="reading-button" data-step="1"' + (data.page >= data.pages ? ' disabled' : '') + '>Trang sau</button>';
            for (const button of pagination.querySelectorAll('[data-step]')) {
                button.addEventListener('click', () => {
                    const params = new URLSearchParams(current);
                    params.set('page', data.page + Number(button.dataset.step));
                    apply(params, { focus: true });
                });
            }
        }

        async function loadList({ quiet = false, focus = false } = {}) {
            listController?.abort();
            const controller = new AbortController();
            listController = controller;
            cards.setAttribute('aria-busy', 'true');
            if (!quiet) status.textContent = 'Đang tải bài đọc…';
            try {
                const data = await request('?' + current, { signal: controller.signal });
                if (controller.signal.aborted) return false;
                topics = data.topics;
                const available = data.publishers;
                // Preserve a draft query if the reader is typing when a background update arrives.
                populate(controls.topic, topics, controls.topic.value || current.get('topic'));
                populate(controls.source, available, controls.source.value || current.get('source'));
                publishers = available;
                discoveryAvailable = data.discoveryAvailable;
                currentItems = data.items;
                status.textContent = (data.total ? data.total.toLocaleString('vi-VN') + ' bài' : 'Chưa có bài phù hợp.') + notice;
                renderCards(cards, data.items, topics, current.toString());
                renderPagination(data);
                renderSources(data.sources);
                renderFollowed();
                updateDiscovery();
                if (focus) byId('results-title').focus();
                return true;
            } catch (error) {
                if (error.name === 'AbortError') return false;
                status.textContent = 'Tạm thời chưa tải được kho bài đọc. Hãy thử đồng bộ lại.';
                return false;
            } finally {
                if (listController === controller) cards.setAttribute('aria-busy', 'false');
            }
        }

        function updateDiscovery() {
            discoverButton.hidden = !discoveryAvailable || current.get('level') === 'N5-N4' ||
                !(current.get('q') || current.get('topic'));
        }

        function apply(params, { focus = false, historyEntry = true } = {}) {
            current = new URLSearchParams(params);
            if (!levels.includes(current.get('level'))) current.set('level', defaultLevel);
            const level = current.get('level');
            byId('results-title').textContent = 'Bài đọc ' + levelLabel(level);
            for (const link of levelLinks) {
                const targetLevel = link.dataset.readingLevel;
                const target = new URLSearchParams(current);
                if (targetLevel !== level) ['page', 'source'].forEach(name => target.delete(name));
                target.set('level', targetLevel);
                link.href = '?' + target;
                if (targetLevel === level) link.setAttribute('aria-current', 'page');
                else link.removeAttribute('aria-current');
            }
            if (historyEntry) {
                const target = location.pathname + (current.size ? '?' + current : '');
                if (target !== location.pathname + location.search) history.pushState(null, '', target);
            }
            notice = '';
            discoveryController?.abort();
            discoverButton.disabled = false;
            byId('discovery').hidden = true;
            discoveryStatus.textContent = '';
            externalCards.replaceChildren();
            pagination.hidden = true;
            cards.replaceChildren();
            syncForm();
            renderFollowed();
            updateDiscovery();
            loadList({ focus });
        }

        function submitSearch() {
            const params = new URLSearchParams({ level: current.get('level') });
            for (const [key, control] of Object.entries(controls)) {
                const value = control.value.trim();
                if (value && (key !== 'sort' || value !== 'recent')) params.set(key, value);
            }
            apply(params);
        }

        form.addEventListener('submit', event => { event.preventDefault(); submitSearch(); });
        // Phones and tablets keep the filters in a bottom sheet; selects still apply on change behind it.
        window.initBottomSheet?.(byId('filter-sheet'), byId('filter-toggle'), [page.querySelector('.reading-results'), document.querySelector('.top-header')]);
        for (const link of levelLinks) {
            link.addEventListener('click', event => {
                if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
                event.preventDefault();
                if (link.dataset.readingLevel !== current.get('level')) apply(new URL(link.href).searchParams);
            });
        }
        for (const control of Object.values(controls)) {
            if (control.tagName === 'SELECT') control.addEventListener('change', submitSearch);
        }
        byId('reset').addEventListener('click', () => {
            apply(new URLSearchParams({ level: current.get('level') }));
            controls.q.focus();
        });
        savedButton.addEventListener('click', () => {
            const key = followKey(current);
            if (!key) return;
            const next = followed.includes(key) ? followed.filter(saved => saved !== key) : [key, ...followed].slice(0, 15);
            try {
                localStorage.setItem(storageKey, JSON.stringify(next));
                followed = next;
                renderFollowed();
                status.textContent = followed.includes(key) ? 'Đã lưu bộ lọc trên trình duyệt này.' : 'Đã bỏ theo dõi bộ lọc.';
            } catch {
                status.textContent = 'Trình duyệt đang chặn việc lưu bộ lọc.';
            }
        });
        window.addEventListener('popstate', () => apply(new URLSearchParams(location.search), { historyEntry: false }));

        refreshButton.addEventListener('click', async () => {
            refreshButton.disabled = true;
            status.textContent = 'Đang đồng bộ các nguồn tin…';
            try {
                const result = await post('/refresh', {});
                const states = result.sources.map(source => source.state);
                if (states.every(state => state === 'cooldown')) notice = ' · Nguồn tin vừa được kiểm tra.';
                else if (states.includes('unavailable')) notice = ' · Một số nguồn tạm gián đoạn. Đang hiển thị bài đã lưu.';
                else notice = ' · Đã đồng bộ nguồn tin.';
            } catch {
                notice = ' · Chưa đồng bộ được. Hãy thử lại sau.';
            }
            await loadList({ quiet: true });
            refreshButton.disabled = false;
        });

        discoverButton.addEventListener('click', async () => {
            discoveryController?.abort();
            const controller = new AbortController();
            discoveryController = controller;
            discoverButton.disabled = true;
            byId('discovery').hidden = false;
            byId('discovery-title').focus();
            discoveryStatus.textContent = 'Đang tìm bài tiếng Nhật…';
            externalCards.replaceChildren();
            try {
                const data = await post('/discover', Object.fromEntries(current), controller.signal);
                const existing = new Set(currentItems.map(item => item.id));
                const items = data.items.filter(item => !existing.has(item.id));
                renderCards(externalCards, items, topics, current.toString());
                discoveryStatus.textContent = items.length ? 'Tìm thấy ' + items.length + ' bài qua GNews.' : 'Chưa tìm thấy bài mới phù hợp qua GNews.';
            } catch (error) {
                if (error.name === 'AbortError') return;
                discoveryStatus.textContent = ({
                    rate_limit: 'Đã chạm giới hạn tìm thêm. Hãy thử lại sau.',
                    invalid_query: 'Hãy dùng từ khóa ngắn hơn hoặc chọn một chủ đề.'
                })[error.message] || 'GNews đang gián đoạn. Bạn vẫn có thể đọc bài đã lưu.';
            } finally {
                if (controller === discoveryController) discoverButton.disabled = false;
            }
        });

        apply(new URLSearchParams(location.search), { historyEntry: false });
        setInterval(() => { if (!document.hidden && !refreshButton.disabled && !cards.querySelector(':focus')) loadList({ quiet: true }); }, 5 * 60_000);
    }

    async function openArticle() {
        const params = new URLSearchParams(location.search);
        const back = new URLSearchParams(params.get('back') || '');
        const section = byId('article');
        const status = byId('article-status');
        if (back.size) byId('back').href = 'news.html?' + back;
        try {
            const { article } = await request('/articles/' + encodeURIComponent(params.get('id') || '-'));
            document.title = article.title + ' · Nihongo';
            byId('article-meta').innerHTML = renderMeta(article);
            byId('article-title').textContent = article.title;

            const setLink = (element, value) => {
                const url = safeUrl(value);
                if (url) { element.href = url; element.hidden = false; }
            };
            setLink(byId('origin'), article.originUrl);
            if (article.publisher === 'NHK Easier' && article.url !== article.originUrl) setLink(byId('mirror'), article.url);

            const audio = safeUrl(article.audioUrl);
            if (audio) { byId('audio-player').src = audio; byId('audio').hidden = false; }

            const body = byId('body');
            if (article.body && window.DOMPurify) {
                body.innerHTML = window.DOMPurify.sanitize(article.body, {
                    ALLOWED_TAGS: ['p', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'strong', 'b', 'em', 'i', 'ruby', 'rt', 'rp',
                        'ul', 'ol', 'li', 'blockquote', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'dl', 'dt', 'dd', 'a',
                        'figure', 'figcaption', 'img'],
                    ALLOWED_ATTR: ['href', 'rel', 'target', 'colspan', 'rowspan', 'src', 'alt', 'loading', 'decoding', 'referrerpolicy']
                });
                for (const table of body.querySelectorAll('table')) {
                    const wrapper = document.createElement('div');
                    wrapper.className = 'reading-table-scroll';
                    wrapper.tabIndex = 0;
                    wrapper.setAttribute('role', 'region');
                    wrapper.setAttribute('aria-label', 'Bảng trong bài đọc');
                    table.before(wrapper);
                    wrapper.append(table);
                }
            } else body.textContent = article.summary;
            const cover = byId('cover');
            const showCover = item => {
                cover.innerHTML = renderImage(item, 'reading-article-cover');
                cover.hidden = false;
                watchImages(cover);
            };
            const inlineImages = [...body.querySelectorAll('img')];
            if (inlineImages.length) cover.hidden = true;
            else showCover(article);
            for (const image of inlineImages) {
                const onError = () => {
                    image.hidden = true;
                    if (inlineImages.every(item => item.hidden)) showCover({ ...article, imageUrl: '' });
                };
                if (image.complete && !image.naturalWidth) onError();
                else image.addEventListener('error', onError, { once: true });
            }
            const full = article.fullText && Boolean(body.innerHTML) && Boolean(window.DOMPurify);
            byId('body-kind').textContent = full ? 'Toàn văn' : body.textContent.trim() ?
                'Đoạn trích · Mở báo gốc để đọc toàn bài' : 'Mở báo gốc để đọc toàn bài';
            if (full) {
                const source = byId('attribution-source');
                source.textContent = { 'NHK Easier': 'NHK News Web Easy (© NHK) qua NHK Easier', '文部科学省': '文部科学省ホームページ' }[article.publisher] ||
                    article.publisher;
                setLink(source, article.originUrl || article.url);
                if (article.license) {
                    byId('license').textContent = article.licenseName;
                    setLink(byId('license'), article.license);
                    byId('license-note').hidden = false;
                }
                byId('attribution').hidden = false;
            }
            const furigana = byId('furigana');
            furigana.hidden = !body.querySelector('rt');
            if (savedSetting('nihongo.reading.furigana') === 'false') {
                body.classList.add('reading-hide-furigana');
                furigana.setAttribute('aria-pressed', 'false');
            }
            furigana.addEventListener('click', () => {
                const hidden = body.classList.toggle('reading-hide-furigana');
                furigana.setAttribute('aria-pressed', String(!hidden));
            });
            section.hidden = false;
            status.hidden = true;
        } catch {
            status.textContent = 'Bài đọc không còn khả dụng hoặc máy chủ đang gián đoạn.';
        }
    }

    if (page.dataset.readingView === 'article') openArticle();
    else openCatalog();
})();
