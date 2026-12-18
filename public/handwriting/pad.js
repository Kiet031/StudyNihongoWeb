(() => {
    const workerUrl = new URL('./worker.mjs', document.currentScript.src);
    const delay = 100;
    const maxStrokes = 32;
    const maxPoints = 512;

    window.initDictionaryHandwriting = function (input, onOpen) {
        const get = name => document.getElementById(`handwriting-${name}`);
        const toggle = get('toggle');
        const panel = get('pad');
        const canvas = get('canvas');
        const context = canvas?.getContext('2d');
        if (!context || typeof Worker === 'undefined') return null;

        const closeButton = get('close');
        const undo = get('undo');
        const clear = get('clear');
        const filter = get('filter');
        const scripts = get('scripts');
        const suggestions = get('candidates');
        const retry = get('retry');
        const status = get('status');
        const hint = get('hint');
        const strokes = [];
        let active = null;
        let worker;
        let ready = false;
        let failed = false;
        let timer;
        let revision = 0;
        let frame;
        let ink;
        let candidateTouch;
        let hintTimer;

        // On phones the idle hint sits over the canvas: shown on open, faded after 4s or at the first stroke.
        function fadeHint(faded) {
            clearTimeout(hintTimer);
            hint?.classList.toggle('is-faded', faded);
            if (!faded) hintTimer = setTimeout(() => fadeHint(true), 4000);
        }

        function announce(message, state = '') {
            status.dataset.state = state;
            status.textContent = message;
        }

        function setFilterOpen(open) {
            scripts.hidden = !open;
            filter.setAttribute('aria-expanded', String(open));
        }

        function render() {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = null;
                const width = canvas.width;
                const height = canvas.height;
                context.clearRect(0, 0, width, height);
                context.lineWidth = Math.min(width, height) * 0.019;
                context.lineCap = 'round';
                context.lineJoin = 'round';
                context.strokeStyle = ink;
                context.fillStyle = ink;
                for (const stroke of active ? [...strokes, active.points] : strokes) {
                    const [[x, y]] = stroke;
                    context.beginPath();
                    if (stroke.length === 1) {
                        context.arc(x * width, y * height, context.lineWidth / 2, 0, Math.PI * 2);
                        context.fill();
                    } else {
                        context.moveTo(x * width, y * height);
                        for (const [px, py] of stroke.slice(1)) context.lineTo(px * width, py * height);
                        context.stroke();
                    }
                }
            });
        }

        function resize() {
            if (panel.hidden) return;
            const bounds = canvas.getBoundingClientRect();
            const ratio = Math.min(window.devicePixelRatio || 1, 3);
            canvas.width = Math.max(1, Math.round(bounds.width * ratio));
            canvas.height = Math.max(1, Math.round(bounds.height * ratio));
            ink = getComputedStyle(canvas).color;
            render();
        }

        function invalidate() {
            revision++;
            clearTimeout(timer);
            suggestions.replaceChildren();
        }

        function syncControls() {
            undo.disabled = Boolean(active) || !strokes.length;
            clear.disabled = !active && !strokes.length;
        }

        function requestCandidates() {
            invalidate();
            syncControls();
            if (failed || panel.hidden) return;
            if (!ready) {
                announce('Đang tải mẫu…', 'busy');
                return;
            }
            if (!strokes.length) {
                announce('Viết một chữ', 'idle');
                return;
            }
            announce('Đang nhận diện…', 'busy');
            const version = revision;
            const script = scripts.querySelector(':checked').value;
            timer = setTimeout(() => worker?.postMessage({ revision: version, strokes, script }), delay);
        }

        function unavailable(instance) {
            if (worker !== instance) return;
            worker?.terminate();
            worker = null;
            ready = false;
            failed = true;
            invalidate();
            if (panel.hidden) return;
            retry.hidden = false;
            announce('Chưa tải được mẫu chữ.', 'error');
        }

        function load() {
            retry.hidden = true;
            failed = false;
            announce('Đang tải mẫu…', 'busy');
            let instance;
            try {
                instance = new Worker(workerUrl, { type: 'module', name: 'nihongo-handwriting' });
                worker = instance;
            } catch {
                unavailable(worker);
                return;
            }
            instance.addEventListener('error', () => unavailable(instance));
            instance.addEventListener('message', ({ data }) => {
                if (worker !== instance) return;
                if (data.type === 'unavailable') {
                    unavailable(instance);
                    return;
                }
                if (data.type === 'ready') {
                    ready = true;
                    requestCandidates();
                    return;
                }
                if (data.revision !== revision || panel.hidden || active) return;
                for (const character of data.candidates) {
                    const item = document.createElement('li');
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.lang = 'ja';
                    button.textContent = character;
                    button.dataset.character = character;
                    item.append(button);
                    suggestions.append(item);
                }
                suggestions.scrollLeft = 0;
                if (data.candidates.length) announce(`${data.candidates.length} chữ gợi ý`, 'results');
                else announce('Chưa nhận ra chữ.');
            });
        }

        function clearDrawing() {
            const pointer = active?.id;
            active = null;
            if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
            strokes.length = 0;
            requestCandidates();
            render();
        }

        function close(restoreFocus = true) {
            if (panel.hidden) return;
            panel.hidden = true;
            toggle.setAttribute('aria-expanded', 'false');
            setFilterOpen(false);
            clearDrawing();
            if (restoreFocus) toggle.focus();
        }

        function open() {
            panel.hidden = false;
            toggle.setAttribute('aria-expanded', 'true');
            onOpen();
            resize();
            fadeHint(false);
            panel.scrollIntoView({ block: 'nearest' });
            if (!worker) load();
            else requestCandidates();
        }

        function appendPoints(event, includeLast = false) {
            const bounds = canvas.getBoundingClientRect();
            const samples = event.getCoalescedEvents?.();
            for (const sample of samples?.length ? samples : [event]) {
                const x = Math.max(0, Math.min(1, (sample.clientX - bounds.left) / bounds.width));
                const y = Math.max(0, Math.min(1, (sample.clientY - bounds.top) / bounds.height));
                const point = [x, y];
                const last = active.points.at(-1);
                if (last && Math.hypot(last[0] - x, last[1] - y) < 0.003) continue;
                if (active.points.length < maxPoints) active.points.push(point);
                else if (includeLast) active.points[maxPoints - 1] = point;
            }
            render();
        }

        canvas.addEventListener('pointerdown', event => {
            if (active || event.button !== 0 || strokes.length >= maxStrokes) return;
            invalidate();
            fadeHint(true);
            active = { id: event.pointerId, points: [] };
            canvas.setPointerCapture(event.pointerId);
            appendPoints(event);
            syncControls();
        });
        canvas.addEventListener('pointermove', event => {
            if (active?.id === event.pointerId) appendPoints(event);
        });
        canvas.addEventListener('pointerup', event => {
            if (active?.id !== event.pointerId) return;
            appendPoints(event, true);
            strokes.push(active.points);
            active = null;
            requestCandidates();
        });
        for (const type of ['pointercancel', 'lostpointercapture']) {
            canvas.addEventListener(type, event => {
                if (active?.id !== event.pointerId) return;
                active = null;
                requestCandidates();
                render();
            });
        }

        toggle.addEventListener('click', () => { if (panel.hidden) open(); else close(); });
        closeButton.addEventListener('click', () => close());
        panel.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                if (scripts.hidden) close();
                else {
                    setFilterOpen(false);
                    filter.focus();
                }
            }
        });
        filter.addEventListener('click', () => setFilterOpen(scripts.hidden));
        scripts.addEventListener('change', event => {
            const choice = event.target;
            const active = choice.value !== 'all';
            const label = active ? `Lọc theo loại chữ (${choice.labels[0].textContent.trim()})` : 'Lọc theo loại chữ';
            filter.dataset.filtered = String(active);
            filter.setAttribute('aria-label', label);
            filter.title = label;
            requestCandidates();
        });
        undo.addEventListener('click', () => {
            strokes.pop();
            requestCandidates();
            render();
        });
        clear.addEventListener('click', clearDrawing);
        retry.addEventListener('click', load);
        function selectCandidate(button, keyboard = false) {
            if (!button || !suggestions.contains(button)) return;
            input.value += button.dataset.character;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            clearDrawing();
            announce(`Đã thêm ${button.dataset.character}`, 'added');
            if (keyboard) filter.focus({ preventScroll: true });
        }
        suggestions.addEventListener('click', event => {
            selectCandidate(event.target.closest('button[data-character]'), event.detail === 0);
        });
        // A quick tap after drawing or scrolling can arrive without a synthetic click.
        suggestions.addEventListener('pointerdown', event => {
            if (event.pointerType !== 'touch' || !event.isPrimary) return;
            const button = event.target.closest('button[data-character]');
            candidateTouch = button ? { button, id: event.pointerId, x: event.clientX, y: event.clientY } : null;
        });
        suggestions.addEventListener('pointerup', event => {
            if (candidateTouch?.id !== event.pointerId) return;
            const { button, x, y } = candidateTouch;
            candidateTouch = null;
            const distance = Math.hypot(x - event.clientX, y - event.clientY);
            const target = document.elementFromPoint(event.clientX, event.clientY);
            if (distance <= 10 && button.contains(target)) selectCandidate(button);
        });
        suggestions.addEventListener('pointercancel', event => {
            if (candidateTouch?.id === event.pointerId) candidateTouch = null;
        });

        if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
        else window.addEventListener('resize', resize);
        // Đổi sáng/tối thì nét đã vẽ đổi màu theo (màu nét lấy từ CSS của canvas).
        window.addEventListener('nihongo-theme', () => requestAnimationFrame(() => { ink = getComputedStyle(canvas).color; render(); }));
        toggle.hidden = false;
        return { close, isOpen: () => !panel.hidden };
    };
})();
