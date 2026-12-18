// Sakuga reactions for the FlashCard page, on window.SakugaFX (public/vendor/sakuga-vfx/core.js).
// Everything here only decorates: grading, counts, undo and saving stay in flashcard.js. Without the core, or under
// prefers-reduced-motion (SakugaFX.calm), stamp() returns false so the caller keeps its plain CSS path, bar() sets
// the fill at once, and done() calls back straight away. No sound then either.
(() => {
    const fx = window.SakugaFX;
    const VOLUME_KEY = 'nihongo.effectsVolume';
    const live = () => Boolean(fx) && !fx.calm;
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const out = t => 1 - (1 - t) ** 3, inn = t => t * t * t;
    const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

    // Two tones and a line, taken from the Nihongo tokens each time so a light/dark switch is followed.
    function theme() {
        if (!fx) return;
        Object.assign(fx.P, { fill: token('--ds-surface'), shade: token('--ds-paper-grid'), line: token('--ds-ink'), accent: token('--ds-shu'), ink: token('--ds-ink'), sfx: [token('--ds-ink'), token('--ds-surface')] });
    }
    // A word stays inside the viewport (page coordinates).
    const inView = (x, size) => clamp(x, scrollX + size / 2 + 8, scrollX + innerWidth - size / 2 - 8);

    // ───── sound: "cộp", synthesised, so no recorded file is shipped ─────
    function volume() {
        try { const v = localStorage.getItem(VOLUME_KEY); if (v !== null && v !== '' && Number.isFinite(+v)) return clamp(+v / 100); } catch { /* storage blocked: default */ }
        return 0.6;
    }
    let audio = null;
    // Called inside the click/key/swipe, so the browser lets the audio context start.
    function prime() {
        if (!live() || !volume()) return;
        try { audio ||= new AudioContext(); if (audio.state === 'suspended') audio.resume(); } catch { audio = null; }
    }
    // A stamp sound: a sine whose pitch drops (the seal's body) and a short paper click on top. Under 200 ms.
    function tone({ from, to, length, gain, click }) {
        const v = volume();
        if (!audio || !v || !live()) return;
        const t = audio.currentTime, master = audio.createGain();
        master.gain.value = 0.5 * v * gain;
        master.connect(audio.destination);
        const body = audio.createOscillator(), bodyGain = audio.createGain();
        body.type = 'sine';
        body.frequency.setValueAtTime(from, t);
        body.frequency.exponentialRampToValueAtTime(to, t + length * 0.73);
        bodyGain.gain.setValueAtTime(0.0001, t);
        bodyGain.gain.exponentialRampToValueAtTime(1, t + 0.004);
        bodyGain.gain.exponentialRampToValueAtTime(0.0001, t + length);
        body.connect(bodyGain).connect(master);
        body.start(t);
        body.stop(t + length + 0.01);
        if (!click) return;
        const noise = audio.createBuffer(1, Math.round(audio.sampleRate * 0.03), audio.sampleRate), data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
        const paper = audio.createBufferSource(), band = audio.createBiquadFilter(), clickGain = audio.createGain();
        band.type = 'bandpass'; band.frequency.value = 1800; band.Q.value = 0.8; clickGain.gain.value = click;
        paper.buffer = noise;
        paper.connect(band).connect(clickGain).connect(master);
        paper.start(t);
    }

    // ───── a seal stamped onto the card, then the card filed into its tally ─────
    // Beats (seconds): lift 0–0.09 (big, raised, tilted, still rising) · slam 0.09–0.12 · HIT 0.12 (card and seal squash, the
    // kind's impact, one sound-effect word, its sound) · settle (seal bounces on a spring, ink bleeds) · 0.20–0.40 the card shrinks
    // into its box; from 0.30 the seal and its label shrink away. Both kinds share this; they differ in force.
    const HIT = 0.12, FLY = 0.2, END = 0.4;
    let running = null;

    // Đã biết: a celebration. 覚えた comes down hard: bursts at the rim, wedges, dust, chips, ドン! and a full "cộp".
    function knownImpact(c) {
        const r = c.w / 2;
        fx.burst(c.x + r * 1.02, c.y + r * 0.42, { r: r * 0.36, spikes: 10, life: 0.24 });
        fx.burst(c.x - r * 1.02, c.y + r * 0.42, { r: r * 0.3, spikes: 9, life: 0.22 });
        fx.ticks(c.x, c.y, { n: 3, r: r + 10, len: 15, dir: -2.5, fan: 0.36, life: 0.34 });
        fx.ticks(c.x, c.y, { n: 2, r: r + 10, len: 13, dir: -0.35, fan: 0.36, life: 0.32 });
        for (const side of [-1, 1]) {
            fx.puff(c.x + side * r * 0.82, c.y + r * 0.86, { size: Math.max(5, r * 0.15), n: 3, vx: side * 48, vy: -6, life: 0.5 });
            fx.shards(c.x + side * r * 1.02, c.y + r * 0.1, { n: 3, speed: 170, size: 4.5, dir: side > 0 ? -0.45 : -Math.PI + 0.45, arc: 1.1, life: 0.5, grav: 380 });
        }
        const size = clamp(r * 1.55, 72, 118);
        fx.sfx('don', inView(c.x + r * 1.55, size), c.y - r * 1.25, { size, rot: -0.12, life: 0.38 });
    }
    // Đang học: "file it for later", not a failure. A lighter press: wedges off both ends of the stamp, two small puffs,
    // シュッ toward the Đang học box (top left), and a softer, lower thud. No burst.
    function learnImpact(c, seal) {
        const half = c.w / 2, cardTop = fx.at(seal.closest('.fc-swipe-overlay') || seal, 0.5, 0).y;
        fx.ticks(c.x - half, c.y, { n: 2, r: 9, len: 14, dir: Math.PI + 0.35, fan: 0.42, life: 0.32 });
        fx.ticks(c.x + half, c.y, { n: 2, r: 9, len: 14, dir: -0.35, fan: 0.42, life: 0.32 });
        for (const side of [-1, 1]) fx.puff(c.x + side * half * 0.85, c.y + c.h * 0.55, { size: Math.max(4, c.h * 0.12), n: 2, vx: side * 30, vy: 2, life: 0.4 });
        const size = clamp(c.w * 0.42, 60, 92);
        // above the stamp's left end, but never above the card's top edge, where the Đang học box is turning over
        fx.sfx('shu', inView(c.x - half - size * 0.35, size), Math.max(c.y - c.h * 1.15, cardTop + size * 0.3), { size, rot: -0.08, life: 0.36 });
    }
    const KINDS = {
        known: { seal: '.fc-known-seal', rest: -10, lift: { s: 1.8, y: -40, rise: -16, r: -24 }, land: 0.9, bounce: [700, 15], squash: 0.95, turn: 10,
            impact: knownImpact, sound: { from: 190, to: 58, length: 0.15, gain: 1, click: 0.45 } },
        learn: { seal: '.fc-learn-stamp', rest: 8, lift: { s: 1.4, y: -24, rise: -8, r: 16 }, land: 0.95, bounce: [560, 18], squash: 0.975, turn: -10,
            impact: learnImpact, sound: { from: 140, to: 48, length: 0.12, gain: 0.55, click: 0.12 } },
    };

    // kind: 'known' | 'learn'. fly: where the card goes, in px relative to its resting place.
    // Returns false when the plain CSS path should run instead (reduced motion, no core, no seal).
    function stamp(kind, { card, overlay, fly }) {
        const K = KINDS[kind], seal = K && overlay.querySelector(K.seal);
        if (!live() || !seal) return false;
        theme();
        reset(card, overlay);
        overlay.classList.add('is-driven');
        card.classList.add('is-driven');
        const style = getComputedStyle(card);
        const from = { x: parseFloat(style.getPropertyValue('--fc-drag-x')) || 0, r: parseFloat(style.getPropertyValue('--fc-drag-r')) || 0 };
        const squash = new fx.Spring(1, 900, 22), bounce = new fx.Spring(K.land, ...K.bounce), L = K.lift, tilt = Math.sign(K.rest);
        let hit = false;
        const set = (el, name, value) => el.style.setProperty(name, value);
        // the lift pose from the very first frame, before the clock ticks
        set(seal, '--st-s', String(L.s)); set(seal, '--st-y', `${L.y}px`); set(seal, '--st-r', `${L.r}deg`);
        running = fx.persist((k, t, dt) => {
            let s, y, r;
            if (t < 0.09) { s = L.s; y = L.y + L.rise * out(t / 0.09); r = L.r; }
            else if (t < HIT) { const u = inn((t - 0.09) / (HIT - 0.09)); s = lerp(L.s, K.land, u); y = lerp(L.y + L.rise, 0, u); r = lerp(L.r, K.rest, u); }
            else {
                if (!hit) {
                    hit = true;
                    squash.x = K.squash;
                    tone(K.sound);
                    const c = fx.at(seal);
                    if (c.w) K.impact(c, seal);
                }
                s = bounce.step(dt); y = 0; r = K.rest + (s - 1) * 30 * tilt;
            }
            const away = 1 - inn(clamp((t - 0.3) / 0.1));
            set(seal, '--st-s', s.toFixed(3));
            set(seal, '--st-y', `${y.toFixed(1)}px`);
            set(seal, '--st-r', `${r.toFixed(2)}deg`);
            set(seal, '--ink', clamp((t - HIT) / 0.12).toFixed(3));
            const q = hit ? squash.step(dt) : 1, f = clamp((t - FLY) / (END - FLY)), u = f * f * (3 - 2 * f), keep = 1 - u;
            set(card, '--fc-tx', `${lerp(from.x, fly.x, u).toFixed(1)}px`);
            set(card, '--fc-ty', `${lerp(0, fly.y, u).toFixed(1)}px`);
            set(card, '--fc-rot', `${lerp(from.r, K.turn, u).toFixed(2)}deg`);
            const sx = 1 + (1 - q) * 0.6;   // squash keeps volume: lower means wider
            set(card, '--fc-sx', (sx * keep).toFixed(3));
            set(card, '--fc-sy', (q * keep).toFixed(3));
            // the verdict squashes with the card on the hit; once the card leaves, its sheet goes at once and the seal + label shrink away
            overlay.style.transform = q === 1 && away === 1 ? '' : `scale(${(sx * away).toFixed(3)}, ${(q * away).toFixed(3)})`;
            overlay.style.background = t >= FLY ? 'transparent' : '';
        });
        return true;
    }

    function reset(card, overlay) {
        if (running) { running.dead = true; running = null; }
        for (const name of ['--fc-tx', '--fc-ty', '--fc-rot', '--fc-sx', '--fc-sy']) card.style.removeProperty(name);
        card.classList.remove('is-driven');
        if (overlay) { overlay.classList.remove('is-driven'); overlay.style.transform = ''; overlay.style.background = ''; }
    }

    // ───── progress bars ─────
    // A puff and two speed lines at the bar's leading edge (fraction p of its width).
    function edge(el, p) {
        if (!live() || !el) return;
        const b = fx.at(el);
        if (!b.w) return;
        theme();
        const x = b.x - b.w / 2 + b.w * clamp(p);
        fx.puff(x + 3, b.y, { size: 3.5, n: 2, vx: 30, vy: 0, life: 0.36 });   // drifts along the bar, so neither the count above nor the deck name below is covered
        fx.lines(x - 4, b.y, { n: 2, dir: Math.PI, len: 20, spread: Math.max(2, b.h * 0.35), life: 0.26 });
    }

    // The round bar under "3 / 15": its fill (first child, scaleX) rides a spring that overshoots a little and settles.
    const bars = new WeakMap();
    function bar(el, p) {
        const fill = el?.firstElementChild;
        if (!fill) return;
        p = clamp(p);
        let st = bars.get(el);
        if (!st) {
            bars.set(el, st = { p, s: fx ? new fx.Spring(p, 170, 13) : null, h: null });
            fill.style.transform = `scaleX(${p})`;
            return;
        }
        const grew = p > st.p + 1e-4;
        st.p = p;
        if (!live()) {
            if (st.s) { st.s.x = st.s.to = p; st.s.v = 0; }
            fill.style.transform = `scaleX(${p})`;
            return;
        }
        st.s.to = p;
        st.h ||= fx.persist((k, t, dt) => {
            const x = st.s.step(dt);
            fill.style.transform = `scaleX(${Math.max(0, x).toFixed(4)})`;
            if (Math.abs(x - st.s.to) < 5e-4 && Math.abs(st.s.v) < 5e-3) {
                fill.style.transform = `scaleX(${st.s.to})`;
                st.h.dead = true;
                st.h = null;
            }
        });
        if (grew) edge(el, p);
    }

    // The round is finished: a burst at the end of the bar, chips, dust and ドン!, then `then` (the summary).
    function done(el, then) {
        if (!live() || !el) { then(); return; }
        const b = fx.at(el);
        if (!b.w) { then(); return; }
        theme();
        // everything goes off to the right of the bar's end, clear of "15 / 15" and the deck name
        const R = b.x + b.w / 2, X = R + 34;
        fx.burst(X, b.y, { r: 30, spikes: 13, life: 0.42 });
        fx.shards(X, b.y, { n: 8, speed: 220, size: 5.5, life: 0.75, dir: 0, arc: Math.PI * 1.2 });
        for (let i = 0; i < 4; i++) {
            const a = -0.9 + (i / 3) * 1.8 + fx.rnd(-0.2, 0.2);
            fx.puff(X + Math.cos(a) * 26, b.y + Math.sin(a) * 14, { size: fx.rnd(5, 8), n: 3, vx: Math.cos(a) * 40, vy: Math.sin(a) * 26, life: fx.rnd(0.5, 0.8) });
        }
        const size = Math.min(120, innerWidth * 0.28);
        fx.sfx('don', inView(X + size * 0.75, size), b.y - 6, { size, rot: -0.12, life: 0.62 });   // gone before the summary opens at 0.7 s
        fx.later(700, then);
    }

    // Delays that must line up with the drawn beats run on the Sakuga clock (look.mjs can step it); otherwise plain timers.
    const wait = (ms, fn) => (fx ? fx.later(ms, fn) : setTimeout(fn, ms));

    window.FcFx = { theme, prime, tone, live, stamp, reset, bar, edge, done, wait };
})();
