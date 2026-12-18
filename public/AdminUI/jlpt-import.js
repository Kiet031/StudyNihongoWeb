(() => {
    const formats = new Map([
        ['pdf', 'application/pdf'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'],
        ['png', 'image/png'], ['webp', 'image/webp']
    ]);
    const answerFormats = new Map([...formats, ['doc', 'application/msword'],
        ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']]);
    function filenameSession(name) {
        const match = name.match(/(?:\b(?:t|tháng)\s*(7|12)[\s_-]+(20\d{2})\b|\b(20\d{2})[-/]\s*(7|12)\b)/iu);
        return match ? `${match[2] || match[3]}-${(match[1] || match[4]).padStart(2, '0')}` : null;
    }
    const sectionLabels = { vocabulary: 'Từ vựng', grammar: 'Ngữ pháp', reading: 'Đọc hiểu', listening: 'Nghe hiểu' };
    const formatSize = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
    const answerKeyMegabytes = 24;   // the answer-key route's own limit; the source and audio limits come from /status
    const { blankSequence, parenBlank, PAREN_BLANK, convertStarSlot, keepUnderlines, starCluster, codePoints, storageOffset,
        toggleUnderline, markSegments, viewAround, gapSlots, partOptions, applyParts, publishChecks, removeRecords, restoreRecords,
        numberGaps, sortedOrder, listeningMondai, missingReadOut } = window.JlptCompose;

    function appendParenBlanks(parent, text) {
        for (const part of text.split(parenBlank)) {
            if (!parenBlank.test(part)) {
                parent.append(part);
                continue;
            }
            const blank = document.createElement('span');
            blank.className = 'jlpt-paren-blank';
            blank.setAttribute('role', 'img');
            blank.setAttribute('aria-label', 'Chỗ trống cần điền');
            blank.textContent = '（　　）';
            parent.append(blank);
        }
    }

    function appendPromptText(parent, text) {
        let cursor = 0;
        for (const match of text.matchAll(blankSequence)) {
            const blanks = match[0];
            if (blanks.indexOf('★') === -1 || blanks.indexOf('★') !== blanks.lastIndexOf('★')) continue;
            appendParenBlanks(parent, text.slice(cursor, match.index));
            for (const part of blanks.split(/([^\S\r\n]+)/u)) {
                if (!part.trim()) {
                    parent.append(part);
                    continue;
                }
                const slot = document.createElement('span');
                const starred = part.includes('★');
                slot.className = 'jlpt-blank-slot';
                slot.setAttribute('role', 'img');
                slot.setAttribute('aria-label', starred ? 'Ô trống có dấu sao' : 'Ô trống');
                slot.textContent = starred ? '★' : '';
                parent.append(slot);
            }
            cursor = match.index + blanks.length;
        }
        appendParenBlanks(parent, text.slice(cursor));
    }

    // Plain runs keep the slot drawing (★ cluster, （　）); marked runs are <u>, <strong> or <strong><u>.
    function appendFormatted(parent, value, underlines = [], showSlots = false, bold = []) {
        const chars = Array.from(value);
        const append = showSlots ? text => appendPromptText(parent, text) : text => parent.append(text);
        for (const run of markSegments(chars.length, underlines, bold)) {
            const text = chars.slice(run.start, run.end).join('');
            if (!run.underline && !run.bold) {
                append(text);
                continue;
            }
            let mark = document.createElement(run.underline ? 'u' : 'strong');
            mark.textContent = text;
            if (run.underline && run.bold) {
                const strong = document.createElement('strong');
                strong.append(mark);
                mark = strong;
            }
            parent.append(mark);
        }
    }

    function isEmptyManualDraft(record) {
        return record?.addedManually && !record.prompt.trim() && record.choices.every(choice => !choice.text.trim());
    }

    function fileDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    }

    function visitFigures({ records, passages }, visit) {
        for (const record of records) {
            if (record.figure) visit(record.figure);
            if (record.choiceFigure) visit(record.choiceFigure);
            for (const choice of record.choices) if (choice.figure) visit(choice.figure);
        }
        for (const passage of passages) for (const figure of passage.figures ?? []) visit(figure);
    }

    function sourceFigure(image, label) {
        const figure = document.createElement('figure');
        const picture = document.createElement('img');
        picture.alt = `${label} · Trang ${image.page}`;
        picture.width = image.width;
        picture.height = image.height;
        picture.src = image.src;
        const caption = document.createElement('figcaption');
        caption.textContent = picture.alt;
        figure.append(picture, caption);
        return figure;
    }

    function passageTable(block) {
        const scroll = document.createElement('div');
        scroll.className = 'jlpt-passage-table';
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();
        for (const label of block.headers) {
            const heading = document.createElement('th');
            heading.scope = 'col';
            heading.textContent = label;
            header.append(heading);
        }
        const body = table.createTBody();
        for (const data of block.rows) {
            const row = body.insertRow();
            for (const value of data) row.insertCell().textContent = value;
        }
        scroll.append(table);
        return scroll;
    }

    // ───── the scan bar while it waits at 0% (the machine is working, the bar has no number yet) ─────
    // PROTOTYPE: three styles for the admin to choose from; the chosen one stays, the other two go.
    // Each is much quieter than the running bar, stops at the first page, drops to a minimum after 20 s, draws nothing
    // while the tab is hidden, and nothing at all under prefers-reduced-motion. Returns stop().
    const IDLE_STYLE = 'gather';
    function startIdleFx(bar, style = IDLE_STYLE) {
        const fx = window.SakugaFX;
        if (!fx || fx.calm || !bar) return () => {};
        let next = { a: 0.25, b: 0.6, c: 0.2 }, said = false;
        const handle = fx.persist((k, t) => {
            const track = bar.isConnected && bar.shadowRoot?.querySelector('.bar');
            if (document.hidden || !track) return;
            const b = fx.at(track);
            if (!b.w) return;
            const x0 = b.x - b.w / 2 + b.h / 2, y = b.y, late = t > 20;   // after 20 s: rarer and smaller
            if (style === 'gather') {
                // Tụ lực: dust is pulled into the bar's start, speed lines point the way it will go, ゴゴゴゴ once, small.
                if (t >= next.a) { next.a = t + (late ? 3 : 0.7);
                    fx.puff(x0 + fx.rnd(50, 110), y - fx.rnd(2, 14), { size: fx.rnd(5, 7) * (late ? 0.7 : 1), n: 3, vx: -70, vy: 0, life: 0.6 }); }
                if (!late && t >= next.b) { next.b = t + 1.1;
                    fx.lines(x0 + 4, y, { n: 2, dir: 0, len: 22, spread: b.h * 0.3, life: 0.3 }); }
                if (!said && t > 0.5) { said = true; fx.sfx('gogo', x0 + 70, y - 34, { size: 64, rot: -0.1, life: 2.4 }); }
            } else if (style === 'breathe') {
                // Chờ có nhịp: a small cloud sits at the start and breathes (a 1.6 s cycle); now and then it lets out a puff.
                const breath = Math.sin(t * Math.PI * 2 / 1.6), r = 9 * (late ? 0.75 : 1) * (1 + breath * 0.09), cy = y - b.h * 0.55 - breath * 2;
                fx.blob([[x0 + 4, cy, r], [x0 + 4 + r * 0.9, cy + r * 0.35, r * 0.7], [x0 + 4 - r * 0.8, cy + r * 0.4, r * 0.62]], 1.3, true, { lx: 1, arcs: r > 6 });
                if (t >= next.a) { next.a = t + (late ? 4 : 1.6);
                    fx.puff(x0 + 4 + r * 1.4, cy - r * 0.4, { size: 4.5, n: 2, vx: 18, vy: -16, life: 0.55 }); }
            } else if (style === 'fuse') {
                // Mồi lửa: a glint at the start, then one streak runs along the track, like a fuse being lit; slow repeat.
                if (t >= next.c) { next.c = t + (late ? 4.5 : 1.8);
                    fx.kira(x0 - 2, y - b.h * 0.85, { r: late ? 8 : 11, life: 0.6 });
                    fx.lines(x0 + 10, y, { n: 2, dir: 0, len: Math.min(180, b.w * 0.25), spread: 2, life: 0.9 }); }
            }
        });
        return () => { handle.dead = true; };
    }
    window.__jlptIdlePreview = startIdleFx;   // PROTOTYPE: lets the design sheets start each style; goes with the prototype

    async function readScanResponse(response, onProgress) {
        if (!response.headers.get('Content-Type')?.startsWith('application/x-ndjson')) {
            const result = await response.json();
            if (!response.ok || result.message) throw new Error(result.message || 'Lượt quét gặp lỗi. Hãy thử lại.');
            return result;
        }
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let pending = '';
        let chunks;
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (chunks) {
                    chunks.push(value);
                    continue;
                }
                pending += value;
                let newline;
                while ((newline = pending.indexOf('\n')) !== -1) {
                    const event = JSON.parse(pending.slice(0, newline));
                    pending = pending.slice(newline + 1);
                    if (event.type === 'error') throw new Error(event.message);
                    if (event.type === 'result') {
                        chunks = [pending];
                        break;
                    }
                    if (event.type === 'progress') onProgress(event);
                }
            }
        } finally {
            reader.releaseLock();
        }
        if (!chunks) throw new Error('Lượt quét bị gián đoạn. Hãy thử lại.');
        const result = JSON.parse(chunks.join(''));
        if (result.message) throw new Error(result.message);
        return result;
    }

    window.initJlptImport = function initJlptImport() {
        const panel = document.querySelector('#tab-jlpt');
        if (!panel || panel.dataset.initialized) return;
        panel.dataset.initialized = 'true';
        const get = id => panel.querySelector(`#jlpt-${id}`);
        // The site's confirm box (Global/global-utils.js); the local preview page does not load it, so it falls back there.
        const askConfirm = (title, message, options) => (window.showConfirm ? window.showConfirm(title, message, options)
            : Promise.resolve(window.confirm(`${title}\n${message}`)));
        const previewMode = document.body.hasAttribute('data-jlpt-preview');
        const api = previewMode ? '/api/jlpt-preview' : '/api/admin/jlpt-import';
        const request = previewMode ? window.fetch.bind(window) : window.fetchWithAuth;
        const libraryApi = '/api/admin/jlpt-exams';
        const urlParams = new URLSearchParams(window.location.search);
        const detailId = previewMode ? 'new' : urlParams.get('jlpt');
        const state = { ready: false, source: null, scanning: false, maxPages: 12, maxMegabytes: 24, maxAudioMegabytes: 32, result: null, audio: null, audioLoad: null,
            keyBusy: false, active: 0, page: null, zoom: false, drawSequence: 0,
            saved: null, savedAudio: null, saveId: null, pendingSave: null, libraryReady: false, libraryOffset: null,
            saving: false, opening: false, libraryLoading: false, removedCount: 0, undo: null,
            region: { on: false, box: null, drag: null, busy: false }, compare: null,
            clips: new Map(), clipUrls: new Map() };   // clips: record id → MP3 waiting to be saved; clipUrls: stored clip → blob URL
        const setup = get('scan-form');
        const editor = get('edit-form');
        const fileInput = get('file');
        const profile = get('profile');
        const scope = get('scope');
        const from = get('from');
        const to = get('to');
        const scanMessage = get('scan-message');
        const reviewMessage = get('review-message');
        const partField = get('edit-group');
        const numberField = get('edit-number');
        const promptField = get('prompt');
        const choices = [1, 2, 3, 4].map(number => get(`option-${number}`));
        const answerField = get('answer');
        const answerFile = get('key-file');
        const answerScope = get('key-scope');
        const keyMessage = get('key-message');
        const canvas = get('preview');
        const progress = get('progress');
        const progressSpot = document.createComment('jlpt-progress');   // where the progress bar goes back in (see setProgressShown)
        const saveForm = get('save-form');
        const examName = get('exam-name');
        const examLevel = get('exam-level');
        const examSession = get('exam-session');
        const examVisibility = get('exam-visibility');
        const saveStatus = get('save-status');
        const libraryStatus = get('library-status');
        const detailStatus = get('detail-status');

        function announce(element, text, kind = '') {
            element.dataset.kind = kind;
            element.textContent = text;
        }

        function syncSetup() {
            const image = state.source && state.source.type !== 'application/pdf';
            const sample = Boolean(state.source?.sample);
            const allPages = !image && !sample && scope.value === 'all';
            const busy = state.scanning || state.saving || state.opening;
            get('drop').hidden = Boolean(state.source);
            get('selected-file').hidden = !state.source;
            get('sample-note').hidden = !sample;
            get('scope-control').hidden = Boolean(image || sample);
            get('page-range').hidden = Boolean(image || allPages);
            get('all-hint').hidden = !allPages;
            get('choose').disabled = busy;
            get('remove-file').disabled = busy;
            get('sample').disabled = busy;
            profile.disabled = busy || sample;
            scope.disabled = busy || sample || Boolean(image);
            get('page-range').disabled = busy || sample || Boolean(image || allPages);
            get('scan').disabled = !state.ready || busy || state.keyBusy || !state.source;
            get('key-choose').disabled = !state.ready || busy || state.keyBusy;
            answerScope.disabled = busy || state.keyBusy;
            get('save').disabled = !state.libraryReady || busy || state.keyBusy;
            get('save').textContent = state.saved ? 'Cập nhật bộ đề' : 'Lưu bộ đề';
            get('download-source').hidden = !state.saved?.source;
            get('delete').hidden = !state.saved;
            get('delete').disabled = busy || state.keyBusy;
            for (const id of ['audio-file', 'audio-choose', 'audio-change', 'audio-remove']) get(id).disabled = state.saving || state.opening;
            get('add').disabled = state.saving || state.opening;
            syncBulk();
            if (state.page) syncRegion();
            editor.inert = state.saving || state.opening;
            examName.readOnly = state.saving || state.opening;
            examLevel.disabled = state.saving || state.opening;
            examSession.readOnly = state.saving || state.opening;
            examVisibility.disabled = state.saving || state.opening;
            get('library-refresh').disabled = state.libraryLoading;
            get('library-more').disabled = state.libraryLoading;
            get('library-level').disabled = state.libraryLoading;
            get('library-list').querySelectorAll('button').forEach(button => { button.disabled = busy || state.keyBusy; });
            setProgressShown(state.scanning || state.scanFinishing);
        }

        // The sakuga bar runs a frame loop while it is on the page, so it is only attached during a scan and its finish.
        function setProgressShown(shown) {
            progress.hidden = !shown;
            if (shown && !progress.isConnected) progressSpot.replaceWith(progress);
            else if (!shown && progress.isConnected) progress.replaceWith(progressSpot);
        }
        // Effects palette from the Nihongo tokens (re-read each scan, so light/dark is followed): paper and a light ink grey for
        // the cloud and pebbles, ink outlines, vermilion accents.
        function paintSakuga() {
            const fx = window.SakugaFX;
            if (!fx) return;
            const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
            Object.assign(fx.P, { fill: token('--ds-surface'), shade: token('--ds-line-soft'), line: token('--ds-ink'), accent: token('--ds-shu'), ink: token('--ds-ink'), sfx: [token('--ds-ink'), token('--ds-surface')] });
        }

        function chooseSource(source) {
            state.source = source;
            profile.value = source?.sample ? 'workbook' : 'auto';
            from.value = source?.sample ? '2' : '1';
            to.value = source?.sample ? '3' : '1';
            if (source) {
                get('file-name').textContent = source.name;
                get('file-detail').textContent = source.sample ? 'PDF mẫu · Trang 2–3' :
                    `${source.type.split('/')[1].toUpperCase()} · ${formatSize.format(source.file.size / 1024 / 1024)} MB`;
            }
            syncSetup();
            if (state.ready) announce(scanMessage, '');
        }

        function acceptFile(file) {
            if (!file || state.scanning || state.saving || state.opening) return;
            const type = formats.get(file.name.split('.').pop()?.toLowerCase());
            if (!type || !file.size || file.size > state.maxMegabytes * 1024 * 1024) {
                announce(scanMessage, `Chọn PDF, JPG, PNG hoặc WebP có dung lượng từ 1 byte đến ${state.maxMegabytes} MB.`, 'error');
                return;
            }
            chooseSource({ file, type, name: file.name });
            (state.ready ? get('scan') : get('remove-file')).focus();
        }

        async function loadStatus() {
            try {
                const response = await request(`${api}/status`);
                if (!response.ok) throw new Error();
                const status = await response.json();
                state.ready = status.ready;
                state.aiReady = Boolean(status.ai);
                state.maxMegabytes = status.maxMegabytes;
                state.maxPages = status.maxPages;
                state.maxAudioMegabytes = status.maxAudioMegabytes ?? state.maxAudioMegabytes;
                get('size-limit').textContent = `Tối đa ${status.maxMegabytes} MB mỗi tệp`;
                get('audio-types').textContent = `MP3 (audio/mpeg) · Tối đa ${state.maxAudioMegabytes} MB`;
                get('page-hint').textContent = `Tối đa ${status.maxPages} trang mỗi lượt. Tính từ trang đầu tiên của tệp.`;
                get('sample').hidden = !status.hasSample;
            } catch {
                state.ready = false;
            }
            const connection = get('connection');
            connection.dataset.state = state.ready ? 'ready' : 'offline';
            connection.textContent = state.ready ? 'OCR sẵn sàng' : 'OCR chưa kết nối';
            if (!state.ready) announce(scanMessage, 'Máy chủ chưa bật bộ xử lý OCR.', 'error');
            syncSetup();
        }

        const drop = get('drop');
        scope.addEventListener('change', syncSetup);
        get('choose').addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
            acceptFile(fileInput.files[0]);
            fileInput.value = '';
        });
        drop.addEventListener('dragover', event => {
            event.preventDefault();
            drop.dataset.dragging = 'true';
        });
        drop.addEventListener('dragleave', event => {
            if (!drop.contains(event.relatedTarget)) delete drop.dataset.dragging;
        });
        drop.addEventListener('drop', event => {
            event.preventDefault();
            delete drop.dataset.dragging;
            if (event.dataTransfer.files.length > 1) {
                announce(scanMessage, 'Hãy chọn một tài liệu cho mỗi lượt quét.', 'error');
                return;
            }
            acceptFile(event.dataTransfer.files[0]);
        });
        get('remove-file').addEventListener('click', () => {
            chooseSource(null);
            get('choose').focus();
        });
        get('sample').addEventListener('click', () => {
            chooseSource({ sample: true, type: 'application/pdf', name: '20 Nichi de Goukaku N3.pdf' });
            get('scan').focus();
        });

        setup.addEventListener('submit', async event => {
            event.preventDefault();
            if (!state.ready || !state.source || state.scanning || state.keyBusy || state.saving || state.opening) return;
            const { source } = state;
            const isPdf = source.type === 'application/pdf';
            const allPages = isPdf && !source.sample && scope.value === 'all';
            const start = isPdf ? Number(from.value) : 1;
            const end = isPdf ? Number(to.value) : 1;
            if (!allPages && (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > 10000 || end - start >= state.maxPages)) {
                announce(scanMessage, `Nhập khoảng trang hợp lệ, tối đa ${state.maxPages} trang mỗi lượt.`, 'error');
                from.focus();
                return;
            }
            if (hasPendingChanges() && !await askConfirm('Quét lại tài liệu?',
                'Kết quả quét mới sẽ thay bản đang sửa, các chỉnh sửa chưa lưu sẽ mất.', { okLabel: 'Quét lại' })) return;

            state.scanning = true;
            state.scanFinishing = false;
            state.scanRun = (state.scanRun || 0) + 1;
            paintSakuga();
            progress.reset?.();
            syncSetup();
            const stopIdle = startIdleFx(progress);
            const reading = allPages ? 'Đang mở PDF và đếm số trang…' : 'Đang đọc tài liệu và tách câu hỏi…';
            announce(scanMessage, source.sample || source.uploadId ? reading : 'Đang tải tài liệu lên máy chủ…');
            const query = new URLSearchParams(allPages ? { scope: 'all', profile: profile.value } : { from: start, to: end, profile: profile.value });
            if (source.sample) {
                query.set('sample', '1');
                query.set('answerPage', '204');
            }
            try {
                const scan = () => request(`${api}/scan?${query}`, { method: 'POST' });
                const response = source.sample ? await scan() : await withUpload(source, id => {
                    query.set('upload', id);
                    announce(scanMessage, reading);
                    return scan();
                });
                const data = await readScanResponse(response, ({ completed, total }) => {
                    if (completed > 0) stopIdle();   // the first page is in: the running bar takes over
                    progress.set?.(total ? completed / total : 0);
                    announce(scanMessage, completed === total ? `Đã quét ${total} trang. Đang tổng hợp kết quả…` : `Đang quét PDF · ${completed}/${total} trang`);
                });
                // The MP3 is its own upload: a new scan keeps the file the admin already attached.
                state.audioLoad = null;
                const autoKey = data.answerKey ?? {};
                const autoReport = window.assignJlptAnswerKey(data.records, autoKey);
                clearClips();
                state.result = { ...data, filename: source.name, sourceType: source.type, autoReport, upload: source };
                state.saved = null;
                state.savedAudio = null;
                state.saveId = null;
                state.pendingSave = null;
                examName.value = source.name.replace(/\.[^.]+$/, '').slice(0, 160);
                examLevel.value = data.level || 'N3';
                const readOut = hasListening(state.result) ? addReadOutQuestions() : 0;
                examSession.value = data.session || filenameSession(source.name) || '';
                examVisibility.value = 'private';
                announce(saveStatus, '');
                announce(keyMessage, '');
                renderResults();
                get('setup-details').open = false;   // the review takes over; the scan button stays in view for a rescan
                if (response.headers.get('X-JLPT-Listening-Audio') === '1' && hasListening(state.result) && !state.audio) {
                    state.audioLoad = loadListeningAudio(state.result);
                }
                const scannedPages = allPages ? data.pages.length : data.pages.filter(page => page.kind === 'questions').length;
                announce(scanMessage, `Đã đọc ${scannedPages} trang.${readOut ? ` Đã thêm ${readOut} câu Nghe chỉ có trong bản nghe.` : ''}`, 'success');
                // Only a finished scan gets the bar's ending (burst, ドン!, check). It stays on screen for that, then goes.
                if (progress.set) {
                    const run = state.scanRun;
                    state.scanFinishing = true;
                    progress.addEventListener('sakuga:done', () => setTimeout(() => {
                        if (state.scanRun !== run) return;
                        state.scanFinishing = false;
                        syncSetup();
                    }, 1600), { once: true });
                    progress.set(1);
                }
                get('results-title').focus();
            } catch (error) {
                const message = error instanceof SyntaxError ? 'Máy chủ không trả về kết quả quét hợp lệ.' : error.message;
                announce(scanMessage, message, 'error');
            } finally {
                stopIdle();
                state.scanning = false;
                syncSetup();
            }
        });

        get('key-choose').addEventListener('click', () => answerFile.click());
        answerFile.addEventListener('change', async () => {
            const file = answerFile.files[0];
            answerFile.value = '';
            if (!file || !state.result || state.scanning || state.keyBusy || state.saving || state.opening) return;
            const type = answerFormats.get(file.name.split('.').pop()?.toLowerCase());
            if (!type || !file.size || file.size > answerKeyMegabytes * 1024 * 1024) {
                announce(keyMessage, `Chọn tệp đáp án PDF, JPG, PNG, WebP, DOC hoặc DOCX dung lượng tối đa ${answerKeyMegabytes} MB.`, 'error');
                return;
            }
            const result = state.result;
            const examSession = result.session || filenameSession(result.filename);
            const fileSession = filenameSession(file.name);
            state.keyBusy = true;
            syncSetup();
            announce(keyMessage, `Đang đọc tệp ${file.name}…`);
            try {
                if (examSession && fileSession && examSession !== fileSession) {
                    throw new Error(`Tệp đáp án thuộc kỳ ${fileSession}, đề đang mở thuộc kỳ ${examSession}.`);
                }
                const response = await request(`${api}/answer-key`, {
                    method: 'POST', headers: { 'Content-Type': type }, body: file
                });
                const key = await response.json();
                if (!response.ok) throw new Error(key.message || 'Không đọc được tệp đáp án.');
                if (examSession && key.session && examSession !== key.session) {
                    throw new Error(`Bảng đáp án thuộc kỳ ${key.session}, đề đang mở thuộc kỳ ${examSession}.`);
                }
                const report = window.assignJlptAnswerKey(result.records, key, {
                    source: 'attachment', scope: answerScope.value, filename: file.name
                });
                if (!report.recognized) {
                    announce(keyMessage, `${file.name} · Không đọc được đáp án. Hãy thử ảnh rõ hơn hoặc bảng có số câu và đáp án.`, 'error');
                    return;
                }
                const details = [`đọc ${report.recognized} đáp án`, `điền ${report.applied} câu`];
                if (report.confirmed) details.push(`${report.confirmed} mục trùng đáp án hiện có`);
                if (report.unresolved) details.push(`${report.unresolved} mục chưa khớp câu`);
                if (report.conflicts) details.push(`${report.conflicts} mục có đáp án mâu thuẫn`);
                announce(keyMessage, `${file.name} · ${details.join(' · ')}.`);
                const record = result.records[state.active];
                if (record) {
                    answerField.value = record.correctChoice ?? '';
                    updateReviewNote(record);
                }
                updateSummary();
                renderQuestionList();
            } catch (error) {
                announce(keyMessage, error instanceof SyntaxError ? 'Không đọc được phản hồi quét đáp án.' : error.message, 'error');
            } finally {
                state.keyBusy = false;
                syncSetup();
            }
        });

        // ───── One MP3 per listening question ─────
        const CLIP_NAME = /mondai[\s_-]*0*(\d{1,2})[\s_-]*(?:c[aâ]u|q|ban|番)?[\s_-]*0*(\d{1,3})/i;
        const isListening = record => record.section === 'listening' || Boolean(record.requiresAudio);
        const hasClip = record => state.clips.has(record.id) || Boolean(record.audio?.assetId);

        function clearClips() {
            for (const clip of state.clips.values()) URL.revokeObjectURL(clip.url);
            for (const url of state.clipUrls.values()) URL.revokeObjectURL(url);
            state.clips = new Map();
            state.clipUrls = new Map();
            get('clips-table-wrap').hidden = true;
            announce(get('clips-status'), '');
        }

        // A listening question the scan did not find. The level's structure says whether its choices are read out (and
        // how many) or printed, and whether the paper prints a picture to attach; the editor can change both.
        function createListeningRecord(group, number) {
            const records = state.result.records;
            const listening = records.filter(isListening);
            const anchor = listening.at(-1);
            const id = records.reduce((largest, record) => Math.max(largest, record.id), 0) + 1;
            const mondai = listeningMondai(examLevel.value, group);
            const readOut = Boolean(mondai?.choices) || !mondai;
            const heading = listeningHeading(group);
            const record = { id, page: heading?.page ?? anchor?.page ?? state.result.pages.at(-1).number, group, number, section: 'listening',
                requiresAudio: true, prompt: heading?.instruction ?? '', numberingScope: anchor?.numberingScope, correctChoice: null, fromAudio: true,
                choices: Array.from({ length: mondai?.choices ?? (readOut ? 3 : 4) }, (_, index) =>
                    ({ id: index + 1, text: '', ...(readOut ? { presentation: 'audio' } : {}) })),
                reviewStatus: 'needs_review', edited: true,
                reviewFlags: ['missing_answer', ...(readOut ? [] : ['check_choices']), ...(mondai?.picture ? ['needs_figure'] : [])] };
            const later = records.findIndex(item => isListening(item) && (item.group > group || (item.group === group && item.number > number)));
            const last = records.lastIndexOf(anchor);
            records.splice(later >= 0 ? later : last >= 0 ? last + 1 : records.length, 0, record);
            return record;
        }

        // The scanned heading of a listening Mondai: { page, instruction } when the paper prints its instruction
        // ("問題3では、問題用紙に何もいんさつされていません…"), the only text a read-out Mondai has.
        function listeningHeading(group) {
            const info = (state.result.sections ?? []).filter(item => item.section === 'listening')
                .flatMap(item => item.groups ?? []).find(item => item.group === group);
            const instruction = info?.instruction?.trim();
            return info && { page: state.result.pages.some(page => page.number === info.page) ? info.page : undefined,
                instruction: instruction && instruction.length > 8 ? instruction : undefined };
        }

        // The read-out questions the paper has no text for (N3: Mondai 3 and 5, and the picture questions of Mondai 4).
        // Questions made earlier with no text yet get their Mondai's instruction too.
        function addReadOutQuestions() {
            if (!state.result) return 0;
            const missing = missingReadOut(state.result.records, examLevel.value);
            for (const { group, number } of missing) createListeningRecord(group, number);
            for (const record of state.result.records) {
                const heading = record.fromAudio && !record.prompt.trim() && listeningHeading(record.group);
                if (!heading?.instruction) continue;
                record.prompt = heading.instruction;
                if (heading.page) record.page = heading.page;
                record.edited = true;
            }
            return missing.length;
        }

        function setClip(record, file) {
            const old = state.clips.get(record.id);
            if (old) URL.revokeObjectURL(old.url);
            state.clips.set(record.id, { blob: file.slice(0, file.size, 'audio/mpeg'), filename: file.name, url: URL.createObjectURL(file) });
            record.requiresAudio = true;
            record.edited = true;
        }

        function clipProblem(file) {
            if (!/\.mp3$/i.test(file.name) || (file.type && file.type !== 'audio/mpeg')) return 'Không phải tệp MP3';
            if (!file.size || file.size > state.maxAudioMegabytes * 1024 * 1024) return `Rỗng hoặc vượt ${state.maxAudioMegabytes} MB`;
            return '';
        }

        // Files named Mondai_XX_Cau_YY go to that question, creating it when the paper does not print it.
        function attachClips(files) {
            const result = state.result;
            if (!result || state.saving || state.opening) return;
            const active = result.records[state.active];
            const rows = [];
            const sorted = [...files].filter(file => !file.name.startsWith('.'))
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
            for (const file of sorted) {
                const match = CLIP_NAME.exec(file.name);
                const problem = clipProblem(file);
                if (problem || !match) {
                    rows.push([file.name, '–', '–', problem || 'Không nhận ra Mondai và số câu trong tên tệp']);
                    continue;
                }
                const group = Number(match[1]);
                const number = Number(match[2]);
                let record = result.records.find(item => isListening(item) && item.group === group && item.number === number);
                const outcome = !record ? 'Tạo câu mới' : state.clips.has(record.id) || record.audio ? 'Thay tệp cũ' : 'Gắn vào câu có sẵn';
                record ??= createListeningRecord(group, number);
                setClip(record, file);
                rows.push([file.name, group, number, outcome]);
            }
            const body = get('clips-table');
            body.replaceChildren(...rows.map(cells => {
                const row = document.createElement('tr');
                for (const value of cells) {
                    const cell = document.createElement('td');
                    cell.textContent = value;
                    row.append(cell);
                }
                return row;
            }));
            get('clips-table-wrap').hidden = !rows.length;
            const attached = rows.filter(row => row[1] !== '–').length;
            announce(get('clips-status'), rows.length ? `Đã gắn ${attached}/${rows.length} tệp. Bấm Lưu để tải lên.` : 'Không có tệp MP3 nào.',
                attached ? 'success' : 'error');
            rebuildQuestionList();
            updateSummary();
            syncAudio();
            selectRecord(Math.max(0, result.records.indexOf(active)));
        }

        function hasPendingChanges() {
            return state.result?.records.some(record => record.edited) || state.removedCount > 0 || state.reordered || state.passageEdited ||
                state.clips.size > 0 ||
                (state.saved && (examName.value.trim() !== state.saved.title || state.savedAudio !== state.audio ||
                    examLevel.value !== state.saved.level || examSession.value !== (state.saved.examSession || '') ||
                    (examVisibility.value === 'public') !== state.saved.isPublic));
        }

        // The chosen file goes to the server once; scans and the save then name it by id. A 410 (kept 24 hours, or the
        // server restarted) sends it once more from the file the browser still holds.
        async function uploadSource(source, again = false) {
            if (source.uploadId && !again) return source.uploadId;
            const response = await request(`${api}/uploads?${new URLSearchParams({ name: source.name })}`,
                { method: 'POST', headers: { 'Content-Type': source.type }, body: source.file });
            source.uploadId = (await jsonResponse(response)).uploadId;
            return source.uploadId;
        }

        async function withUpload(source, send) {
            const response = await send(await uploadSource(source));
            return response.status === 410 ? send(await uploadSource(source, true)) : response;
        }

        async function jsonResponse(response) {
            const data = await response.json().catch(() => null);
            if (!response.ok || !data) throw new Error(data?.message || 'Kho đề chưa trả về dữ liệu hợp lệ.');
            return data;
        }

        function storageSize(bytes) {
            return Number(bytes) >= 1024 * 1024
                ? `${formatSize.format(bytes / 1024 / 1024)} MB`
                : `${formatSize.format(bytes / 1024)} KB`;
        }

        async function loadLibrary(offset = 0) {
            if (state.libraryLoading) return;
            const list = get('library-list');
            state.libraryLoading = true;
            list.setAttribute('aria-busy', 'true');
            announce(libraryStatus, 'Đang tải danh sách đề…', 'loading');
            syncSetup();
            try {
                const params = new URLSearchParams({ offset, level: get('library-level').value });
                const { exams, nextOffset } = await jsonResponse(await request(`${libraryApi}?${params}`));
                state.libraryReady = true;
                state.libraryOffset = nextOffset;
                if (!offset) list.replaceChildren();
                for (const exam of exams) {
                    const item = document.createElement('li');
                    const level = document.createElement('span');
                    level.className = 'jlpt-library-level';
                    level.textContent = exam.level;
                    const details = document.createElement('div');
                    details.className = 'jlpt-library-details';
                    const title = document.createElement('strong');
                    const stats = document.createElement('p');
                    title.textContent = exam.title;
                    stats.className = 'jlpt-muted';
                    stats.textContent = [exam.examSession ? exam.examSession.split('-').reverse().join('/') : 'Chưa ghi kỳ',
                        exam.status === 'reviewed' ? 'Đã duyệt' : 'Bản nháp',
                        `${exam.questionCount} câu`, `${exam.missingCount} thiếu đáp án`, storageSize(exam.storageBytes)].join(' · ');
                    const visibility = document.createElement('span');
                    visibility.className = 'jlpt-visibility';
                    visibility.dataset.public = String(exam.isPublic);
                    visibility.textContent = exam.isPublic ? 'Công khai' : 'Riêng tư';
                    const actions = document.createElement('div');
                    actions.className = 'jlpt-key-controls';
                    const open = document.createElement('a');
                    open.className = 'jlpt-button jlpt-button--outline';
                    open.href = `admin.html?jlpt=${encodeURIComponent(exam.id)}#tab-jlpt`;
                    open.textContent = 'Xem / sửa';
                    open.setAttribute('aria-label', `Xem / sửa ${exam.title}`);
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'jlpt-button jlpt-button--outline jlpt-delete';
                    button.textContent = 'Xóa';
                    button.setAttribute('aria-label', `Xóa ${exam.title}`);
                    button.addEventListener('click', () => removeExam(exam, libraryStatus, button));
                    actions.append(open, button);
                    details.append(title, stats, visibility);
                    item.append(level, details, actions);
                    list.append(item);
                }
                get('library-more').hidden = nextOffset === null;
                announce(libraryStatus, list.children.length ? '' : get('library-level').value
                    ? 'Kho đề chưa có bộ đề ở cấp độ này.' : 'Kho đề chưa có bộ đề nào.', list.children.length ? '' : 'empty');
            } catch (error) {
                announce(libraryStatus, error.message, 'error');
            } finally {
                state.libraryLoading = false;
                list.setAttribute('aria-busy', 'false');
                syncSetup();
            }
        }

        async function removeExam(exam, message, button) {
            if (button.disabled || !await askConfirm('Xóa bộ đề?',
                `Bộ đề “${exam.title}” và các tệp đính kèm sẽ bị xóa khỏi kho đề. Không thể hoàn tác.`, { okLabel: 'Xóa bộ đề' })) return;
            button.disabled = true;
            try {
                const result = await jsonResponse(await request(`${libraryApi}/${exam.id}?revision=${exam.revision}`, { method: 'DELETE' }));
                if (detailId) {
                    state.result = null;
                    state.saved = null;
                    window.location.assign(`admin.html?deleted=${result.mediaRemoved ? '1' : 'media'}#tab-jlpt`);
                    return;
                }
                await loadLibrary();
                announce(message, result.mediaRemoved ? 'Đã xóa bộ đề.' : 'Đã xóa bộ đề. Một số tệp cần dọn trên máy chủ.');
                get('library-refresh').focus();
            } catch (error) {
                announce(message, error.message, 'error');
            } finally {
                button.disabled = false;
            }
        }

        async function openExam(id) {
            if (state.opening || state.saving || state.scanning || state.keyBusy ||
                (hasPendingChanges() && !await askConfirm('Mở bộ đề khác?',
                    'Bộ đề đang sửa có thay đổi chưa lưu, các thay đổi đó sẽ mất.', { okLabel: 'Mở đề khác' }))) return;
            state.opening = true;
            syncSetup();
            announce(detailStatus, 'Đang mở bộ đề…', 'loading');
            try {
                const { document: result, assets, ...saved } = await jsonResponse(await request(`${libraryApi}/${id}`));
                const media = new Map();
                visitFigures(result, figure => {
                    if (!media.has(figure.assetId)) media.set(figure.assetId, []);
                    media.get(figure.assetId).push(figure);
                });
                for (const [digest, figures] of media) {
                    const url = await fileDataUrl(await downloadAsset(id, digest));
                    figures.forEach(figure => { figure.src = url; });
                }
                resetAudio();
                clearClips();
                state.result = { ...result, autoReport: result.autoReport || {} };
                state.saved = { ...saved, source: { ...result.source, mimeType: assets[result.source.assetId].mimeType } };
                state.saveId = id;
                state.pendingSave = null;
                state.savedAudio = null;
                state.audioLoad = null;
                examName.value = saved.title;
                examLevel.value = saved.level;
                examSession.value = saved.examSession || '';
                examVisibility.value = saved.isPublic ? 'public' : 'private';
                state.libraryReady = true;
                announce(keyMessage, '');
                renderResults(stepFromUrl() === 'source' ? 'review' : stepFromUrl() || 'review');
                if (result.listeningAudio) {
                    announce(get('audio-status'), 'Đang nạp bản ghi âm của đề…');
                    const load = downloadAsset(id, result.listeningAudio.assetId).then(blob => {
                        if (state.result?.source !== result.source || state.audio) return;
                        attachAudio(blob, result.listeningAudio.filename);
                        state.savedAudio = state.audio;
                    }).catch(() => {
                        if (state.result?.source === result.source && !state.audio) {
                            announce(get('audio-status'), 'Không nạp được âm thanh đã lưu.', 'error');
                        }
                    });
                    state.audioLoad = load;
                }
                announce(saveStatus, `Đã mở bản lưu · ${storageSize(saved.storageBytes)}.`);
                announce(detailStatus, '');
                get('results-title').focus();
            } catch (error) {
                announce(detailStatus, error.message, 'error');
            } finally {
                state.opening = false;
                syncSetup();
            }
        }

        async function downloadAsset(id, digest) {
            const response = await request(`${libraryApi}/${id}/media/${digest}`);
            if (!response.ok) throw new Error('Không tải được tệp đính kèm của đề.');
            return response.blob();
        }

        saveForm.addEventListener('submit', async event => {
            event.preventDefault();
            if (!state.result || !state.libraryReady || state.scanning || state.keyBusy || state.saving || state.opening) return;
            const title = examName.value.trim();
            if (!title) {
                announce(saveStatus, 'Nhập tên bộ đề.', 'error');
                examName.focus();
                return;
            }
            const { profile, session, totalPages, sections, passages, pages, records, autoReport, answerKey, answerCells, upload } = state.result;
            const filled = records.filter(record => !isEmptyManualDraft(record));
            if (!filled.length) {
                announce(saveStatus, 'Thêm câu hỏi trước khi lưu bộ đề.', 'error');
                return;
            }
            if (examVisibility.value === 'public') {
                const checks = currentChecks();
                const blocking = checks.filter(check => check.level === 'block');
                if (blocking.length) {
                    announce(saveStatus, `Chưa thể công khai: ${blocking.map(check => check.label).join('; ')}.`, 'error');
                    return;
                }
                const warnings = checks.filter(check => check.level === 'warn');
                if (warnings.length && !await askConfirm('Vẫn công khai bộ đề?',
                    `Bộ đề còn: ${warnings.map(check => check.label).join(', ')}.`, { okLabel: 'Công khai' })) return;
            }
            state.saving = true;
            syncSetup();
            announce(saveStatus, 'Đang nén tệp và lưu bộ đề…');
            try {
                await state.audioLoad;
                const snapshot = structuredClone({ title, level: examLevel.value, examSession: examSession.value,
                    isPublic: examVisibility.value === 'public', profile, session, totalPages, sections: sections || [], passages: passages || [],
                    answerCells, autoReport, answerKey: answerKey && { detected: answerKey.detected, checkedPages: answerKey.checkedPages },
                    sample: upload?.sample === true, revision: state.saved?.revision || 0,
                    removeListeningAudio: Boolean(state.savedAudio && !state.audio),
                    pages: pages.map(({ preview, ...data }) => data),
                    records: filled.map(({ edited, ...data }) => state.clips.has(data.id) ? { ...data, audio: { upload: `clip-${data.id}` } } : data) });
                visitFigures(snapshot, figure => { if (figure.assetId) delete figure.src; });
                const data = JSON.stringify(snapshot);
                if (state.pendingSave?.data !== data || state.pendingSave.audio !== state.audio) {
                    state.pendingSave = { id: crypto.randomUUID(), data, audio: state.audio };
                }
                state.saveId ||= crypto.randomUUID();
                const operationId = state.pendingSave.id;
                const send = sourceUpload => {
                    const form = new FormData();
                    form.append('exam', new Blob([JSON.stringify({ ...snapshot, operationId, ...(sourceUpload ? { sourceUpload } : {}) })],
                        { type: 'application/json' }), 'exam.json');
                    if (state.audio && state.audio !== state.savedAudio) form.append('audio', state.audio.blob, state.audio.filename);
                    for (const record of filled) {
                        const clip = state.clips.get(record.id);
                        if (clip) form.append(`clip-${record.id}`, clip.blob, clip.filename);
                    }
                    return request(`${libraryApi}/${state.saveId}`, { method: 'PUT', body: form });
                };
                // A new exam names the source uploaded for its scan; the server moves that file into the store.
                state.saved = await jsonResponse(!state.saved && upload?.file ? await withUpload(upload, send) : await send());
                state.savedAudio = state.audio;
                state.pendingSave = null;
                const uploadedClips = state.clips.size;
                if (uploadedClips) announce(get('clips-status'), `Đã lưu tệp nghe của ${uploadedClips} câu.`, 'success');
                for (const record of records) {
                    const stored = state.saved.clips?.[record.id];
                    if (!stored) continue;
                    record.audio = stored;
                    const clip = state.clips.get(record.id);
                    if (clip) {
                        state.clipUrls.set(stored.assetId, clip.url);   // the uploaded file plays on without downloading it back
                        state.clips.delete(record.id);
                    }
                }
                records.forEach(record => { delete record.edited; });
                state.removedCount = 0;
                state.reordered = false;
                state.passageEdited = false;
                state.result.level = state.saved.level;
                get('connection').hidden = true;
                get('title').textContent = 'Chi tiết bộ đề';
                history.replaceState({ step: state.step }, '', `admin.html?jlpt=${state.saved.id}&step=${stepSlugs[state.step]}#tab-jlpt`);
                showStep(state.step);
                announce(saveStatus, `Đã lưu · ${state.saved.isPublic ? 'Công khai' : 'Riêng tư'}. Tệp đính kèm: ${storageSize(state.saved.originalBytes)} → ${storageSize(state.saved.storageBytes)}.`, 'success');
            } catch (error) {
                announce(saveStatus, error.message || 'Không lưu được bộ đề.', 'error');
            } finally {
                state.saving = false;
                syncSetup();
            }
        });

        get('library-refresh').addEventListener('click', () => loadLibrary());
        get('library-more').addEventListener('click', () => loadLibrary(state.libraryOffset));
        get('library-level').addEventListener('change', () => loadLibrary());
        get('delete').addEventListener('click', event => {
            if (state.saved) removeExam(state.saved, saveStatus, event.currentTarget);
        });
        get('download-source').addEventListener('click', async () => {
            const saved = state.saved;
            const button = get('download-source');
            button.disabled = true;
            try {
                const blob = await downloadAsset(saved.id, saved.source.assetId);
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = blob.type === 'image/webp' ? saved.source.filename.replace(/\.[^.]+$/, '') + '.webp' : saved.source.filename;
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch (error) {
                announce(saveStatus, error.message, 'error');
            } finally {
                button.disabled = false;
            }
        });

        function renderResults(step = 'review') {
            const result = state.result;
            const pageSelector = get('preview-page');
            // The value is the index in result.pages: "4" and "4 · Đáp án" share a number.
            pageSelector.replaceChildren(...result.pages.map((page, index) => new Option(page.kind === 'answers' ? `${page.number} · Đáp án` : `${page.number}`, index)));
            finishUndo();
            closeCompare();
            state.removedCount = 0;
            state.reordered = false;
            state.passageEdited = false;
            rebuildQuestionList();
            const answerInfo = result.answerCells ? ` · Đã nhận dạng ${result.answerCells} ô đáp án của ngày 1` : '';
            get('results-file').textContent = result.filename + answerInfo;
            const audioGroups = result.sections?.filter(item => item.section === 'listening')
                .flatMap(item => item.groups.filter(group => group.audioOnly).map(group => group.group)) ?? [];
            get('audio-groups').hidden = !audioGroups.length;
            get('audio-groups').textContent = audioGroups.length ? `Nhóm ${audioGroups.join(', ')} dùng nội dung trong bản ghi âm.` : '';
            if (!state.audio) announce(get('audio-status'), '');
            syncAudio();
            get('key-part').hidden = false;
            get('finish-empty').hidden = true;
            get('checks-box').hidden = false;
            saveForm.hidden = previewMode;
            get('bar-name').hidden = previewMode;   // name and save sit in the exam bar, outside the form
            get('save').hidden = previewMode;
            updateSummary();
            selectRecord(0);
            showStep(step, { history: 'replace' });
        }

        function hasListening(result) {
            return Boolean(result?.sections?.some(item => item.section === 'listening') ||
                result?.records.some(record => record.requiresAudio));
        }

        function syncAudio() {
            const audio = state.audio;
            const result = state.result;
            get('audio-drop').hidden = Boolean(audio);
            get('audio-attached').hidden = !audio;
            const listening = result ? result.records.filter(record => isListening(record) && !isEmptyManualDraft(record)) : [];
            const uncovered = listening.filter(record => !hasClip(record)).length;
            const covered = Boolean(audio) || (listening.length > 0 && !uncovered);
            const warning = !result ? '' : audio && !hasListening(result) ? 'Chưa nhận ra phần Nghe hiểu trong đề.' :
                !covered && hasListening(result) ? (listening.length > uncovered
                    ? `${uncovered} câu Nghe hiểu chưa có tệp nghe riêng, và đề chưa có tệp nghe chung.`
                    : 'Đề có phần Nghe hiểu nhưng chưa gắn tệp nghe (MP3).') : '';
            get('audio-warning').textContent = warning;
            get('audio-warning').hidden = !warning;
            const missing = Boolean(result && !covered && hasListening(result));
            get('save-audio-warning').textContent = missing ? 'Chưa gắn tệp nghe: câu Nghe hiểu sẽ không phát được cho người học.' : '';
            get('save-audio-warning').hidden = !missing;
            if (result) renderChecks();
        }

        function resetAudio() {
            if (state.audio) URL.revokeObjectURL(state.audio.url);
            state.audio = null;
            const player = get('audio');
            player.pause();
            player.removeAttribute('src');
            player.load();
            syncAudio();
        }

        function attachAudio(blob, filename) {
            resetAudio();
            state.audio = { blob, filename, url: URL.createObjectURL(blob) };
            const player = get('audio');
            const size = storageSize(blob.size);
            get('audio-name').textContent = filename;
            get('audio-detail').textContent = `MP3 · ${size}`;
            player.addEventListener('loadedmetadata', () => {
                if (!Number.isFinite(player.duration)) return;
                const seconds = Math.round(player.duration);
                get('audio-detail').textContent = `MP3 · ${size} · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
            }, { once: true });
            player.src = state.audio.url;
            announce(get('audio-status'), `Đã gắn ${filename}.`, 'success');
            syncAudio();
            const active = state.result?.records[state.active];
            if (active) updateReviewNote(active);
        }

        async function loadListeningAudio(result) {
            announce(get('audio-status'), 'Đang nạp bản ghi âm của đề…');
            try {
                const response = await request(`${api}/listening-audio`);
                if (!response.ok) throw new Error();
                const blob = await response.blob();
                if (state.result === result && !state.audio) {
                    if (!blob.size || blob.size > state.maxAudioMegabytes * 1024 * 1024 || blob.type !== 'audio/mpeg') throw new Error();
                    attachAudio(blob, decodeURIComponent(response.headers.get('X-JLPT-Audio-Name') || 'JLPT.mp3'));
                }
            } catch {
                if (state.result === result && !state.audio) {
                    announce(get('audio-status'), 'Không nạp được bản ghi âm mẫu. Bạn có thể chọn tệp MP3.', 'error');
                }
            }
        }

        function acceptAudio(file) {
            if (!file || state.saving || state.opening) return;
            // The server checks the type and size again and converts the file; this only reports problems early.
            if (!/\.mp3$/i.test(file.name) || (file.type && file.type !== 'audio/mpeg')) {
                announce(get('audio-status'), `${file.name} không phải tệp MP3. Hãy chọn tệp .mp3 (audio/mpeg).`, 'error');
                return;
            }
            if (!file.size || file.size > state.maxAudioMegabytes * 1024 * 1024) {
                announce(get('audio-status'), file.size
                    ? `${file.name} nặng ${storageSize(file.size)}, vượt giới hạn ${state.maxAudioMegabytes} MB.`
                    : `${file.name} là tệp rỗng.`, 'error');
                return;
            }
            attachAudio(file.slice(0, file.size, 'audio/mpeg'), file.name);
            get('audio-change').focus();
        }

        const audioDrop = get('audio-drop');
        get('audio-choose').addEventListener('click', () => get('audio-file').click());
        get('audio-change').addEventListener('click', () => get('audio-file').click());
        get('audio-file').addEventListener('change', event => {
            const file = event.target.files[0];
            event.target.value = '';
            acceptAudio(file);
        });
        audioDrop.addEventListener('dragover', event => {
            event.preventDefault();
            audioDrop.dataset.dragging = 'true';
        });
        audioDrop.addEventListener('dragleave', event => {
            if (!audioDrop.contains(event.relatedTarget)) delete audioDrop.dataset.dragging;
        });
        audioDrop.addEventListener('drop', event => {
            event.preventDefault();
            delete audioDrop.dataset.dragging;
            if (event.dataTransfer.files.length > 1) return attachClips(event.dataTransfer.files);
            acceptAudio(event.dataTransfer.files[0]);
        });
        get('audio-remove').addEventListener('click', () => {
            const name = state.audio?.filename;
            resetAudio();
            announce(get('audio-status'), state.savedAudio
                ? `Đã gỡ ${name}. Bấm Cập nhật bộ đề để xóa khỏi bản lưu.` : `Đã gỡ ${name}.`);
            const active = state.result?.records[state.active];
            if (active) updateReviewNote(active);
            get('audio-choose').focus();
        });

        function updateSummary() {
            const result = state.result;
            const records = result.records.filter(record => !isEmptyManualDraft(record));
            get('count').textContent = records.length;
            get('reviewed').textContent = records.filter(record => record.reviewStatus === 'reviewed').length;
            const missing = records.filter(record => !record.correctChoice).length;
            get('missing').textContent = missing;
            const key = result.answerKey;
            const status = get('key-status');
            const parts = [];
            if (result.autoReport.applied || result.answerCells) {
                parts.push(`Tài liệu gốc: đã điền ${result.autoReport.applied || result.answerCells} đáp án.`);
            } else if (key?.detected) {
                parts.push('Phát hiện bảng đáp án trong tài liệu gốc nhưng chưa ghép được vào câu hỏi.');
            } else if (missing) {
                parts.push('Chưa tìm thấy bảng đáp án trong tài liệu gốc.');
                if (result.sourceType === 'application/pdf' && key?.checkedPages < result.totalPages) {
                    parts.push(`Đã kiểm tra ${key.checkedPages}/${result.totalPages} trang.`);
                }
            }
            if (result.autoReport.unresolved) parts.push(`${result.autoReport.unresolved} mục trong tài liệu gốc chưa khớp câu.`);
            if (result.autoReport.conflicts) parts.push(`${result.autoReport.conflicts} mục trong tài liệu gốc có đáp án mâu thuẫn.`);
            if (missing) parts.push(`Còn ${missing}/${records.length} câu thiếu đáp án. Tải tệp đáp án hoặc bổ sung từng câu.`);
            else if (records.length) parts.push(`${records.length}/${records.length} câu đã có đáp án.`);
            else parts.push('Thêm câu hỏi để ghép đáp án.');
            const statusText = parts.join(' ');
            if (status.textContent !== statusText) status.textContent = statusText;
            status.dataset.missing = String(missing > 0);
            // Numbers are never renumbered automatically: a hole is reported for the admin to decide.
            const gaps = numberGaps(result.records.filter(record => !isEmptyManualDraft(record) || record.number));
            const gapNote = get('number-gaps');
            const gapLine = get('number-gaps-text');
            const gapText = gaps.length ? `Số câu bị hổng: ${gaps.map(({ section, missing: numbers }) =>
                `${sectionLabels[section] || 'Chưa rõ phần'} thiếu câu ${numbers.join(', ')}`).join(' · ')}. ` +
                'Hệ thống không tự đánh số lại: mỗi số thiếu có một dòng trong danh sách câu để quét vùng hoặc soạn tay.' : '';
            gapNote.hidden = !gaps.length;
            if (gapLine.textContent !== gapText) gapLine.textContent = gapText;
            renderChecks();
        }

        function rebuildQuestionList() {
            const { records } = state.result;
            get('question').replaceChildren(...records.map((record, index) => new Option(questionLabel(record), index)));
            renderBulkList();
            renderQuestionList();
        }

        // ── the question list: every question with its state, grouped by part and 問題; a filter narrows it
        const listStates = {
            reviewed: { icon: 'fa-solid fa-circle-check', text: 'Đã duyệt' },
            missing: { icon: 'fa-regular fa-circle-question', text: 'Thiếu đáp án' },
            review: { icon: 'fa-solid fa-circle-exclamation', text: 'Cần đối chiếu' },
            draft: { icon: 'fa-regular fa-pen-to-square', text: 'Câu nháp' }
        };
        state.listFilter = 'all';

        function recordState(record) {
            if (isEmptyManualDraft(record)) return 'draft';
            if (record.reviewStatus === 'reviewed') return 'reviewed';
            return record.correctChoice ? 'review' : 'missing';
        }

        function listMatches(record) {
            const filter = state.listFilter;
            if (filter === 'gaps') return false;   // only the placeholders
            if (filter === 'duplicate') return Boolean(record.number) && hasDuplicateNumber(record);
            if (filter === 'audio') return Boolean(record.requiresAudio || record.section === 'listening');
            return filter === 'all' || (filter === 'missing' ? !record.correctChoice && !isEmptyManualDraft(record) :
                record.reviewStatus !== 'reviewed' && !isEmptyManualDraft(record));
        }

        function listRow(record, index) {
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'jlpt-question-row';
            button.dataset.index = String(index);
            button.dataset.state = recordState(record);
            if (index === state.active) button.setAttribute('aria-current', 'true');
            const number = document.createElement('span');
            number.className = 'jlpt-question-number';
            number.textContent = record.number ?? '?';
            const text = document.createElement('span');
            text.className = 'jlpt-question-text';
            text.lang = 'ja';
            text.textContent = Array.from(record.prompt.trim()).slice(0, 40).join('') || 'Chưa có nội dung';
            const status = document.createElement('span');
            status.className = 'jlpt-question-state';
            const { icon, text: label } = listStates[button.dataset.state];
            const mark = document.createElement('i');
            mark.className = icon;
            mark.setAttribute('aria-hidden', 'true');
            const spoken = document.createElement('span');
            spoken.className = 'jlpt-sr-only';
            spoken.textContent = label;
            status.append(mark, spoken);
            status.title = label;
            button.setAttribute('aria-label', `${questionLabel(record)} · ${label}`);
            button.append(number, text, status);
            item.append(button);
            return item;
        }

        function gapRow(slot, number) {
            const item = document.createElement('li');
            item.className = 'jlpt-question-gap';
            const label = document.createElement('p');
            const strong = document.createElement('strong');
            strong.textContent = number;
            label.append(strong, ' · Chưa có câu');
            const actions = document.createElement('div');
            actions.className = 'jlpt-question-gap-actions';
            for (const [kind, text, spoken] of [['scan', 'Quét vùng', `Quét vùng tìm câu ${number}`], ['write', 'Soạn tay', `Soạn tay câu ${number}`]]) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'jlpt-button jlpt-button--outline';
                button.textContent = text;
                button.setAttribute('aria-label', spoken);
                Object.assign(button.dataset, { gap: kind, previous: slot.previous, next: slot.index, number });
                actions.append(button);
            }
            item.append(label, actions);
            return item;
        }

        // Each paper part (Từ vựng, Ngữ pháp…) is a toggle that folds its questions away; 問題 labels sit under it.
        state.collapsedParts = new Set();
        const partOf = record => sectionLabels[record.section] || (record.addedManually ? 'Câu thêm tay' : 'Chưa rõ phần');

        function renderQuestionList() {
            const records = state.result?.records ?? [];
            const rows = [];
            const counts = new Map();   // part → its toggle's count, filled in as the rows are walked
            let part = null;
            let group = null;
            const filter = state.listFilter;
            const slots = new Map(gapSlots(records).map(slot => [slot.index, slot]));
            const headUnder = record => {
                if (partOf(record) !== part) {
                    part = partOf(record);
                    group = null;
                    if (!counts.has(part)) {
                        const item = document.createElement('li');
                        item.className = 'jlpt-question-part';
                        const toggle = document.createElement('button');
                        toggle.type = 'button';
                        toggle.dataset.part = part;
                        toggle.setAttribute('aria-expanded', String(!state.collapsedParts.has(part)));
                        const name = document.createElement('span');
                        name.textContent = part;
                        const count = document.createElement('span');
                        count.className = 'jlpt-question-part-count';
                        toggle.append(name, count);
                        item.append(toggle);
                        rows.push(item);
                        counts.set(part, { count, n: 0 });
                    }
                }
                if (state.collapsedParts.has(part) || !record.group || record.group === group) return;
                group = record.group;
                const label = document.createElement('li');
                label.className = 'jlpt-question-group';
                label.setAttribute('aria-hidden', 'true');   // each row's own label already names its part
                label.textContent = `問題${group}`;
                rows.push(label);
            };
            records.forEach((record, index) => {
                const slot = slots.get(index);
                if (slot && (filter === 'all' || filter === 'gaps')) {
                    headUnder(records[slot.previous]);   // a missing number belongs with the question before it
                    if (!state.collapsedParts.has(part)) rows.push(...slot.numbers.map(number => gapRow(slot, number)));
                }
                if (!listMatches(record)) return;
                headUnder(record);
                counts.get(part).n++;
                if (!state.collapsedParts.has(part)) rows.push(listRow(record, index));
            });
            counts.forEach(({ count, n }) => { count.textContent = String(n); });
            get('question-list').replaceChildren(...rows);
            get('list-empty').hidden = rows.length > 0 || !records.length;
            syncListCounts();
        }

        function toggleListPart(name) {
            if (!state.collapsedParts.delete(name)) state.collapsedParts.add(name);
            renderQuestionList();
            get('question-list').querySelector(`[data-part="${CSS.escape(name)}"]`)?.focus();
        }

        // Puts the questions back in paper order after numbers or parts were changed; the open question stays open.
        function sortQuestionList() {
            const records = state.result?.records;
            const order = records ? sortedOrder(records) : [];
            if (order.every((old, index) => old === index)) return;
            finishUndo();   // the undo bar holds old positions
            const active = records[state.active];
            records.splice(0, records.length, ...order.map(index => records[index]));
            state.reordered = true;
            rebuildQuestionList();
            if (active) selectRecord(records.indexOf(active));
            announce(reviewMessage, 'Đã sắp xếp lại danh sách câu theo phần, 問題 và số câu.', 'success');
        }

        function syncListCounts() {
            const records = (state.result?.records ?? []).filter(record => !isEmptyManualDraft(record));
            get('filter-all').textContent = records.length;
            get('filter-review').textContent = records.filter(record => record.reviewStatus !== 'reviewed').length;
            get('filter-missing').textContent = records.filter(record => !record.correctChoice).length;
            const gaps = gapSlots(state.result?.records ?? []).reduce((total, slot) => total + slot.numbers.length, 0);
            get('filter-gaps').textContent = gaps;
            panel.querySelector('[data-filter="gaps"]').hidden = !gaps;
            const duplicates = records.filter(record => record.number && hasDuplicateNumber(record)).length;
            const listening = records.filter(record => record.requiresAudio || record.section === 'listening').length;
            get('filter-duplicate').textContent = duplicates;
            get('filter-audio').textContent = listening;
            panel.querySelector('[data-filter="duplicate"]').hidden = !duplicates;
            panel.querySelector('[data-filter="audio"]').hidden = !listening;
            // Lit only when a changed number or part has put the list out of order.
            get('sort').disabled = sortedOrder(state.result?.records ?? []).every((old, index) => old === index);
            const emptied = { gaps, duplicate: duplicates, audio: listening }[state.listFilter] === 0;
            if (emptied) setListFilter('all');
        }

        function setListFilter(filter) {
            state.listFilter = filter;
            panel.querySelectorAll('.jlpt-list-filter [data-filter]').forEach(chip => {
                chip.setAttribute('aria-pressed', String(chip.dataset.filter === filter));
            });
            renderQuestionList();
        }

        // One row follows its question while it is edited, without rebuilding the list on every keystroke.
        function refreshListRow(index) {
            const row = get('question-list').querySelector(`.jlpt-question-row[data-index="${index}"]`)?.closest('li');
            const record = state.result.records[index];
            if (!row || !record) return renderQuestionList();
            if (!listMatches(record)) return syncListCounts();   // it leaves the filtered view on the next rebuild
            const focused = row.contains(document.activeElement);
            const fresh = listRow(record, index);
            row.replaceWith(fresh);
            if (focused) fresh.firstChild.focus();
            syncListCounts();
        }

        function markActiveRow() {
            const list = get('question-list');
            list.querySelectorAll('[aria-current]').forEach(row => row.removeAttribute('aria-current'));
            // Moving (Trước/Sau) onto a question in a folded part opens that part.
            const active = state.result?.records[state.active];
            if (active && state.collapsedParts.delete(partOf(active))) renderQuestionList();
            const row = list.querySelector(`.jlpt-question-row[data-index="${state.active}"]`);
            row?.setAttribute('aria-current', 'true');
            // Keep the chosen question visible inside the list's own scroll area.
            if (row && list.scrollHeight > list.clientHeight) {
                const top = row.offsetTop - list.offsetTop;
                if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
                    list.scrollTop = top - list.clientHeight / 3;
                }
            }
        }

        get('sort').addEventListener('click', sortQuestionList);
        get('question-list').addEventListener('click', event => {
            const part = event.target.closest('[data-part]');
            if (part) return toggleListPart(part.dataset.part);
            const gap = event.target.closest('[data-gap]');
            if (gap) {
                const { previous, next, number } = gap.dataset;
                (gap.dataset.gap === 'scan' ? fillGapByScan : fillGapByHand)(Number(previous), Number(next), Number(number));
                return;
            }
            const row = event.target.closest('.jlpt-question-row');
            if (row) {
                selectRecord(Number(row.dataset.index));
                showPane('edit');
            }
        });
        get('show-gaps').addEventListener('click', () => {
            setListFilter('gaps');
            get('question-list').querySelector('[data-gap]')?.focus();
        });
        get('question-list').addEventListener('keydown', event => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            const rows = [...get('question-list').querySelectorAll('[data-part], .jlpt-question-row, [data-gap="scan"]')];
            const at = rows.indexOf(document.activeElement);
            if (at === -1) return;
            event.preventDefault();
            const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
            rows[Math.max(0, Math.min(rows.length - 1, next))].focus();
        });
        panel.querySelectorAll('.jlpt-list-filter [data-filter]').forEach(chip => chip.addEventListener('click', () => setListFilter(chip.dataset.filter)));

        // ───── Steps: ① source → ② review → ③ finish. One shows at a time; the step is in ?step= (Back works). ─────
        const stepSlugs = { source: 'nguon', review: 'duyet', finish: 'hoan-tat' };
        state.step = 'source';

        function stepFromUrl() {
            const slug = new URLSearchParams(location.search).get('step');
            return Object.keys(stepSlugs).find(step => stepSlugs[step] === slug) || null;
        }

        function showStep(step, { history: mode = 'push', focus = false } = {}) {
            const hasResult = Boolean(state.result);
            const sourceOpen = !state.saved && detailId === 'new';
            if (step === 'review' && !hasResult) step = sourceOpen ? 'source' : 'finish';
            if (step === 'source' && !sourceOpen) step = hasResult ? 'review' : 'finish';
            state.step = step;
            setup.hidden = step !== 'source';
            get('results').hidden = step !== 'review';
            get('finish').hidden = step !== 'finish';
            get('exam-bar').hidden = !hasResult || step === 'source';
            if (step === 'source') get('setup-details').open = true;
            syncSteps();
            if (mode !== 'none' && !previewMode) {
                const url = new URL(location.href);
                if (url.searchParams.get('step') !== stepSlugs[step]) {
                    url.searchParams.set('step', stepSlugs[step]);
                    window.history[mode === 'replace' ? 'replaceState' : 'pushState']({ step }, '', url);
                }
            }
            get('finish-empty').hidden = hasResult || detailId !== 'new';
            if (focus) (step === 'source' ? get('setup-details').querySelector('summary') : get(step === 'review' ? 'results-title' : 'finish-title')).focus();
        }

        function syncSteps() {
            const hasResult = Boolean(state.result);
            const records = state.result?.records.filter(record => !isEmptyManualDraft(record)) ?? [];
            const reviewed = records.filter(record => record.reviewStatus === 'reviewed').length;
            const blocking = hasResult ? currentChecks().filter(check => check.level === 'block').length : 0;
            const states = {
                source: state.saved || detailId !== 'new' ? 'Đã lưu nguồn' : hasResult ? 'Đã quét ✓' : 'Chọn tệp và quét',
                review: hasResult ? `${reviewed}/${records.length} đã duyệt` : 'Cần quét trước',
                finish: !hasResult ? 'Tệp nghe' : blocking ? `${blocking} mục chặn công bố` : 'Sẵn sàng ✓'
            };
            panel.querySelectorAll('.jlpt-step').forEach(button => {
                const step = button.dataset.step;
                button.disabled = (step === 'review' && !hasResult) || (step === 'source' && (state.saved || detailId !== 'new'));
                if (step === state.step) button.setAttribute('aria-current', 'step');
                else button.removeAttribute('aria-current');
                get(`step-${step}-state`).textContent = states[step];
            });
        }

        panel.querySelectorAll('.jlpt-step').forEach(button => button.addEventListener('click', () => showStep(button.dataset.step, { focus: true })));
        window.addEventListener('popstate', () => {
            if (get('detail').hidden) return;
            showStep(stepFromUrl() || (state.result ? 'review' : 'source'), { history: 'none' });
        });

        // ───── Publish checks: the list in ③, the chip in the bar, and the lock on "Công khai". ─────
        function currentChecks() {
            const result = state.result;
            return publishChecks(result.records, { hasListening: hasListening(result), hasAudio: Boolean(state.audio), hasClip,
                conflicts: result.autoReport?.conflicts || 0 });
        }

        function renderChecks() {
            if (!state.result) return syncSteps();
            const checks = currentChecks();
            const blocking = checks.filter(check => check.level === 'block');
            get('checks').replaceChildren(...checks.map(check => {
                const item = document.createElement('li');
                item.className = 'jlpt-check';
                item.dataset.level = check.level;
                const icon = document.createElement('i');
                icon.className = check.level === 'block' ? 'fa-solid fa-circle-xmark' : 'fa-solid fa-triangle-exclamation';
                icon.setAttribute('aria-hidden', 'true');
                const text = document.createElement('p');
                const level = document.createElement('strong');
                level.textContent = check.level === 'block' ? 'Chặn: ' : 'Cảnh báo: ';
                text.append(level, check.label);
                item.append(icon, text);
                if (check.filter) {
                    const show = document.createElement('button');
                    show.type = 'button';
                    show.className = 'jlpt-button jlpt-button--outline';
                    show.textContent = 'Xem';
                    show.setAttribute('aria-label', `Xem ${check.label}`);
                    show.addEventListener('click', () => showChecked(check.filter));
                    item.append(show);
                }
                return item;
            }));
            get('checks-ready').hidden = checks.length > 0;
            const chip = get('check-chip');
            chip.dataset.state = blocking.length ? 'block' : checks.length ? 'warn' : 'ready';
            // Icon + count always; the words fold away on narrow screens (the button keeps them as its name).
            const label = blocking.length ? `${blocking.length} mục chặn công bố` : checks.length ? `${checks.length} cảnh báo` : 'Sẵn sàng công bố';
            const icon = document.createElement('i');
            icon.className = blocking.length ? 'fa-solid fa-circle-xmark' : checks.length ? 'fa-solid fa-triangle-exclamation' : 'fa-solid fa-circle-check';
            icon.setAttribute('aria-hidden', 'true');
            const count = document.createElement('span');
            count.textContent = blocking.length || checks.length || '';
            const words = document.createElement('span');
            words.className = 'jlpt-check-chip-words';
            words.textContent = blocking.length ? 'mục chặn công bố' : checks.length ? 'cảnh báo' : 'Sẵn sàng công bố';
            chip.replaceChildren(icon, count, words);
            chip.setAttribute('aria-label', `${label} · mở bước Hoàn tất`);
            // "Công khai" stays off while something blocks it, unless the exam already is public (the save then says why).
            const publicOption = examVisibility.querySelector('option[value="public"]');
            publicOption.disabled = blocking.length > 0 && examVisibility.value !== 'public';
            get('visibility-note').textContent = blocking.length
                ? `Chưa thể công khai: còn ${blocking.length} mục chặn ở danh sách kiểm tra.` : '';
            syncSteps();
        }

        // A check's "Xem": back to the review with the list filtered to those questions, the first one open.
        function showChecked(filter) {
            showStep('review');
            setListFilter(filter);
            showPane('list');
            const first = get('question-list').querySelector('.jlpt-question-row, [data-gap]');
            if (first?.classList.contains('jlpt-question-row')) selectRecord(Number(first.dataset.index));
            first?.focus();
        }

        get('check-chip').addEventListener('click', () => showStep('finish', { focus: true }));

        // ───── Narrow screens: one pane at a time (list, source, editor), the source page also as a sheet. ─────
        function showPane(pane) {
            get('review-grid').dataset.pane = pane;
            panel.querySelectorAll('.jlpt-review-tabs [data-pane]').forEach(tab => {
                tab.setAttribute('aria-pressed', String(tab.dataset.pane === pane));
            });
        }
        panel.querySelectorAll('.jlpt-review-tabs [data-pane]').forEach(tab => tab.addEventListener('click', () => {
            closeSourceSheet();
            showPane(tab.dataset.pane);
        }));

        const sourceSheet = get('source-sheet');
        const sourcePane = get('source-pane');
        function openSourceSheet() {
            get('sheet-body').append(sourcePane);   // the one source pane moves in, with its canvas and region tools
            sourceSheet.show();                     // not modal: the editor above stays usable while comparing
            get('sheet-close').focus();   // a canvas keeps its picture while hidden or moved: no redraw
        }
        function closeSourceSheet() {
            if (!sourceSheet.open) return;
            sourceSheet.close();
        }
        sourceSheet.addEventListener('close', () => {
            get('review-grid').insertBefore(sourcePane, get('edit-pane'));
            get('peek-source').focus();
        });
        sourceSheet.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !state.region.on) closeSourceSheet();
        });
        get('peek-source').addEventListener('click', openSourceSheet);
        get('sheet-close').addEventListener('click', closeSourceSheet);

        // ── the correct answer is picked with the radio beside each choice; #jlpt-answer stays the value the script reads
        const answerRadios = [...panel.querySelectorAll('input[name="jlpt-answer-choice"]')];
        function syncAnswerRadios() {
            answerRadios.forEach(radio => { radio.checked = radio.value === answerField.value; });
        }
        answerRadios.forEach(radio => radio.addEventListener('change', () => {
            answerField.value = radio.value;
            answerField.dispatchEvent(new Event('input', { bubbles: true }));
        }));

        // The checkbox list is built when it is opened, so typing in the editor does not rebuild it.
        function renderBulkList() {
            const list = get('bulk-list');
            const legend = list.querySelector('legend');
            const records = get('bulk').open ? state.result?.records ?? [] : [];
            list.replaceChildren(legend, ...records.map((record, index) => {
                const label = document.createElement('label');
                label.className = 'jlpt-bulk-item';
                const box = document.createElement('input');
                box.type = 'checkbox';
                box.value = String(index);
                // Two lines that never wrap (where the question is, then its prompt), so every row is the same height.
                const text = document.createElement('span');
                const meta = document.createElement('span');
                meta.className = 'jlpt-bulk-meta';
                meta.textContent = questionLabel(record);
                const prompt = document.createElement('span');
                prompt.className = 'jlpt-bulk-prompt';
                prompt.textContent = Array.from(record.prompt.trim()).slice(0, 60).join('');
                if (prompt.textContent) prompt.lang = 'ja';
                else prompt.textContent = 'Chưa có nội dung';
                text.append(meta, prompt);
                label.title = `${meta.textContent} — ${prompt.textContent}`;
                label.append(box, text);
                return label;
            }));
            syncBulk();
        }

        function syncBulk() {
            const count = get('bulk-list').querySelectorAll('input:checked').length;
            const button = get('bulk-delete');
            button.disabled = !count || state.saving || state.opening;
            button.lastChild.textContent = count ? ` Xóa ${count} câu đã chọn` : ' Xóa các câu đã chọn';
        }

        async function deleteRecords(indices) {
            const result = state.result;
            const targets = indices.filter(index => result?.records[index]);
            if (!targets.length || state.saving || state.opening) return;
            const one = targets.length === 1;
            const ok = await askConfirm(one ? 'Xóa câu này?' : `Xóa ${targets.length} câu?`,
                (one ? questionLabel(result.records[targets[0]]) : `${targets.length} câu đã chọn`) +
                '. Bạn có thể hoàn tác ngay sau khi xóa.' + (state.saved ? ' Câu chỉ bị xóa khỏi kho đề khi bạn bấm Cập nhật bộ đề.' : ''),
                { okLabel: one ? 'Xóa câu' : `Xóa ${targets.length} câu` });
            if (!ok || result !== state.result || state.saving || state.opening) return;   // the result may have changed while it was open
            finishUndo();
            const undo = removeRecords(result, targets);
            state.removedCount += undo.removed.length;
            state.undo = { ...undo, result };
            rebuildQuestionList();
            updateSummary();
            // The question after the first deleted one has moved into its place.
            selectRecord(Math.min(Math.min(...targets), result.records.length - 1));
            get('undo-text').textContent = `Đã xóa ${undo.removed.length} câu${state.saved ? ' (chưa cập nhật vào kho đề)' : ''}.`;
            get('undo').hidden = false;
            get('undo-button').focus();
            restartUndoTimer();
        }

        function restartUndoTimer() {
            clearTimeout(state.undo?.timer);
            // The bar waits while the admin is on it, so it never disappears from under the keyboard focus.
            if (state.undo && !get('undo').contains(document.activeElement)) state.undo.timer = setTimeout(finishUndo, 8000);
        }

        function finishUndo() {
            clearTimeout(state.undo?.timer);
            state.undo = null;
            get('undo').hidden = true;
        }

        function undoDelete() {
            const undo = state.undo;
            if (!undo || undo.result !== state.result) return finishUndo();
            const focused = get('undo').contains(document.activeElement);
            finishUndo();
            restoreRecords(state.result, undo);
            state.removedCount -= undo.removed.length;
            rebuildQuestionList();
            updateSummary();
            selectRecord(undo.removed[0].index);
            announce(reviewMessage, `Đã khôi phục ${undo.removed.length} câu.`, 'success');
            if (focused) get('question').focus();
        }

        function questionLabel(record) {
            if (record.addedManually && (!record.number || isEmptyManualDraft(record))) return `Câu mới · Trang ${record.page}`;
            const number = record.number ?? `${record.id} (kiểm tra số)`;
            const pages = record.sourceRegions?.map(region => region.page).join('–') || record.page;
            const section = sectionLabels[record.section];
            return [section, record.group && `Nhóm ${record.group}`, `Câu ${number}`, `Trang ${pages}`,
                record.scanOrigin === 'region' && 'Quét theo vùng',
                record.reviewStatus === 'reviewed' && 'Đã duyệt'].filter(Boolean).join(' · ');
        }

        function selectRecord(index) {
            const { records, pages } = state.result;
            const record = records[index];
            state.active = index;
            markActiveRow();
            if (state.compare && state.compare.record !== record) closeCompare();
            editor.hidden = !record;
            get('discard-draft').hidden = !isEmptyManualDraft(record);
            get('no-questions').hidden = Boolean(record);
            announce(reviewMessage, '');
            setPage(record?.page ?? pages[0].number);
            if (!record) return;
            const selector = get('question');
            selector.value = String(index);
            get('prev').disabled = index === 0;
            get('next').disabled = index === records.length - 1;
            partField.value = record.group ?? '';
            numberField.value = record.number ?? '';
            promptField.value = convertStarSlot(record.prompt, false);
            const passage = state.result.passages?.find(item => item.id === record.passageId);
            showPassage(passage);
            showQuestionFigures(record);
            syncMeta(record);
            choices.forEach((input, position) => {
                const choice = record.choices[position];
                input.closest('label').hidden = !choice;
                input.disabled = !choice;
                input.required = Boolean(choice && !['figure', 'audio'].includes(choice.presentation));
                input.placeholder = choice?.presentation === 'audio' ? 'Trong bản ghi âm' :
                    choice?.presentation === 'figure' ? 'Xem hình trong đề' : '';
                input.value = choice?.text ?? '';
            });
            for (const option of answerField.options) {
                option.disabled = Number(option.value) > record.choices.length;
                option.hidden = option.disabled;
            }
            answerField.value = record.correctChoice ?? '';
            // A question read out in the recording has nothing printed to type.
            promptField.required = !record.choices.every(choice => choice.presentation === 'audio');
            get('explanation').value = record.explanation ?? '';
            showClip(record);
            showFormatted(record);
            updateReviewNote(record);
        }

        async function showClip(record) {
            const box = get('clip');
            const player = get('clip-player');
            box.hidden = !isListening(record);
            const pending = state.clips.get(record.id);
            const stored = record.audio?.assetId;
            get('clip-name').textContent = pending ? `${pending.filename} · chưa lưu` : stored ? record.audio.filename || 'Tệp nghe đã lưu'
                : 'Câu này chưa có tệp nghe riêng';
            get('clip-remove').hidden = !pending && !stored;
            get('clip-choose').textContent = pending || stored ? 'Đổi tệp' : 'Gắn tệp nghe';
            player.hidden = !pending && !stored;
            player.pause();
            if (pending) player.src = pending.url;
            else if (stored) {
                if (!state.clipUrls.has(stored)) {
                    player.removeAttribute('src');
                    try {
                        state.clipUrls.set(stored, URL.createObjectURL(await downloadAsset(state.saved.id, stored)));
                    } catch {
                        get('clip-name').textContent = 'Không tải được tệp nghe đã lưu';
                        return;
                    }
                }
                if (state.result.records[state.active] === record) player.src = state.clipUrls.get(stored);
            } else player.removeAttribute('src');
        }

        get('clip-choose').addEventListener('click', () => get('clip-file').click());
        get('clip-file').addEventListener('change', event => {
            const file = event.target.files[0];
            event.target.value = '';
            const record = activeRecord();
            if (!file || !record) return;
            const problem = clipProblem(file);
            if (problem) return announce(reviewMessage, `${file.name}: ${problem}.`, 'error');
            setClip(record, file);
            showClip(record);
            updateReviewNote(record);
            updateSummary();
            syncAudio();
            get('clip-choose').focus();
        });
        get('clip-remove').addEventListener('click', () => {
            const record = activeRecord();
            if (!record) return;
            const pending = state.clips.get(record.id);
            if (pending) {
                URL.revokeObjectURL(pending.url);
                state.clips.delete(record.id);
            } else delete record.audio;
            record.edited = true;
            showClip(record);
            updateReviewNote(record);
            syncAudio();
            get('clip-choose').focus();
        });
        get('readout-add').addEventListener('click', () => {
            if (!state.result || state.saving || state.opening) return;
            const active = state.result.records[state.active];
            const added = addReadOutQuestions();
            announce(get('clips-status'), added ? `Đã thêm ${added} câu Nghe chỉ có trong bản nghe (cấu trúc ${examLevel.value}).`
                : `Đề đã có đủ các câu Nghe theo cấu trúc ${examLevel.value}.`, added ? 'success' : '');
            if (!added) return;
            rebuildQuestionList();
            updateSummary();
            syncAudio();
            selectRecord(Math.max(0, state.result.records.indexOf(active)));
        });
        get('clips-choose').addEventListener('click', () => get('clips-files').click());
        get('clips-folder').addEventListener('click', () => get('clips-folder-input').click());
        for (const id of ['clips-files', 'clips-folder-input']) {
            get(id).addEventListener('change', event => {
                attachClips(event.target.files);
                event.target.value = '';
            });
        }

        function showPassage(passage) {
            get('passage').hidden = !passage;
            get('passage').open = false;
            renderPassageText(passage, false);
            const images = passage?.figures ?? [];
            get('passage-original').hidden = !images.length;
            get('passage-original').open = false;
            get('passage-figures').replaceChildren(...images.map(image => sourceFigure(image, 'Đoạn đọc gốc')));
        }

        // Editing: one box per paragraph, typed straight into the shared passage; tables stay as read.
        function renderPassageText(passage, editing) {
            const content = get('passage-text');
            content.replaceChildren();
            const toggle = get('passage-edit');
            toggle.setAttribute('aria-pressed', String(editing));
            toggle.querySelector('span').textContent = editing ? 'Xong' : 'Sửa đoạn đọc';
            const users = passage ? state.result.records.filter(record => record.passageId === passage.id).length : 0;
            get('passage-edit-note').textContent = `Sửa ở đây áp dụng cho cả ${users} câu dùng đoạn này.`;
            get('passage-edit-note').hidden = !editing;
            if (!passage) return;
            const blocks = editing ? (passage.blocks ??= [{ kind: 'text', text: passage.text ?? '' }])
                : passage.blocks ?? [{ kind: 'text', text: passage.text }];
            blocks.forEach((block, index) => {
                if (block.kind === 'table') return content.append(passageTable(block));
                if (!editing) {
                    const paragraph = document.createElement('p');
                    appendFormatted(paragraph, block.text, block.underlines);
                    return content.append(paragraph);
                }
                const field = document.createElement('textarea');
                field.lang = 'ja';
                field.rows = Math.min(12, Math.max(2, Math.ceil(Array.from(block.text).length / 26)));
                field.value = block.text;
                field.setAttribute('aria-label', `Đoạn văn ${index + 1}`);
                field.addEventListener('input', () => {
                    block.underlines = keepUnderlines(block.text, field.value, block.underlines);
                    block.text = field.value;
                    // The plain text the scan keeps beside the blocks: paragraphs and table rows, one per line.
                    passage.text = passage.blocks.map(item => item.kind === 'table'
                        ? [item.headers, ...item.rows].map(row => row.join('\t')).join('\n') : item.text).join('\n');
                    state.passageEdited = true;
                });
                content.append(field);
            });
        }

        get('passage-edit').addEventListener('click', () => {
            const passage = state.result.passages?.find(item => item.id === activeRecord()?.passageId);
            if (!passage) return;
            const editing = get('passage-edit').getAttribute('aria-pressed') !== 'true';
            renderPassageText(passage, editing);
            if (editing) get('passage-text').querySelector('textarea')?.focus();
            else syncMeta(activeRecord());   // the passage picker shows each passage's opening words
        });

        function showFormatted(record) {
            const preview = get('format-preview');
            const withChoices = record.choices.some(choice => choice.underlines?.length || choice.bold?.length);
            const hasBlank = convertStarSlot(record.prompt, false) !== record.prompt || parenBlank.test(record.prompt);
            preview.hidden = !record.promptUnderlines?.length && !record.promptBold?.length && !hasBlank && !withChoices;
            preview.replaceChildren();
            if (preview.hidden) return;
            const text = document.createElement('p');
            text.lang = 'ja';
            appendFormatted(text, record.prompt, record.promptUnderlines, true, record.promptBold);
            preview.append(text);
            if (withChoices) {
                const list = document.createElement('ol');
                list.lang = 'ja';
                for (const choice of record.choices) {
                    const item = document.createElement('li');
                    appendFormatted(item, choice.text, choice.underlines, false, choice.bold);
                    list.append(item);
                }
                preview.append(list);
            }
        }

        function updateReviewNote(record) {
            const note = get('review-note');
            const reviewed = record.reviewStatus === 'reviewed';
            const attention = [];
            if (record.scanOrigin === 'region') attention.push('quét theo vùng');
            if (record.reviewFlags.includes('check_number')) attention.push(`kiểm tra số câu${record.printedNumber ? ` (OCR đọc ${record.printedNumber})` : ''}`);
            if (record.number && hasDuplicateNumber(record)) attention.push('trùng số câu trong cùng nhóm');
            if (record.reviewFlags.includes('check_group')) attention.push('kiểm tra nhóm câu');
            if (record.reviewFlags.includes('check_prompt')) attention.push('kiểm tra nội dung câu hỏi');
            if (record.reviewFlags.includes('check_underline') && !record.promptUnderlines?.length) attention.push('không thấy gạch chân');
            if (record.sourceRegions?.length > 1) attention.push(`câu trải qua trang ${record.sourceRegions.map(region => region.page).join(', ')}`);
            if (record.reviewFlags.includes('check_choices')) attention.push('bổ sung lựa chọn');
            if (record.reviewFlags.includes('needs_figure') && !record.figure && !record.choiceFigure) attention.push('gắn tranh của câu trong đề');
            if (record.requiresAudio && !state.audio && !hasClip(record)) attention.push('cần tệp nghe');
            if (!record.correctChoice) attention.push('thiếu đáp án');
            const answerSource = get('answer-source');
            const origin = record.answerSource;
            answerSource.hidden = !origin;
            answerSource.textContent = origin ? `Nguồn đáp án: ${origin.filename || 'tài liệu gốc'}${origin.page ? ` · Trang ${origin.page}` : ''}` : '';
            note.dataset.state = record.reviewStatus;
            const emptyDraft = isEmptyManualDraft(record);
            note.textContent = emptyDraft ? 'Câu mới sẽ được đưa vào kết quả khi bạn nhập nội dung hoặc lựa chọn.' :
                reviewed ? 'Đã duyệt' : attention.length ? `Cần đối chiếu · ${attention.join(' · ')}` : 'Cần đối chiếu văn bản với trang gốc';
            get('discard-draft').hidden = !emptyDraft;
            get('approve').disabled = reviewed || emptyDraft;
            get('question').selectedOptions[0].textContent = questionLabel(record);
            syncAnswerRadios();
            refreshListRow(state.result.records.indexOf(record));
        }

        function hasDuplicateNumber(record) {
            return state.result.records.some(other => other !== record && !isEmptyManualDraft(other) &&
                other.numberingScope === record.numberingScope &&
                other.group === record.group && other.number === record.number);
        }

        // By page number (the question page first), or by index in result.pages when the page select chose it.
        function setPage(number, index) {
            const previous = state.page;
            const { pages } = state.result;
            state.page = pages[index] || pages.find(page => page.number === Number(number) && page.kind === 'questions') ||
                pages.find(page => page.number === Number(number));
            if (state.page !== previous) state.region.box = null;   // a box belongs to its page
            state.viewOverride = null;
            get('preview-page').value = String(pages.indexOf(state.page));
            syncPageNav();
            get('preview-method').textContent = { ndlocr: 'NDLOCR-Lite', pdf_text: 'Lớp chữ PDF' }[state.page.engine] || 'Bảng đáp án gốc';
            get('raw').hidden = !state.page.blocks.length;
            get('raw-text').textContent = state.page.blocks.map(block => block.text).join('\n');
            syncSourceButtons();
            drawPreview();
        }

        function sourceBox() {
            const record = state.result.records[state.active];
            if (state.page.kind === 'answers') {
                const answer = record?.answerSource;
                return answer?.source !== 'attachment' && answer?.page === state.page.number ? answer.box : null;
            }
            return record?.sourceRegions?.find(region => region.page === state.page.number)?.box ??
                (state.page.number === record?.page ? record.sourceBox : null);
        }

        // The view toggle (question area or whole page, remembered) and the jump to the other page of a two-page question.
        function syncSourceButtons() {
            const zoom = get('zoom');
            const box = sourceBox();
            zoom.disabled = !box;
            zoom.textContent = state.zoom && box ? 'Xem cả trang' : state.page.kind === 'answers' ? 'Xem vùng đáp án' : 'Xem vùng câu';
            zoom.setAttribute('aria-pressed', String(Boolean(state.zoom && box)));
            const record = state.result.records[state.active];
            const pages = [...new Set(record?.sourceRegions?.map(region => region.page) ?? [])];
            const other = pages.find(page => page !== state.page.number);
            const button = get('source-other');
            button.hidden = pages.length < 2 || other === undefined;
            if (!button.hidden) {
                button.textContent = `Phần ở trang ${other}`;
                button.dataset.page = String(other);
            }
        }

        // The part of the page on the canvas, in page pixels: a gap's neighbourhood, the question's area, or the page.
        function currentView() {
            const page = state.page;
            if (state.viewOverride) return state.viewOverride;
            const box = sourceBox();
            return state.zoom && box ? viewAround(box, page.width, page.height) : [0, 0, page.width, page.height];
        }

        async function drawPreview() {
            const page = state.page;
            const draw = ++state.drawSequence;
            const image = new Image();
            let url;
            try {
                if (!page.preview) {
                    const response = await request(`${libraryApi}/${state.saved.id}/pages/${page.number}`);
                    if (!response.ok) throw new Error('Không tải được trang nguồn.');
                    url = URL.createObjectURL(await response.blob());
                }
                image.src = page.preview || url;
                await image.decode();
            } catch {
                if (draw === state.drawSequence) {
                    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
                    announce(saveStatus, 'Không tải được trang tài liệu nguồn.', 'error');
                }
                return;
            } finally {
                if (url) URL.revokeObjectURL(url);
            }
            if (draw !== state.drawSequence) return;
            const box = sourceBox();
            const view = currentView();
            const [left, top, right, bottom] = view;
            state.view = view;
            const partial = right - left < page.width || bottom - top < page.height;
            canvas.width = Math.max(1, right - left);
            canvas.height = Math.max(1, bottom - top);
            canvas.setAttribute('aria-label', partial ? `Ảnh một phần trang ${page.number}, quanh câu đang chọn` : `Ảnh trang ${page.number}`);
            const context = canvas.getContext('2d');
            const scaleX = image.naturalWidth / page.width;
            const scaleY = image.naturalHeight / page.height;
            context.drawImage(image, left*scaleX, top*scaleY, canvas.width*scaleX, canvas.height*scaleY,
                0, 0, canvas.width, canvas.height);
            if (box) {
                context.save();
                context.translate(-left, -top);
                context.fillStyle = 'rgba(123, 85, 158, .12)';
                context.strokeStyle = '#69428e';
                context.lineWidth = Math.max(3, canvas.width / 300);
                context.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
                context.strokeRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
                context.restore();
            }
            // Another page: it fades in, so the change is seen (not when the same page is redrawn, nor with reduced motion).
            if (state.drawnPage && state.drawnPage !== page && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                canvas.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
            }
            state.drawnPage = page;
            syncRegion();   // the drawn box follows the view
        }

        const viewKey = 'nihongo:jlpt-view';
        try { state.zoom = localStorage.getItem(viewKey) !== 'page'; } catch { state.zoom = true; }
        get('preview-page').addEventListener('change', event => setPage(null, Number(event.target.value)));

        // ‹ › over the page and ← → / PageUp PageDown in the pane step through the select's options, the same way it does.
        const pageNav = [[get('page-prev'), -1], [get('page-next'), 1]];
        function syncPageNav() {
            const select = get('preview-page');
            for (const [button, step] of pageNav) {
                const target = select.options[select.selectedIndex + step];
                button.disabled = !target;
                button.dataset.tip = target ? `Trang ${target.text}` : '';
                button.setAttribute('aria-label', (step < 0 ? 'Trang trước' : 'Trang sau') + (target ? `: trang ${target.text}` : ''));
            }
        }
        async function turnPage(step) {
            const select = get('preview-page');
            const from = select.selectedIndex;
            const target = select.options[from + step];
            if (!target || state.region.drag) return;
            if (state.region.box && !await askConfirm('Bỏ vùng đang chọn?',
                `Sang trang ${target.text} sẽ bỏ vùng vừa vẽ trên trang ${state.page.number}.`,
                { okLabel: `Sang trang ${target.text}`, cancelLabel: 'Ở lại' })) return;
            if (select.selectedIndex !== from) return;   // the page changed while the box was asked about
            select.selectedIndex = from + step;
            select.dispatchEvent(new Event('change'));
            announce(get('page-status'), `Trang ${target.text} (${from + step + 1}/${select.options.length})`);
            // The button just used may now be disabled (first or last page): keep the focus on the pair.
            const [[prev], [next]] = pageNav;
            if (document.activeElement === prev && prev.disabled) next.focus();
            if (document.activeElement === next && next.disabled) prev.focus();
        }
        pageNav.forEach(([button, step]) => button.addEventListener('click', () => turnPage(step)));
        sourcePane.addEventListener('keydown', event => {
            const step = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 }[event.key];
            if (!step || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
                event.target.closest('input, textarea, select, [contenteditable]')) return;
            event.preventDefault();
            turnPage(step);
        });
        get('zoom').addEventListener('click', () => {
            state.zoom = !state.zoom;
            state.viewOverride = null;
            try { localStorage.setItem(viewKey, state.zoom ? 'question' : 'page'); } catch { /* private mode: not remembered */ }
            syncSourceButtons();
            drawPreview();
        });
        get('source-other').addEventListener('click', event => setPage(event.currentTarget.dataset.page));

        // ───── Chọn vùng: a box on the source page, in the page's own pixels, drawn over whatever part is in view ─────
        const regionBox = get('region-box');
        const regionMenu = get('region-menu');
        const regionInputs = ['left', 'top', 'right', 'bottom'].map(side => get(`region-${side}`));
        const regionActions = [...panel.querySelectorAll('[data-region-action]')];
        const MIN_REGION = 24;

        function setRegionMode(on) {
            state.region.on = on;
            state.region.box = null;
            state.region.drag = null;
            if (!on) state.region.gap = null;
            if (on) document.addEventListener('keydown', regionKey);
            else document.removeEventListener('keydown', regionKey);
            get('region-toggle').setAttribute('aria-pressed', String(on));
            get('region').hidden = !on;
            get('canvas-wrap').classList.toggle('is-selecting', on);
            announce(get('region-message'), on ? 'Bấm giữ rồi kéo trên ảnh trang để vẽ vùng.' : '');
            syncRegion();
            // The page is drawn larger while selecting; bring it into view so the drag can start right away.
            if (on) canvas.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }

        // Draws the box (clipped to the view), places the menu beside it and mirrors the box into the four inputs.
        function syncRegion() {
            const { on, box, busy, drag } = state.region;
            const page = state.page;
            const view = page && (state.view ?? [0, 0, page.width, page.height]);
            const visible = Boolean(on && box && page && box[2] > view[0] && box[0] < view[2] && box[3] > view[1] && box[1] < view[3]);
            regionBox.hidden = !visible;
            if (page) {
                get('region-page').textContent = page.number;
                get('region-size').textContent = `${page.width}×${page.height}`;
                regionInputs.forEach((input, index) => { input.max = String(index % 2 ? page.height : page.width); });
            }
            if (visible) {
                const [viewLeft, viewTop, viewRight, viewBottom] = view;
                const [width, height] = [viewRight - viewLeft, viewBottom - viewTop];
                const [left, top] = [Math.max(box[0], viewLeft), Math.max(box[1], viewTop)];
                const [right, bottom] = [Math.min(box[2], viewRight), Math.min(box[3], viewBottom)];
                const percent = (value, origin, size) => `${(value - origin) / size * 100}%`;
                regionBox.style.setProperty('--region-left', percent(left, viewLeft, width));
                regionBox.style.setProperty('--region-top', percent(top, viewTop, height));
                regionBox.style.setProperty('--region-width', `${(right - left) / width * 100}%`);
                regionBox.style.setProperty('--region-height', `${(bottom - top) / height * 100}%`);
                // The menu hangs under the box's right edge; near the bottom it opens above, on the left half it aligns left.
                regionMenu.style.setProperty('--menu-left', percent(left, viewLeft, width));
                regionMenu.style.setProperty('--menu-right', percent(right, viewLeft, width));
                regionMenu.style.setProperty('--menu-top', percent(top, viewTop, height));
                regionMenu.style.setProperty('--menu-bottom', percent(bottom, viewTop, height));
                regionMenu.dataset.start = String((right - viewLeft) / width < 0.5);
            }
            regionMenu.hidden = !visible || Boolean(drag);
            if (!regionMenu.hidden) {
                // Above the box only when it fits there and not below; otherwise it hangs below, past the image if need be
                // (the source pane scrolls), never up under the sticky exam bar.
                const rect = canvas.getBoundingClientRect();
                const [, viewTop, , viewBottom] = view;
                const scale = rect.height / (viewBottom - viewTop);
                const needed = regionMenu.offsetHeight + 8;
                const below = rect.bottom - (rect.top + (Math.min(box[3], viewBottom) - viewTop) * scale);
                const above = (Math.max(box[1], viewTop) - viewTop) * scale;
                regionMenu.dataset.above = String(below < needed && above >= needed);
            }
            regionInputs.forEach((input, index) => {
                const value = box ? String(box[index]) : '';
                if (input.value !== value && document.activeElement !== input) input.value = value;
            });
            const blocked = !box || busy || state.scanning || state.saving || state.opening;
            const noRecord = !state.result?.records[state.active];
            for (const button of regionActions) {
                button.disabled = blocked || (button.dataset.regionAction !== 'new' && noRecord);
            }
            get('region-menu-status').textContent = busy ? 'Đang quét vùng…' : '';
            get('region-clear').disabled = !box;
        }

        function normalizeBox([x1, y1, x2, y2]) {
            const { width, height } = state.page;
            const clampX = value => Math.min(width, Math.max(0, Math.round(value)));
            const clampY = value => Math.min(height, Math.max(0, Math.round(value)));
            return [clampX(Math.min(x1, x2)), clampY(Math.min(y1, y2)), clampX(Math.max(x1, x2)), clampY(Math.max(y1, y2))];
        }

        // Screen point -> page pixels, through the part of the page that is on the canvas.
        function pagePoint(event) {
            const rect = canvas.getBoundingClientRect();
            const [left, top, right, bottom] = state.view ?? [0, 0, state.page.width, state.page.height];
            return [left + (event.clientX - rect.left) / rect.width * (right - left),
                top + (event.clientY - rect.top) / rect.height * (bottom - top)];
        }

        canvas.addEventListener('pointerdown', event => {
            if (!state.region.on || event.button !== 0 || !state.page) return;
            event.preventDefault();
            canvas.setPointerCapture(event.pointerId);
            const [x, y] = pagePoint(event);
            const box = state.region.box;
            const view = state.view ?? [0, 0, state.page.width, state.page.height];
            // A grab within ~14 screen pixels of an edge moves that edge; inside moves the box; elsewhere starts a new one.
            const reach = 14 * (view[2] - view[0]) / canvas.getBoundingClientRect().width;
            const edges = box ? {
                left: Math.abs(x - box[0]) < reach, right: Math.abs(x - box[2]) < reach,
                top: Math.abs(y - box[1]) < reach, bottom: Math.abs(y - box[3]) < reach
            } : {};
            const near = box && x > box[0] - reach && x < box[2] + reach && y > box[1] - reach && y < box[3] + reach;
            let kind = 'new';
            if (near && Object.values(edges).some(Boolean)) kind = 'edges';
            else if (box && x > box[0] && x < box[2] && y > box[1] && y < box[3]) kind = 'move';
            state.region.drag = { id: event.pointerId, kind, edges, start: [x, y], original: box && [...box] };
        });
        canvas.addEventListener('pointermove', event => {
            const drag = state.region.drag;
            if (!drag || drag.id !== event.pointerId) return;
            const [x, y] = pagePoint(event);
            const [dx, dy] = [x - drag.start[0], y - drag.start[1]];
            if (drag.kind === 'new') {
                state.region.box = normalizeBox([...drag.start, x, y]);
            } else if (drag.kind === 'move') {
                const [left, top, right, bottom] = drag.original;
                const shiftX = Math.min(state.page.width - right, Math.max(-left, dx));
                const shiftY = Math.min(state.page.height - bottom, Math.max(-top, dy));
                state.region.box = normalizeBox([left + shiftX, top + shiftY, right + shiftX, bottom + shiftY]);
            } else {
                const [left, top, right, bottom] = drag.original;
                state.region.box = normalizeBox([left + (drag.edges.left ? dx : 0), top + (drag.edges.top ? dy : 0),
                    right + (drag.edges.right ? dx : 0), bottom + (drag.edges.bottom ? dy : 0)]);
            }
            syncRegion();
        });
        const endDrag = event => {
            const drag = state.region.drag;
            if (!drag || drag.id !== event.pointerId) return;
            state.region.drag = null;
            const box = state.region.box;
            if (box && (box[2] - box[0] < MIN_REGION || box[3] - box[1] < MIN_REGION)) {
                state.region.box = drag.original;
                if (drag.kind === 'new') announce(get('region-message'), 'Vùng quá nhỏ. Kéo rộng hơn.', 'error');
            } else if (box) {
                announce(get('region-message'), `Đã chọn vùng ${box[2] - box[0]}×${box[3] - box[1]} trên trang ${state.page.number}.`);
            }
            syncRegion();
            // The menu that just opened takes the keyboard, so Tab goes through its actions next.
            if (!regionMenu.hidden) regionMenu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
        };
        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', event => {
            if (state.region.drag?.id !== event.pointerId) return;
            state.region.box = state.region.drag.original;
            state.region.drag = null;
            syncRegion();
        });

        function clearRegionBox(message) {
            const fromMenu = regionMenu.contains(document.activeElement);
            state.region.box = null;
            state.region.gap = null;
            announce(get('region-message'), message);
            syncRegion();
            if (fromMenu) get('region-toggle').focus();   // the menu is gone: keep the focus nearby
        }

        function regionKey(event) {
            if (event.key !== 'Escape' || !state.region.on) return;
            if (state.region.drag) {
                state.region.box = state.region.drag.original;
                state.region.drag = null;
                syncRegion();
            } else if (state.region.box) {
                clearRegionBox('Đã hủy vùng chọn.');
            } else {
                setRegionMode(false);
                get('region-toggle').focus();
                return;
            }
            event.preventDefault();
        }

        regionInputs.forEach(input => input.addEventListener('change', () => {
            const values = regionInputs.map(item => Number(item.value));
            if (regionInputs.some(item => item.value === '') || values.some(value => !Number.isInteger(value) || value < 0)) return;
            // Typed values are taken as they are (no swapping), so editing one side at a time never flips the box.
            const [left, top, right, bottom] = values;
            if (right > state.page.width || bottom > state.page.height || right - left < MIN_REGION || bottom - top < MIN_REGION) {
                announce(get('region-message'), `Cần Trái + ${MIN_REGION} ≤ Phải ≤ ${state.page.width} và Trên + ${MIN_REGION} ≤ Dưới ≤ ${state.page.height}.`, 'error');
                return;
            }
            state.region.box = values;
            announce(get('region-message'), '');
            syncRegion();
        }));
        get('region-toggle').addEventListener('click', () => setRegionMode(!state.region.on));
        get('region-cancel').addEventListener('click', () => clearRegionBox('Đã bỏ vùng chọn.'));
        get('region-clear').addEventListener('click', () => {
            clearRegionBox('');
            regionInputs.forEach(input => { input.value = ''; });
            regionInputs[0].focus();
        });
        get('region').addEventListener('submit', event => event.preventDefault());
        regionActions.forEach(button => button.addEventListener('click', () => runRegion(button.dataset.regionAction)));

        // The source for a region scan: the sample, this session's upload, or the saved exam's stored copy, which the
        // server reads itself. A saved image source is stored re-encoded, so this session's original file stays first for it.
        function regionSource() {
            const upload = state.result.upload;
            if (upload?.sample) return { sample: true };
            if (upload?.file && (!state.saved || upload.type !== 'application/pdf')) return { upload };
            if (state.saved?.source) return { exam: state.saved.id };
            throw new Error('Không có tài liệu nguồn để quét vùng.');
        }

        // Part and group for the scanner: from the question just above the box on the same page.
        function regionContext(page, box) {
            const gap = state.region.gap;
            if (gap) return { section: gap.section, group: gap.group };
            const above = state.result.records.filter(record => record.page === page && record.section &&
                (record.sourceRegions?.find(region => region.page === page)?.box ?? record.sourceBox)?.[1] <= box[1]);
            const near = above.at(-1) || state.result.records.find(record => record.page === page && record.section);
            return near ? { section: near.section, group: near.group } : {};
        }

        function regionRecord(found, page, box) {
            return { ...found, page, sourceRegions: [{ page, box }], sourceBox: box, scanOrigin: 'region',
                reviewStatus: 'needs_review', edited: true };
        }

        async function runRegion(purpose) {
            const box = state.region.box;
            const page = state.page;
            const message = get('region-message');
            const result = state.result;
            const active = result.records[state.active];
            if (!box || state.region.busy || state.scanning || state.saving || state.opening) return;
            if (page.kind !== 'questions') return announce(message, 'Chọn vùng trên trang câu hỏi.', 'error');
            if (purpose !== 'new' && !active) return announce(message, 'Chọn một câu hỏi trước.', 'error');
            if (purpose === 'source') {
                active.sourceRegions = [{ page: page.number, box: [...box] }];
                active.sourceBox = [...box];
                active.page = page.number;
                active.edited = true;
                clearRegionBox(`Đã đặt vùng nguồn trang ${page.number} cho ${questionLabel(active)}.`);
                updateReviewNote(active);
                syncSourceButtons();
                drawPreview();
                return;
            }
            if (!state.ready) return announce(message, 'Máy chủ chưa bật bộ xử lý OCR.', 'error');
            state.region.busy = true;
            syncRegion();
            announce(message, 'Đang đọc kỹ vùng đã chọn bằng 3 model…', 'loading');
            try {
                const source = regionSource();
                const profile = ['2020', '2021', 'workbook'].includes(result.profile) ? result.profile : 'auto';
                const query = new URLSearchParams({ page: page.number, box: box.join(','), profile, thorough: '1',
                    ...(get('region-layout').value ? { layout: get('region-layout').value } : {}),
                    ...Object.fromEntries(Object.entries(regionContext(page.number, box)).filter(([, value]) => value != null)) });
                if (source.sample) query.set('sample', '1');
                if (source.exam) query.set('exam', source.exam);
                const scan = () => request(`${api}/scan-region?${query}`, { method: 'POST' });
                const response = source.upload ? await withUpload(source.upload, id => {
                    query.set('upload', id);
                    return scan();
                }) : await scan();
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.message || 'Không quét được vùng này.');
                if (state.result !== result) return;
                // shortcut: a stored image source is re-encoded smaller than the scan saw it; boxes would not line up.
                if (data.width !== page.width || data.height !== page.height) {
                    throw new Error('Kích thước trang nguồn khác bản quét gốc, không quét vùng được. Hãy soạn tay câu này.');
                }
                if (!data.records?.length) throw new Error('Không tách được câu nào trong vùng. Hãy nới rộng vùng hoặc soạn tay.');
                if (purpose === 'rescan') {
                    openCompare(active, regionRecord(data.records[0], page.number, [...box]), result);
                    announce(message, 'Đã quét xong. Chọn phần cần lấy ở khung Kết quả quét lại.', 'success');
                    return;
                }
                // New questions: passages get fresh ids; a filled gap gets its number and its place in the list.
                const gap = state.region.gap;
                const passageIds = new Map();
                let nextPassage = Math.max(0, ...(result.passages ?? []).map(item => item.id)) + 1;
                for (const passage of data.passages ?? []) {
                    if (!data.records.some(record => record.passageId === passage.id)) continue;
                    passageIds.set(passage.id, nextPassage);
                    (result.passages ??= []).push({ ...passage, id: nextPassage++ });
                }
                let nextId = Math.max(0, ...result.records.map(record => record.id)) + 1;
                const added = data.records.map(found => regionRecord({ ...found, id: nextId++,
                    passageId: passageIds.get(found.passageId) }, page.number, [...box]));
                if (gap) {
                    Object.assign(added[0], { number: gap.number, group: added[0].group ?? gap.group,
                        section: added[0].section ?? gap.section, numberingScope: gap.numberingScope });
                    added[0].reviewFlags = (added[0].reviewFlags ?? []).filter(flag => flag !== 'check_number');
                }
                const before = gap ? result.records.indexOf(gap.after) : result.records.findLastIndex(record => record.page < page.number ||
                    (record.page === page.number && (record.sourceBox?.[1] ?? 0) <= box[1]));
                result.records.splice(before + 1, 0, ...added);
                state.region.gap = null;
                state.region.box = null;
                rebuildQuestionList();
                updateSummary();
                selectRecord(before + 1);
                announce(message, `Đã thêm ${added.length} câu từ vùng chọn. Hãy đối chiếu với trang gốc.`, 'success');
            } catch (error) {
                announce(message, error.message, 'error');
            } finally {
                state.region.busy = false;
                syncRegion();
            }
        }

        // ───── Rescan comparison, in the editor column: for each part, the version to keep, from any source ─────
        function partView(record, key) {
            const box = document.createElement('div');
            box.className = 'jlpt-formatted';
            box.lang = 'ja';
            const text = document.createElement('p');
            if (key === 'prompt') appendFormatted(text, record.prompt || '(trống)', record.promptUnderlines, true, record.promptBold);
            else if (key === 'figures') text.textContent = [record.figure && 'Hình câu hỏi', record.choiceFigure && 'Hình các lựa chọn']
                .filter(Boolean).join(', ') || '(không có hình)';
            else {
                const choice = record.choices?.[Number(key.slice(7))];
                if (choice) appendFormatted(text, choice.text || (choice.presentation === 'figure' ? '(hình)' : '(trống)'), choice.underlines, false, choice.bold);
                else text.textContent = '(chưa có)';
            }
            box.append(text);
            return box;
        }

        // Sources: the current question, the merged careful read, each recognizer's own read, and later the AI read.
        function openCompare(record, candidate, result) {
            const sources = [{ key: 'current', label: 'Hiện tại', record }, { key: 'best', label: 'Đọc kỹ (gộp)', record: candidate }];
            (candidate.alternatives ?? []).forEach((alternative, index) => {
                sources.push({ key: `alt-${index}`, label: alternative.label, record: alternative });
            });
            state.compare = { record, candidate, result, sources, picks: {}, typed: {}, aiBusy: false };
            get('compare-ai').hidden = !state.aiReady;
            get('compare-ai').disabled = false;
            get('compare-ai-note').hidden = !state.aiReady;
            announce(get('compare-status'), '');
            renderCompare();
            closeSourceSheet();
            showPane('edit');   // narrow screens: the comparison lives in the editor tab
            get('compare').hidden = false;
            get('compare-title').scrollIntoView({ block: 'nearest' });
            get('compare-title').focus({ preventScroll: true });
        }

        function renderCompare() {
            const compare = state.compare;
            get('compare-list').replaceChildren(...partOptions(compare.sources).map(part => {
                const group = document.createElement('fieldset');
                group.className = 'jlpt-compare-part';
                group.dataset.differs = String(part.differs);
                const legend = document.createElement('legend');
                legend.textContent = part.label;
                const tag = document.createElement('span');
                tag.className = 'jlpt-compare-tag';
                tag.textContent = part.differs ? `${part.options.length} bản khác nhau` : 'giống nhau';
                legend.append(' ', tag);
                group.append(legend);
                const chosen = compare.picks[part.key] ?? part.selected;
                for (const option of part.options) {
                    const row = document.createElement('label');
                    row.className = 'jlpt-compare-option';
                    const radio = document.createElement('input');
                    radio.type = 'radio';
                    radio.name = `jlpt-compare-${part.key}`;
                    radio.value = option.sourceKey;
                    radio.checked = option.sourceKey === chosen;
                    radio.addEventListener('change', () => { compare.picks[part.key] = option.sourceKey; });
                    const body = document.createElement('div');
                    const from = document.createElement('p');
                    from.className = 'jlpt-muted';
                    from.textContent = option.labels.join(' · ');
                    body.append(from, partView(compare.sources.find(source => source.key === option.sourceKey).record, part.key));
                    row.append(radio, body);
                    group.append(row);
                }
                if (part.key !== 'figures') group.append(typedOption(compare, part, chosen));
                return group;
            }));
        }

        // None of the reads is right: the admin types the part, starting from the current text.
        function typedOption(compare, part, chosen) {
            const row = document.createElement('label');
            row.className = 'jlpt-compare-option';
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = `jlpt-compare-${part.key}`;
            radio.value = 'typed';
            radio.checked = chosen === 'typed';
            radio.addEventListener('change', () => { compare.picks[part.key] = 'typed'; });
            const body = document.createElement('div');
            const from = document.createElement('p');
            from.className = 'jlpt-muted';
            from.textContent = 'Tự gõ';
            const prompt = part.key === 'prompt';
            const field = document.createElement(prompt ? 'textarea' : 'input');
            if (prompt) field.rows = 3;
            else field.type = 'text';
            field.lang = 'ja';
            field.setAttribute('aria-label', `${part.label}: tự gõ`);
            field.value = compare.typed[part.key] ?? (prompt ? convertStarSlot(compare.record.prompt, false)
                : compare.record.choices[Number(part.key.slice(7))]?.text ?? '');
            field.addEventListener('input', () => {
                compare.typed[part.key] = field.value;
                compare.picks[part.key] = 'typed';
                radio.checked = true;
            });
            body.append(from, field);
            row.append(radio, body);
            return row;
        }

        function applyTyped(record, key, value) {
            if (key === 'prompt') {
                const prompt = convertStarSlot(value, true);
                record.promptUnderlines = keepUnderlines(record.prompt, prompt, record.promptUnderlines);
                record.promptBold = keepUnderlines(record.prompt, prompt, record.promptBold);
                record.prompt = prompt;
                return;
            }
            const index = Number(key.slice(7));
            while (record.choices.length <= index) record.choices.push({ id: record.choices.length + 1, text: '' });
            const choice = record.choices[index];
            choice.underlines = keepUnderlines(choice.text, value, choice.underlines);
            choice.bold = keepUnderlines(choice.text, value, choice.bold);
            choice.text = value;
        }

        // The AI read: the region as the page shows it, cropped with the same margin the scan uses.
        async function regionImage(pageNumber, box) {
            const page = state.result.pages.find(item => item.number === pageNumber && item.kind === 'questions') ||
                state.result.pages.find(item => item.number === pageNumber);
            let url = page.preview;
            let owned = null;
            if (!url) {
                const response = await request(`${libraryApi}/${state.saved.id}/pages/${page.number}`);
                if (!response.ok) throw new Error('Không tải được trang nguồn.');
                url = owned = URL.createObjectURL(await response.blob());
            }
            try {
                const image = new Image();
                image.src = url;
                await image.decode();
                const pad = Math.round(Math.max(page.width, page.height) * 0.008);
                const [left, top] = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad)];
                const [right, bottom] = [Math.min(page.width, box[2] + pad), Math.min(page.height, box[3] + pad)];
                const [scaleX, scaleY] = [image.naturalWidth / page.width, image.naturalHeight / page.height];
                const crop = document.createElement('canvas');
                crop.width = Math.max(1, Math.round((right - left) * scaleX));
                crop.height = Math.max(1, Math.round((bottom - top) * scaleY));
                crop.getContext('2d').drawImage(image, left * scaleX, top * scaleY, crop.width, crop.height, 0, 0, crop.width, crop.height);
                return await new Promise((resolve, reject) => crop.toBlob(blob => blob ? resolve(blob) : reject(new Error('Không cắt được ảnh vùng.')), 'image/png'));
            } finally {
                if (owned) URL.revokeObjectURL(owned);
            }
        }

        get('compare-ai').addEventListener('click', async () => {
            const compare = state.compare;
            if (!compare || compare.aiBusy) return;
            const status = get('compare-status');
            compare.aiBusy = true;
            get('compare-ai').disabled = true;
            announce(status, 'Đang gửi ảnh vùng tới AI…', 'loading');
            try {
                const { candidate } = compare;
                const image = await regionImage(candidate.page, candidate.sourceBox);
                const query = candidate.section || compare.record.section ? `?section=${candidate.section || compare.record.section}` : '';
                const response = await request(`${api}/read-region-ai${query}`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: image });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.message || 'Chưa đọc được bằng AI.');
                if (state.compare !== compare) return;
                compare.sources = compare.sources.filter(source => source.key !== 'ai');
                compare.sources.push({ key: 'ai', label: 'AI (Gemini)', record: data });
                renderCompare();
                announce(status, 'Đã thêm bản đọc của AI. Hãy đối chiếu với ảnh gốc trước khi chọn.', 'success');
            } catch (error) {
                announce(status, error.message, 'error');
                get('compare-ai').disabled = false;
            } finally {
                compare.aiBusy = false;
            }
        });

        function closeCompare() {
            state.compare = null;
            get('compare').hidden = true;
        }

        get('compare-apply').addEventListener('click', () => {
            const compare = state.compare;
            if (!compare || compare.result !== state.result) return closeCompare();
            const { record, candidate, sources } = compare;
            let taken = 0;
            let fromScan = false;
            for (const part of partOptions(sources)) {
                const chosen = compare.picks[part.key] ?? part.selected;
                if (chosen === 'current') continue;
                if (chosen === 'typed') {
                    // Picked but left as the current text: nothing to take.
                    if (compare.typed[part.key] === undefined) continue;
                    applyTyped(record, part.key, compare.typed[part.key]);
                    taken++;
                    continue;
                }
                applyParts(record, sources.find(source => source.key === chosen).record, [part.key]);
                taken++;
                fromScan ||= chosen !== 'ai';
            }
            if (!taken) return announce(reviewMessage, 'Mọi phần đang giữ bản hiện tại. Chọn bản khác ở phần cần sửa, hoặc bấm Giữ bản cũ.', 'error');
            Object.assign(record, { reviewStatus: 'needs_review', edited: true });
            if (fromScan) {
                Object.assign(record, { sourceRegions: candidate.sourceRegions, sourceBox: candidate.sourceBox, scanOrigin: 'region', page: candidate.page });
                record.group ??= candidate.group;
                record.number ??= candidate.number;
                record.section ??= candidate.section;
            }
            if (record.choices.every(choice => choice.text || choice.presentation)) {
                record.reviewFlags = (record.reviewFlags ?? []).filter(flag => flag !== 'check_choices');
            }
            closeCompare();
            selectRecord(state.result.records.indexOf(record));
            announce(reviewMessage, `Đã lấy ${taken} phần theo lựa chọn của bạn.`, 'success');
            promptField.focus();
        });
        get('compare-discard').addEventListener('click', () => {
            closeCompare();
            announce(reviewMessage, 'Đã giữ bản cũ.');
            promptField.focus();
        });

        // ───── A missing number: scan the space where it should be, or write it by hand ─────
        function boxOn(record, page) {
            return record?.sourceRegions?.find(region => region.page === page)?.box ?? (record?.page === page ? record.sourceBox : null);
        }

        function fillGapByScan(previous, index, number) {
            const records = state.result.records;
            const [before, after] = [records[previous], records[index]];
            selectRecord(previous);
            showPane('source');
            const page = state.page;
            const above = boxOn(before, page.number);
            const below = boxOn(after, page.number);
            // A question's box from the scan can stop above its last row of choices: the choices' own boxes bound it too.
            const choiceEdges = (record, edge) => (record?.choices ?? []).filter(choice => choice.source?.page === page.number)
                .map(choice => choice.source.box[edge]);
            // The scan widens a box by ~0.8% of the page (furigana, underlines): keep that much clear of the neighbours.
            const clear = Math.ceil(Math.max(page.width, page.height) * 0.01);
            const top = above ? Math.max(above[3], ...choiceEdges(before, 3)) + clear : 0;
            const bottom = below ? Math.min(below[1], ...choiceEdges(after, 1)) - clear : page.height;
            const left = above?.[0] ?? Math.round(page.width * 0.05);
            const right = above?.[2] ?? Math.round(page.width * 0.95);
            if (!state.region.on) setRegionMode(true);
            state.region.gap = { number, group: before.group, section: before.section, numberingScope: before.numberingScope, after: before };
            state.region.box = bottom - top >= MIN_REGION ? [left, top, right, bottom] : null;
            state.viewOverride = viewAround([left, Math.min(top, bottom), right, Math.max(top, bottom)], page.width, page.height);
            announce(get('region-message'), state.region.box
                ? `Khung gợi ý cho câu ${number} nằm giữa hai câu liền kề. Chỉnh khung nếu cần rồi chọn Thành câu mới.`
                : `Kéo một khung quanh câu ${number} rồi chọn Thành câu mới.`);
            drawPreview().then(() => regionMenu.hidden || regionMenu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }));
        }

        function fillGapByHand(previous, index, number) {
            const records = state.result.records;
            const before = records[previous];
            const id = records.reduce((largest, record) => Math.max(largest, record.id), 0) + 1;
            records.splice(index, 0, { id, page: before.page, group: before.group ?? null, section: before.section, number,
                prompt: '', addedManually: true, numberingScope: before.numberingScope,
                choices: choices.map((_, position) => ({ id: position + 1, text: '' })), correctChoice: null,
                reviewStatus: 'needs_review', reviewFlags: ['check_choices', 'missing_answer'] });
            rebuildQuestionList();
            updateSummary();
            selectRecord(index);
            showPane('edit');
            promptField.focus();
        }

        get('question').addEventListener('change', event => selectRecord(Number(event.target.value)));
        get('prev').addEventListener('click', () => {
            selectRecord(state.active - 1);
            if (get('prev').disabled) get('question').focus();
        });
        get('next').addEventListener('click', () => {
            selectRecord(state.active + 1);
            if (get('next').disabled) get('question').focus();
        });

        get('add').addEventListener('click', () => {
            const { records, pages } = state.result;
            const draft = records.findIndex(isEmptyManualDraft);
            showPane('edit');   // narrow screens: the new question opens in the editor tab
            if (draft >= 0) {
                selectRecord(draft);
                promptField.focus();
                return;
            }
            const page = state.page.kind === 'questions' ? state.page.number : pages[0].number;
            const current = records[state.active];
            const id = records.reduce((largest, record) => Math.max(largest, record.id), 0) + 1;
            const record = { id, page, group: null, number: null, prompt: '', addedManually: true,
                choices: choices.map((_, index) => ({ id: index + 1, text: '' })), correctChoice: null,
                numberingScope: current?.page === page ? current.numberingScope : undefined,
                reviewStatus: 'needs_review', reviewFlags: ['check_number', 'check_choices', 'missing_answer'] };
            records.push(record);
            get('question').add(new Option(questionLabel(record), records.length - 1));
            renderBulkList();
            renderQuestionList();
            updateSummary();
            selectRecord(records.length - 1);
            promptField.focus();
        });

        get('delete-record').addEventListener('click', () => deleteRecords([state.active]));
        get('bulk').addEventListener('toggle', renderBulkList);
        get('bulk-list').addEventListener('change', syncBulk);
        get('bulk-none').addEventListener('click', () => {
            get('bulk-list').querySelectorAll('input:checked').forEach(box => { box.checked = false; });
            syncBulk();
        });
        get('bulk-delete').addEventListener('click', () => deleteRecords(
            [...get('bulk-list').querySelectorAll('input:checked')].map(box => Number(box.value))));
        get('undo-button').addEventListener('click', undoDelete);
        get('undo').addEventListener('focusin', () => clearTimeout(state.undo?.timer));
        get('undo').addEventListener('focusout', () => setTimeout(restartUndoTimer));

        get('discard-draft').addEventListener('click', () => {
            const { records } = state.result;
            if (!isEmptyManualDraft(records[state.active])) return;
            records.splice(state.active, 1);
            const selector = get('question');
            rebuildQuestionList();
            selectRecord(Math.min(state.active, records.length - 1));
            updateSummary();
            (records.length ? selector : get('add')).focus();
        });

        // ───── Soạn tay: the toolbar writes the same stored formats the OCR does (★ slots, （　）, underline offsets, figures) ─────
        const imageLimit = 2 * 1024 * 1024;
        const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
        let composeField = promptField;

        function activeRecord() {
            return state.result?.records[state.active];
        }

        function fieldName(field) {
            return field === promptField ? 'Nội dung câu hỏi' : `Lựa chọn ${choices.indexOf(field) + 1}`;
        }

        // Marks a toolbar change the way typing does, and redraws the preview at once.
        function composed(record) {
            record.reviewStatus = 'needs_review';
            record.edited = true;
            showFormatted(record);
            const [open, originalOpen] = [get('passage').open, get('passage-original').open];
            showPassage(state.result.passages?.find(item => item.id === record.passageId));
            [get('passage').open, get('passage-original').open] = [open, originalOpen];
            showQuestionFigures(record);
            updateReviewNote(record);
            updateSummary();
        }

        function insertAtCursor(field, text) {
            field.focus();
            field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
            field.dispatchEvent(new Event('input', { bubbles: true }));
        }

        function insertStar() {
            if (!activeRecord()) return;
            insertAtCursor(promptField, starCluster(get('star-position').value));
            announce(get('compose-message'), `Đã chèn 4 ô trống, ★ ở ô ${get('star-position').value}.`);
        }

        function insertParen() {
            if (!activeRecord()) return;
            insertAtCursor(composeField, PAREN_BLANK);
            announce(get('compose-message'), `Đã chèn ô ngoặc vào ${fieldName(composeField).toLowerCase()}.`);
        }

        // kind: 'underline' -> promptUnderlines / choice.underlines, 'bold' -> promptBold / choice.bold (code-point spans).
        function toggleFieldMark(kind) {
            const record = activeRecord();
            const field = composeField;
            const name = kind === 'bold' ? 'In đậm' : 'Gạch chân';
            if (!record) return;
            const [from, to] = [field.selectionStart, field.selectionEnd];
            if (from === to) {
                announce(get('compose-message'), `Bôi đen chữ trong ${fieldName(field).toLowerCase()} rồi bấm ${name}.`, 'error');
                field.focus();
                return;
            }
            let start = codePoints(field.value, from);
            let end = codePoints(field.value, to);
            if (field === promptField) {
                // The field shows ★ where the stored prompt has __★__.
                start = storageOffset(field.value, start);
                end = storageOffset(field.value, end);
                const key = kind === 'bold' ? 'promptBold' : 'promptUnderlines';
                record[key] = toggleUnderline(record[key], start, end, Array.from(record.prompt).length);
            } else {
                const choice = record.choices[choices.indexOf(field)];
                const key = kind === 'bold' ? 'bold' : 'underlines';
                choice[key] = toggleUnderline(choice[key], start, end, Array.from(choice.text).length);
            }
            composed(record);
            announce(get('compose-message'), `Đã đổi ${name.toLowerCase()} “${field.value.slice(from, to)}”.`);
            field.focus();
            field.setSelectionRange(from, to);
        }

        // ── images: question, a choice, or the linked passage; kept as figures like the OCR crops, saved through the media store
        function figureSlots(record) {
            const passage = state.result.passages?.find(item => item.id === record.passageId);
            return [{ value: 'question', label: 'Câu hỏi' },
                ...record.choices.map((choice, index) => ({ value: `choice-${index}`, label: `Lựa chọn ${index + 1}` })),
                ...(passage ? [{ value: 'passage', label: 'Đoạn đọc' }] : [])];
        }

        function figuresOf(record) {
            const passage = state.result.passages?.find(item => item.id === record.passageId);
            const list = [];
            if (record.figure) list.push({ figure: record.figure, label: 'Câu hỏi', remove: () => { delete record.figure; } });
            if (record.choiceFigure) list.push({ figure: record.choiceFigure, label: 'Các lựa chọn in trên đề', remove: () => { delete record.choiceFigure; } });
            record.choices.forEach((choice, index) => {
                if (choice.figure) list.push({ figure: choice.figure, label: `Lựa chọn ${index + 1}`, remove: () => { delete choice.figure; } });
            });
            (passage?.figures ?? []).forEach(figure => list.push({ figure, label: 'Đoạn đọc', remove: () => {
                passage.figures = passage.figures.filter(item => item !== figure);
            } }));
            return list;
        }

        function showQuestionFigures(record) {
            const figures = [record.figure && sourceFigure(record.figure, record.figure.alt || 'Hình trong đề'),
                record.choiceFigure && sourceFigure(record.choiceFigure, 'Các lựa chọn in trên đề')].filter(Boolean);
            get('question-figures').replaceChildren(...figures);
            get('question-figures').hidden = !figures.length;
            renderImages(record);
        }

        function renderImages(record) {
            const target = get('image-target');
            const previous = target.value;
            target.replaceChildren(...figureSlots(record).map(slot => new Option(slot.label, slot.value)));
            if ([...target.options].some(option => option.value === previous)) target.value = previous;
            const pictures = figuresOf(record);
            get('image-count').textContent = pictures.length ? `(${pictures.length})` : '';
            if (pictures.length) get('images-box').open = true;
            get('image-list').replaceChildren(...pictures.map(entry => {
                const item = document.createElement('li');
                const thumb = document.createElement('img');
                thumb.src = entry.figure.src || '';
                thumb.alt = '';
                thumb.width = entry.figure.width;
                thumb.height = entry.figure.height;
                const details = document.createElement('div');
                const title = document.createElement('strong');
                title.textContent = entry.label;
                const alt = document.createElement('label');
                alt.textContent = 'Mô tả ảnh';
                const input = document.createElement('input');
                input.maxLength = 200;
                input.value = entry.figure.alt || '';
                input.addEventListener('change', () => {
                    entry.figure.alt = input.value.trim() || undefined;
                    composed(record);
                });
                alt.append(input);
                const actions = document.createElement('div');
                actions.className = 'jlpt-key-controls';
                const replace = document.createElement('button');
                replace.type = 'button';
                replace.className = 'jlpt-button jlpt-button--outline';
                replace.textContent = 'Thay ảnh';
                replace.setAttribute('aria-label', `Thay ảnh của ${entry.label}`);
                replace.addEventListener('click', () => chooseImage(entry));
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'jlpt-button jlpt-button--outline jlpt-delete';
                remove.textContent = 'Xóa ảnh';
                remove.setAttribute('aria-label', `Xóa ảnh của ${entry.label}`);
                remove.addEventListener('click', () => {
                    entry.remove();
                    composed(record);
                    announce(get('image-message'), `Đã xóa ảnh của ${entry.label}.`);
                    get('image-choose').focus();
                });
                actions.append(replace, remove);
                details.append(title, alt, actions);
                item.append(thumb, details);
                return item;
            }));
        }

        let imageRequest = null;
        function chooseImage(replacing = null) {
            if (!activeRecord()) return;
            imageRequest = { record: activeRecord(), replacing, target: get('image-target').value, alt: get('image-alt').value.trim() };
            get('image-file').click();
        }

        async function readImage(file) {
            if (!file || !imageTypes.has(file.type) || !/\.(png|jpe?g|webp)$/i.test(file.name)) {
                throw new Error('Chọn ảnh PNG, JPG hoặc WebP.');
            }
            if (!file.size || file.size > imageLimit) throw new Error(`Ảnh cần nhỏ hơn ${storageSize(imageLimit)}.`);
            let bitmap;
            try {
                bitmap = await createImageBitmap(file);
            } catch {
                throw new Error('Không đọc được ảnh này.');
            }
            const { width, height } = bitmap;
            bitmap.close();
            if (width > 10000 || height > 10000 || width * height > 24_000_000) throw new Error('Ảnh quá lớn (tối đa 24 megapixel).');
            return { width, height, src: await fileDataUrl(file) };
        }

        get('image-file').addEventListener('change', async event => {
            const file = event.target.files[0];
            event.target.value = '';
            const job = imageRequest;
            imageRequest = null;
            if (!file || !job || job.record !== activeRecord()) return;
            const { record } = job;
            try {
                const image = await readImage(file);
                if (record !== activeRecord()) return;
                if (job.replacing) {
                    const { figure } = job.replacing;
                    // A new picture replaces the stored one: the old assetId must not be sent again.
                    delete figure.assetId;
                    delete figure.box;
                    Object.assign(figure, image);
                } else {
                    const label = figureSlots(record).find(slot => slot.value === job.target)?.label || 'Câu hỏi';
                    const figure = { page: record.page, box: null, ...image, manual: true,
                        alt: job.alt || `Hình minh họa ${label.toLowerCase()}${record.number ? ` câu ${record.number}` : ''}` };
                    if (job.target === 'passage') {
                        const passage = state.result.passages.find(item => item.id === record.passageId);
                        (passage.figures ??= []).push(figure);
                    } else if (job.target.startsWith('choice-')) {
                        record.choices[Number(job.target.slice(7))].figure = figure;
                    } else {
                        record.figure = figure;
                    }
                    get('image-alt').value = '';
                }
                composed(record);
                announce(get('image-message'), `Đã gắn ảnh ${file.name}. Ảnh được lưu khi bấm Lưu bộ đề.`, 'success');
            } catch (error) {
                announce(get('image-message'), error.message, 'error');
            }
        });
        get('image-choose').addEventListener('click', () => chooseImage());

        function addImageFromToolbar() {
            const target = get('image-target');
            target.value = composeField === promptField ? 'question' : `choice-${choices.indexOf(composeField)}`;
            const reveal = () => {
                get('images').scrollIntoView({ block: 'nearest' });
                get('image-alt').focus();
            };
            // A closed fold animates open (content-visibility), and its field can take focus only once that has finished.
            const box = get('images-box');
            if (box.open) return reveal();
            box.open = true;
            requestAnimationFrame(() => Promise.all(box.getAnimations({ subtree: true }).map(motion => motion.finished))
                .then(reveal, reveal));
            announce(get('compose-message'), `Nhập mô tả ảnh rồi bấm Chọn ảnh để gắn vào ${fieldName(composeField).toLowerCase()}.`);
        }

        for (const field of [promptField, ...choices]) {
            field.addEventListener('focus', () => {
                composeField = field;
                get('compose-target').textContent = `Áp dụng cho: ${fieldName(field)}`;
            });
        }
        get('insert-star').addEventListener('click', insertStar);
        get('insert-paren').addEventListener('click', insertParen);
        for (const [id, kind] of [['toggle-underline', 'underline'], ['toggle-bold', 'bold']]) {
            get(id).addEventListener('mousedown', event => event.preventDefault());   // keep the text selection
            get(id).addEventListener('click', () => toggleFieldMark(kind));
        }
        get('add-image').addEventListener('click', addImageFromToolbar);
        editor.addEventListener('keydown', event => {
            if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const action = { KeyS: insertStar, KeyP: insertParen, KeyU: () => toggleFieldMark('underline'),
                KeyB: () => toggleFieldMark('bold'), KeyI: addImageFromToolbar }[event.code];
            if (!action) return;
            event.preventDefault();
            action();
        });

        // ── question type: part, passage link, number of choices, listening
        function syncMeta(record) {
            get('edit-section').value = record.section ?? '';
            const passages = state.result.passages ?? [];
            get('edit-passage').replaceChildren(new Option('Không gắn', ''), ...passages.map(passage =>
                new Option(`Đoạn ${passage.id}: ${Array.from((passage.text || '').trim()).slice(0, 24).join('')}`, passage.id)));
            get('edit-passage').value = record.passageId != null ? String(record.passageId) : '';
            get('edit-passage').disabled = !passages.length;
            get('edit-choice-count').value = String(Math.max(2, record.choices.length));
            get('edit-audio').checked = Boolean(record.requiresAudio);
            if (record.addedManually) get('meta-box').open = true;   // a hand-made question needs its part and group set
        }

        get('meta').addEventListener('change', event => {
            const record = activeRecord();
            if (!record) return;
            const field = event.target;
            if (field.id === 'jlpt-edit-section') {
                if (field.value) record.section = field.value;
                else delete record.section;
            } else if (field.id === 'jlpt-edit-passage') {
                if (field.value) record.passageId = Number(field.value);
                else delete record.passageId;
            } else if (field.id === 'jlpt-edit-choice-count') {
                const count = Number(field.value);
                record.choices = Array.from({ length: count }, (_, index) => record.choices[index] ?? { id: index + 1, text: '' });
                if (record.correctChoice > count) record.correctChoice = null;
            } else if (field.id === 'jlpt-edit-audio') {
                record.requiresAudio = field.checked || undefined;
                if (!field.checked) delete record.requiresAudio;
            }
            record.reviewStatus = 'needs_review';
            record.edited = true;
            selectRecord(state.active);
            field.focus();
            updateSummary();
            syncAudio();
        });

        editor.addEventListener('input', event => {
            if (event.target.id === 'jlpt-explanation') {
                const record = state.result.records[state.active];
                if (event.target.value.trim()) record.explanation = event.target.value;
                else delete record.explanation;
                record.edited = true;
                return;
            }
            // The toolbar, image and type controls keep their own handlers; picking a question is not an edit.
            if (event.target.closest('#jlpt-compose, #jlpt-images, #jlpt-meta, #jlpt-passage, #jlpt-question, [name="jlpt-answer-choice"]')) return;
            const record = state.result.records[state.active];
            const answer = Number(answerField.value) || null;
            const group = Number(partField.value) || null;
            const number = Number(numberField.value) || null;
            if (answer !== record.correctChoice || number !== record.number || group !== record.group) delete record.answerSource;
            if (number && number !== record.number) {
                record.reviewFlags = record.reviewFlags.filter(flag => flag !== 'check_number');
            }
            const prompt = convertStarSlot(promptField.value, true);
            record.promptUnderlines = keepUnderlines(record.prompt, prompt, record.promptUnderlines);
            record.promptBold = keepUnderlines(record.prompt, prompt, record.promptBold);
            record.prompt = prompt;
            record.group = group;
            record.number = number;
            record.correctChoice = answer;
            if (answer) record.reviewFlags = record.reviewFlags.filter(flag => flag !== 'missing_answer');
            record.choices.forEach((choice, index) => {
                const value = choices[index].value;
                choice.underlines = keepUnderlines(choice.text, value, choice.underlines);
                choice.bold = keepUnderlines(choice.text, value, choice.bold);
                choice.text = value;
            });
            record.reviewStatus = 'needs_review';
            record.edited = true;
            announce(reviewMessage, '');
            showFormatted(record);
            updateReviewNote(record);
            updateSummary();
        });

        editor.addEventListener('submit', event => {
            event.preventDefault();
            const record = state.result.records[state.active];
            const missingChoice = record.choices.some(choice => !choice.text.trim() &&
                !(choice.presentation === 'figure' && (record.figure || record.choiceFigure)) &&
                !(choice.presentation === 'audio' && (state.audio || hasClip(record))));
            const readOut = record.choices.every(choice => choice.presentation === 'audio');
            if (!record.group || !record.number || (!record.prompt.trim() && !readOut) || missingChoice || !record.correctChoice ||
                (record.requiresAudio && !state.audio && !hasClip(record))) {
                announce(reviewMessage, 'Điền thông tin, lựa chọn và đáp án. Với câu nghe, hãy gắn thêm tệp MP3.', 'error');
                return;
            }
            if (hasDuplicateNumber(record)) {
                announce(reviewMessage, 'Số câu đã có trong nhóm này. Hãy kiểm tra lại.', 'error');
                numberField.focus();
                return;
            }
            record.reviewStatus = 'reviewed';
            record.reviewFlags = [];
            record.edited = true;
            updateReviewNote(record);
            updateSummary();
            announce(reviewMessage, 'Đã duyệt câu này.', 'success');
            (get('next').disabled ? get('question') : get('next')).focus();
        });

        get('export').addEventListener('click', async () => {
            const button = get('export');
            button.disabled = true;
            try {
                const result = state.result;
                await state.audioLoad;
                if (state.result !== result) return;
                const { filename, level, profile, pages, totalPages, passages, sections } = result;
                const records = result.records.filter(record => !isEmptyManualDraft(record));
                const audio = state.audio;
                const listeningAudio = audio ? { filename: audio.filename, mimeType: audio.blob.type,
                    src: await fileDataUrl(audio.blob) } : undefined;
                const output = { schemaVersion: 1, filename, level, profile, totalPages, passages, sections,
                    listeningAudio,
                    status: records.length && records.every(record => record.reviewStatus === 'reviewed') ? 'reviewed' : 'needs_review',
                    pages: pages.map(({ preview, ...data }) => data),
                    records: records.map(({ edited, addedManually, ...data }) => data) };
                const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `${filename.replace(/\.[^.]+$/, '')}-jlpt.json`;
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            } catch {
                announce(scanMessage, 'Không tạo được tệp JSON. Hãy thử lại.', 'error');
            } finally {
                button.disabled = false;
            }
        });

        // The panes below stick under the exam bar, whose height follows its wrapping and the save status line.
        new ResizeObserver(([entry]) => get('workarea').style.setProperty('--jlpt-bar-h',
            `${Math.ceil(entry.borderBoxSize[0].blockSize)}px`)).observe(get('exam-bar'));
        syncSetup();
        if (detailId) {
            get('detail').hidden = false;
            get('detail-nav').hidden = previewMode;
            get('connection').hidden = detailId !== 'new';
            showStep(detailId === 'new' ? 'source' : 'review', { history: 'replace' });
            get('title').textContent = detailId === 'new' ? 'Thêm bộ đề JLPT' : 'Chi tiết bộ đề';
            if (detailId === 'new') state.libraryReady = !previewMode;
            else openExam(detailId);
            loadStatus();
            if (!previewMode) window.addEventListener('beforeunload', event => {
                if (state.saving || (state.result && (!state.saved || hasPendingChanges()))) {
                    event.preventDefault();
                    event.returnValue = '';
                }
            });
        } else {
            get('library').hidden = false;
            loadLibrary().then(() => {
                if (urlParams.get('deleted') === '1') announce(libraryStatus, 'Đã xóa bộ đề.');
                if (urlParams.get('deleted') === 'media') announce(libraryStatus, 'Đã xóa bộ đề. Một số tệp cần dọn trên máy chủ.');
                if (urlParams.has('deleted')) history.replaceState(null, '', 'admin.html#tab-jlpt');
            });
        }
    };

    if (document.body.hasAttribute('data-jlpt-preview')) window.initJlptImport();
})();
