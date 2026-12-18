// The page turn of review.html in 3D (three.js): a sheet with 31 bones along its width (a book page, hinged on the
// spine) or its height (a notebook sheet, hinged under the rings), bending as it turns, lit, throwing its shadow on the
// page below. The live pages stay HTML: only while a page is in the air is it drawn here, from a picture of the HTML
// page taken by paint(). review.js falls back to its CSS turn when WebGL or this module is not there.
import * as THREE from '/api/assets/three.module.js';

const SEG = 30;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// ── paint(el): a picture of an HTML page, as close as review.css draws it ──
// shortcut: draws only what these pages use (backgrounds, borders, text, the red-pen SVG, images, the 例 mark and a
// ruled notebook); other CSS (gradients, transforms, other pseudo-elements) is left out, as nobody sees it mid-turn.
const scaleOf = () => Math.min(2, Math.max(1, devicePixelRatio || 1));
const visible = c => c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c);
const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter('vi', { granularity: 'grapheme' }) : null;
function paint(el) {
    const box = el.getBoundingClientRect(), s = scaleOf();
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(box.width * s));
    canvas.height = Math.max(1, Math.round(box.height * s));
    const g = canvas.getContext('2d');
    g.scale(s, s);
    g.translate(-box.left, -box.top);
    const root = getComputedStyle(el);
    g.fillStyle = visible(root.backgroundColor) ? root.backgroundColor : getComputedStyle(document.body).backgroundColor;
    g.fillRect(box.left, box.top, box.width, box.height);
    // a notebook sheet is ruled: one line every 1.75rem from under its head (review.css, .review-spread)
    if (/repeating-linear-gradient/.test(root.backgroundImage) && el.classList.contains('review-spread')) {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        g.fillStyle = root.getPropertyValue('--review-rule').trim() || '#e3e9f0';
        for (let y = box.top + 4.35 * rem + 1.75 * rem - 1; y < box.bottom - 4; y += 1.75 * rem) g.fillRect(box.left, y, box.width, 1);
    }
    const walk = (node, alpha, clip) => {
        for (const child of node.childNodes) {
            if (child.nodeType === 3) { text(child, alpha, clip); continue; }
            if (child.nodeType !== 1) continue;
            const cs = getComputedStyle(child);
            if (cs.display === 'none' || child.hidden) continue;
            const a = alpha * parseFloat(cs.opacity || '1');
            if (a <= 0.01) continue;
            const r = child.getBoundingClientRect();
            const shown = cs.visibility !== 'hidden';
            if (shown) frame(child, cs, r, a, clip);
            if (shown && child.tagName === 'svg') { svg(child, cs, r, a, clip); continue; }
            if (shown && child.tagName === 'IMG' && child.complete) { withClip(clip, () => { g.globalAlpha = a; g.drawImage(child, r.left, r.top, r.width, r.height); }); continue; }
            if (shown && child.classList.contains('is-example')) mark(child, cs, r, a, clip);
            const nextClip = cs.overflowY !== 'visible' || cs.overflowX !== 'visible' ? r : clip;
            walk(child, a, nextClip);
        }
    };
    const withClip = (clip, draw) => {
        g.save();
        if (clip) { g.beginPath(); g.rect(clip.left, clip.top, clip.width, clip.height); g.clip(); }
        draw();
        g.restore();
    };
    function frame(child, cs, r, a, clip) {
        const radius = parseFloat(cs.borderTopLeftRadius) || 0;
        const bg = cs.backgroundColor;
        const sides = ['Top', 'Right', 'Bottom', 'Left'].map(side => ({ w: parseFloat(cs[`border${side}Width`]) || 0, style: cs[`border${side}Style`], color: cs[`border${side}Color`] }));
        if (!visible(bg) && sides.every(b => !b.w || b.style === 'none' || !visible(b.color))) return;
        withClip(clip, () => {
            g.globalAlpha = a;
            if (visible(bg)) { g.fillStyle = bg; g.beginPath(); g.roundRect(r.left, r.top, r.width, r.height, Math.min(radius, r.width / 2, r.height / 2)); g.fill(); }
            const [top, right, bottom, left] = sides;
            const same = sides.every(b => b.w === top.w && b.style === top.style && b.color === top.color);
            if (same && top.w && top.style !== 'none') {
                g.strokeStyle = top.color; g.lineWidth = top.w;
                g.setLineDash(top.style === 'dashed' ? [top.w * 3, top.w * 2] : []);
                g.beginPath(); g.roundRect(r.left + top.w / 2, r.top + top.w / 2, r.width - top.w, r.height - top.w, Math.max(0, Math.min(radius, r.width / 2, r.height / 2) - top.w / 2)); g.stroke();
                g.setLineDash([]);
                return;
            }
            const line = (b, x1, y1, x2, y2) => { if (!b.w || b.style === 'none' || !visible(b.color)) return; g.strokeStyle = b.color; g.lineWidth = b.w; g.setLineDash(b.style === 'dashed' ? [b.w * 3, b.w * 2] : []); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]); };
            line(top, r.left, r.top + top.w / 2, r.right, r.top + top.w / 2);
            line(bottom, r.left, r.bottom - bottom.w / 2, r.right, r.bottom - bottom.w / 2);
            line(left, r.left + left.w / 2, r.top, r.left + left.w / 2, r.bottom);
            line(right, r.right - right.w / 2, r.top, r.right - right.w / 2, r.bottom);
        });
    }
    // the 例 box a field in Japanese carries (a ::before in review.css)
    function mark(child, cs, r, a, clip) {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), size = 1.3 * rem, top = r.top + 0.3 * parseFloat(cs.fontSize);
        withClip(clip, () => {
            g.globalAlpha = a; g.strokeStyle = cs.color; g.lineWidth = 1;
            g.strokeRect(r.left + 0.5, top + 0.5, size - 1, size - 1);
            g.fillStyle = cs.color; g.font = `600 ${0.8 * rem}px ${getComputedStyle(document.documentElement).getPropertyValue('--ds-font-kanji') || 'serif'}`;
            g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('例', r.left + size / 2, top + size / 2 + 1);
            g.textAlign = 'start'; g.textBaseline = 'alphabetic';
        });
    }
    function svg(node, cs, r, a, clip) {
        const vb = node.viewBox?.baseVal;
        const sx = vb && vb.width ? r.width / vb.width : 1, sy = vb && vb.height ? r.height / vb.height : 1;
        withClip(clip, () => {
            g.globalAlpha = a;
            g.translate(r.left, r.top); g.scale(sx, sy);
            for (const shape of node.querySelectorAll('path')) {
                const ps = getComputedStyle(shape);
                if (ps.display === 'none' || ps.stroke === 'none') continue;
                g.strokeStyle = ps.stroke; g.lineWidth = parseFloat(ps.strokeWidth) || 1; g.lineCap = ps.strokeLinecap; g.lineJoin = ps.strokeLinejoin;
                g.stroke(new Path2D(shape.getAttribute('d')));
            }
        });
    }
    function text(node, alpha, clip) {
        const value = node.data;
        if (!value.trim()) return;
        const parent = node.parentElement, cs = getComputedStyle(parent);
        if (cs.visibility === 'hidden') return;
        const range = document.createRange();
        const pieces = segmenter ? [...segmenter.segment(value)].map(p => [p.index, p.segment]) : [...value].map((c, i) => [i, c]);
        // the node's characters, grouped into the lines they were laid out on
        const runs = [];
        let run = null;
        for (const [index, chunk] of pieces) {
            range.setStart(node, index); range.setEnd(node, index + chunk.length);
            const rect = range.getClientRects()[0];
            if (!rect || !rect.width) { if (run && /\s/.test(chunk)) run.text += ' '; continue; }
            if (!run || Math.abs(rect.top - run.top) > rect.height / 2) { run = { top: rect.top, bottom: rect.bottom, left: rect.left, text: '' }; runs.push(run); }
            run.text += /\s/.test(chunk) ? ' ' : chunk;
            run.bottom = Math.max(run.bottom, rect.bottom);
        }
        withClip(clip, () => {
            g.globalAlpha = alpha;
            g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            g.fillStyle = cs.color;
            if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
            for (const line of runs) {
                const shown = line.text.replace(/\s+$/, '');
                const m = g.measureText(shown || 'x');
                g.fillText(shown, line.left, line.bottom - (m.fontBoundingBoxDescent ?? 0));
            }
        });
    }
    walk(el, 1, null);
    return canvas;
}

// ── the renderer: made once, its canvas laid over the book only while a page turns ──
let renderer = null;
function getRenderer() {
    if (renderer) return renderer;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    renderer.setClearColor(0x000000, 0);
    Object.assign(renderer.domElement.style, { position: 'absolute', zIndex: '5', pointerEvents: 'none' });
    renderer.domElement.className = 'review-turn3d';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    return renderer;
}
const textureOf = canvas => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = getRenderer().capabilities.getMaxAnisotropy();
    return t;
};

// a sheet w×h (CSS px), hinged on its left edge (book) or its top edge (pad); bones along that edge's normal
function sheet(w, h, front, back, paper, pad, clip) {
    const geo = pad ? new THREE.BoxGeometry(w, h, 1, 1, SEG) : new THREE.BoxGeometry(w, h, 1, SEG, 1);
    if (pad) geo.translate(0, -h / 2, 0); else geo.translate(w / 2, 0, 0);
    const along = pad ? h : w, step = along / SEG, pos = geo.attributes.position, idx = [], wts = [];
    for (let v = 0; v < pos.count; v++) {
        const a = pad ? -pos.getY(v) : pos.getX(v);
        const k = Math.min(SEG - 1, Math.max(0, Math.floor(a / step))), f = Math.min(1, Math.max(0, (a - k * step) / step));
        idx.push(k, k + 1, 0, 0); wts.push(1 - f, f, 0, 0);   // linear between two bones: the sheet bends without kinks
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wts, 4));
    const bones = [];
    for (let i = 0; i <= SEG; i++) { const b = new THREE.Bone(); if (i) { if (pad) b.position.y = -step; else b.position.x = step; bones[i - 1].add(b); } bones.push(b); }
    const common = { clippingPlanes: clip, clipShadows: true };
    const edge = new THREE.MeshLambertMaterial({ color: paper, ...common });
    const faceF = new THREE.MeshLambertMaterial({ map: textureOf(front), ...common });
    const faceB = back ? new THREE.MeshLambertMaterial({ map: textureOf(back), ...common }) : new THREE.MeshLambertMaterial({ color: paper, ...common });
    const mesh = new THREE.SkinnedMesh(geo, [edge, edge, edge, edge, faceF, faceB]);
    mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    return { mesh, bones };
}

/**
 * turn({ pad, area, sheet: { rect, front, back }, held: { rect, canvas } | null, direction, duration, paper })
 * area: the client rect to cover (the book's spread, or the notebook sheet); sheet.rect: the page that turns
 * (book: the right page, hinged on its left edge; pad: the sheet, hinged on its top edge). direction 1 turns it over
 * (book: to the left; pad: up behind the rings), −1 brings it back. held: a picture lying flat under it (the page
 * the turn has not covered yet). Returns an Animation-like handle: finished, finish(), cancel(), playState.
 */
function turn({ pad, parent, area, sheet: page, held, direction = 1, duration = 650, paper = '#ffffff' }) {
    const r3 = getRenderer();
    const margin = pad ? { x: 40, top: 0, bottom: 60 } : { x: 90, top: 70, bottom: 70 };
    const base = parent.getBoundingClientRect();
    const O = { left: area.left - margin.x, top: area.top - margin.top, width: area.width + 2 * margin.x, height: area.height + margin.top + margin.bottom };
    const cx = O.left + O.width / 2, cy = O.top + O.height / 2;
    const X = x => x - cx, Y = y => cy - y;
    const canvas = r3.domElement;
    Object.assign(canvas.style, { left: `${O.left - base.left}px`, top: `${O.top - base.top}px`, width: `${O.width}px`, height: `${O.height}px`, display: 'block' });
    r3.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    r3.setSize(O.width, O.height, false);
    parent.append(canvas);

    const scene = new THREE.Scene();
    // lit so that a page lying flat shows its colours exactly as the HTML does: ambient plus the light falling
    // straight on it add up to π (three.js lights are physical: a white Lambert surface needs π to show white)
    const light = new THREE.Vector3(-0.35, 0.45, 1).normalize();
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.4 * Math.PI / light.z);
    dirLight.position.copy(light).multiplyScalar(1500);
    dirLight.target.position.set(0, 0, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.6 * Math.PI), dirLight, dirLight.target);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    Object.assign(dirLight.shadow.camera, { left: -O.width, right: O.width, top: O.height, bottom: -O.height, near: 1, far: 4000 });
    dirLight.shadow.bias = -0.0005; dirLight.shadow.normalBias = 0.6; dirLight.shadow.radius = 6;
    // the HTML page under the turning one takes its shadow on a clear sheet
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(area.width, area.height), new THREE.ShadowMaterial({ opacity: 0.22 }));
    catcher.position.set(X(area.left + area.width / 2), Y(area.top + area.height / 2), -1.5);
    catcher.receiveShadow = true;
    scene.add(catcher);
    const textures = [];
    if (held) {
        const t = textureOf(held.canvas); textures.push(t);
        const flat = new THREE.Mesh(new THREE.PlaneGeometry(held.rect.width, held.rect.height), new THREE.MeshLambertMaterial({ map: t }));
        flat.position.set(X(held.rect.left + held.rect.width / 2), Y(held.rect.top + held.rect.height / 2), -1);
        flat.receiveShadow = true;
        scene.add(flat);
    }
    // a notebook sheet gone over the rings is behind the pad: nothing of it draws above its hinge
    const hingeY = Y(page.rect.top);
    const clip = pad ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), hingeY)] : [];
    const s = sheet(page.rect.width, page.rect.height, page.front, page.back, paper, pad, clip);
    s.mesh.position.set(pad ? X(page.rect.left + page.rect.width / 2) : X(page.rect.left), pad ? hingeY : Y(page.rect.top + page.rect.height / 2), 1);
    scene.add(s.mesh);

    const fov = 24, camera = new THREE.PerspectiveCamera(fov, O.width / O.height, 10, 10000);
    camera.position.set(0, 0, (O.height / 2) / Math.tan(fov * Math.PI / 360));   // one world unit = one CSS pixel on the page
    camera.lookAt(0, 0, 0);

    const TO = pad ? Math.PI * 0.95 : Math.PI, along = pad ? page.rect.height : page.rect.width;
    // one frame of the turn: t from 0 (flat where it started) to 1 (lying where it goes); back runs the same way reversed
    function pose(raw) {
        const t = direction > 0 ? raw : 1 - raw;
        const arc = t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0;
        const root = TO * ease(t);
        if (pad) s.bones[0].rotation.x = -root; else s.bones[0].rotation.y = -root;
        s.mesh.position.z = 1 + arc * along * 0.03;
        // the sine bend along the sheet; the free edge trails the way it goes, kept from crossing either resting plane
        let total = -root;
        for (let i = 1; i <= SEG; i++) {
            let a = (direction > 0 ? 1 : -1) * arc * Math.sin((i / SEG) * Math.PI) * (pad ? 0.075 : 0.055);
            a = Math.min(a, -total); a = Math.max(a, -TO - total);
            total += a;
            if (pad) { s.bones[i].rotation.x = a; s.bones[i].rotation.y = arc * (i / SEG) * 0.01; }
            else { s.bones[i].rotation.y = a; s.bones[i].rotation.x = arc * (i / SEG) * 0.015; }
        }
    }

    let state = 'running', start = performance.now(), frame = 0, done;
    const finished = new Promise(resolve => { done = resolve; });
    function cleanup() {
        cancelAnimationFrame(frame);
        canvas.style.display = 'none';
        canvas.remove();
        scene.traverse(o => {
            if (o.geometry) o.geometry.dispose();
            for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); }
        });
        s.mesh.skeleton.dispose();
        textures.forEach(t => t.dispose());
        r3.renderLists.dispose();
    }
    function draw(raw) { pose(raw); r3.render(scene, camera); }
    function tick(now) {
        if (state !== 'running') return;
        const raw = Math.min(1, (now - start) / duration);
        draw(raw);
        if (raw >= 1) { state = 'finished'; cleanup(); done(); return; }
        frame = requestAnimationFrame(tick);
    }
    draw(0);
    frame = requestAnimationFrame(tick);
    return {
        finished,
        get playState() { return state; },
        get currentTime() { return Math.min(duration, performance.now() - start); },
        set currentTime(ms) { start = performance.now() - ms; if (state === 'running') draw(Math.min(1, ms / duration)); },
        pause() { const t = this.currentTime; cancelAnimationFrame(frame); state = 'paused'; this._t = t; },
        play() { if (state !== 'paused') return; state = 'running'; start = performance.now() - (this._t || 0); frame = requestAnimationFrame(tick); },
        seek(ms) { this._t = ms; draw(Math.min(1, ms / duration)); },
        finish() { if (state === 'finished' || state === 'idle') return; state = 'finished'; cleanup(); done(); },
        cancel() { if (state === 'finished' || state === 'idle') return; state = 'idle'; cleanup(); done(); },
        effect: { getTiming: () => ({ duration }) },
    };
}

let ok = false;
try { ok = Boolean(document.createElement('canvas').getContext('webgl2')); } catch { ok = false; }
window.ReviewTurn3D = { ok, paint, turn };
