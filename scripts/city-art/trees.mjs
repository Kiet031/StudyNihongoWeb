// Cây cho hai cảnh vườn: anh đào, anh đào rủ, phong. Cây mọc như cây thật: đặt vài cành chính, cành nhỏ tự vươn tới chỗ còn trống trong tán,
// rồi hoa và lá bám dọc theo cành nhỏ, nên tán có khoảng hở nhìn thấy cành và trời. Gốc tọa độ là chân cây, y âm là đi lên, z > 0 là phía người xem.
import { at, dice, line, mid, night, path } from './kit.mjs';

const RAD = Math.PI / 180, f1 = n => +n.toFixed(1), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ───── Bút vẽ tọa độ tương đối cho tệp nhẹ ───── */
const num = v => String(f1(v)).replace(/^(-?)0\./, '$1.').replace(/^-0$/, '0'), join = list => list.map(num).reduce((s, n, i) => s + (i && n[0] !== '-' ? ' ' : '') + n, '');
function pen() {
    let X = 0, Y = 0, d = '';
    const to = (op, p) => { const q = p.map((v, i) => f1(v - (i % 2 ? Y : X))); X += q.at(-2); Y += q.at(-1); d += op + join(q); };
    return { M(x, y) { X = f1(x); Y = f1(y); d += `M${join([X, Y])}`; }, L: (...p) => to('l', p), Q: (...p) => to('q', p), C: (...p) => to('c', p), Z() { d += 'z'; }, get d() { return d; } };
}

/* ───── Khung cành ───── */
// limbs: các cành chính, mỗi cành [[số cành mẹ, vị trí 0-1 trên cành mẹ], điểm, điểm…], cành đầu tiên là thân. pads: các mảng tán [tâm x, y, z, bán kính x, y, z, số điểm cần cành vươn tới].
const grown = new Map();
function grow({ seed, limbs, pads, w, h, base, step = 6, reach = 60, kill = 13, tip = 0.45, sag = 0.05 }) {
    const key = JSON.stringify([seed, limbs, pads, w, h, base, step, reach, kill, tip, sag]); if (grown.has(key)) return grown.get(key);
    const roll = dice(seed * 9973 + 17), nodes = [], lines = [], fit = ([x, y, z]) => [x * w, y * h, z * Math.min(w, h)], unit = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };
    const add = (x, y, z, up) => { nodes.push({ x, y, z, up, kids: [] }); if (up >= 0) nodes[up].kids.push(nodes.length - 1); return nodes.length - 1; };
    for (const [from, ...marks] of limbs) {
        const pts = marks.map(fit), host = from && lines[from[0]], line = [from ? host[Math.round(from[1] * (host.length - 1))] : add(...pts.shift(), -1)], n0 = nodes[line[0]], all = [[n0.x, n0.y, n0.z], ...pts];
        for (let i = 0; i < all.length - 1; i++) {
            const [a, b, c, d] = [all[Math.max(0, i - 1)], all[i], all[i + 1], all[Math.min(all.length - 1, i + 2)]], m = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / step));
            for (let j = 1; j <= m; j++) { const t = j / m, on = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3); line.push(add(on(0) + (roll() - 0.5) * 0.9, on(1), on(2), line.at(-1))); }
        }
        lines.push(line);
    }
    let goals = pads.flatMap(([cx, cy, cz, rx, ry, rz, n]) => Array.from({ length: Math.round(n * w * h) }, () => { let p; do p = [0, 0, 0].map(() => roll() * 2 - 1); while (Math.hypot(...p) > 1); return fit([cx + p[0] * rx, cy + p[1] * ry, cz + p[2] * rz]); }));
    const gap = (n, g) => (n.x - g[0]) ** 2 + (n.y - g[1]) ** 2 + (n.z - g[2]) ** 2;
    for (let turn = 0; turn < 90 && goals.length; turn++) {
        const pull = new Map(), fresh = [];
        for (const g of goals) { let near = -1, far = reach * reach; nodes.forEach((n, i) => { if (n.kids.length < 4 && gap(n, g) < far) { far = gap(n, g); near = i; } }); if (near >= 0) { const n = nodes[near], v = unit([g[0] - n.x, g[1] - n.y, g[2] - n.z]); pull.set(near, (pull.get(near) ?? [0, 0, 0]).map((c, i) => c + v[i])); } }
        for (const [i, v] of pull) {
            const n = nodes[i], q = nodes[n.up] ?? { x: n.x, y: n.y + 1, z: n.z }, a = unit(v), b = unit([n.x - q.x, n.y - q.y, n.z - q.z]), d = unit(a.map((c, k) => c + b[k] * 0.5 + (roll() - 0.5) * 0.35 + (k === 1 ? sag : 0)));
            const p = [n.x + d[0] * step, n.y + d[1] * step, n.z + d[2] * step];
            if (n.kids.every(k => gap(nodes[k], p) > step * step / 4)) fresh.push(add(...p, i));
        }
        if (!fresh.length) break;
        goals = goals.filter(g => fresh.every(i => gap(nodes[i], g) > kill * kill));
    }
    // Cành to bằng tổng các cành con cộng lại, rồi co giãn cho gốc to đúng base
    for (const n of [...nodes].reverse()) n.r = n.kids.length ? n.kids.reduce((s, k) => s + nodes[k].r ** 2.2, 0) ** (1 / 2.2) : 1;
    const bend = Math.log(base / tip) / Math.log(nodes[0].r); for (const n of nodes) n.r = tip * n.r ** bend;
    const chains = [], walk = [[0]];   // mỗi nhánh đi theo cành con to nhất tới ngọn
    while (walk.length) { const chain = walk.pop(); for (let kids; (kids = nodes[chain.at(-1)].kids).length;) { const [main, ...rest] = [...kids].sort((a, b) => nodes[b].r - nodes[a].r); rest.forEach(k => walk.push([chain.at(-1), k])); chain.push(main); } chains.push(chain); }
    const tree = { nodes, chains }; grown.set(key, tree); return tree;
}

/* ───── Thân và cành ───── */
const thinOut = (pts, eps) => { if (pts.length < 3) return pts; const a = pts[0], b = pts.at(-1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let far = eps, at = 0;
    pts.forEach((p, i) => { const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / l + Math.abs(p[2] - a[2] - (b[2] - a[2]) * i / (pts.length - 1)) * 0.8; if (i && d > far) { far = d; at = i; } });
    return at ? [...thinOut(pts.slice(0, at + 1), eps).slice(0, -1), ...thinOut(pts.slice(at), eps)] : [a, b]; };
const curve = (p, pts, go = 'M') => { p[go](pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) { const [x, y] = pts[i], [u, v] = pts[i + 1], end = i === pts.length - 2; p.Q(x, y, end ? u : (x + u) / 2, end ? v : (y + v) / 2); } if (pts.length === 2) p.L(pts[1][0], pts[1][1]); };
function wood({ nodes, chains }, seed, { flare = 1.2, thick = 1.5, ink = 3 } = {}) {
    const roll = dice(seed * 41 + 3), big = pen(), sun = pen(), fine = {}, root = nodes[0].r;
    for (const chain of chains) {
        const pts = chain.map(i => [nodes[i].x, nodes[i].y, nodes[i].r]); if (chain[0]) pts[0][2] = pts[1][2]; else for (const p of pts) p[2] *= 1 + flare * clamp(1 + p[1] / (root * 2.4), 0, 1) ** 2;   // nhánh rẽ ra nhỏ hơn cành mẹ; gốc xòe thành rễ
        const cut = pts.findIndex(p => p[2] < thick), body = thinOut(cut < 0 ? pts : pts.slice(0, cut + 1), 0.35), rest = cut < 0 ? [] : pts.slice(Math.max(0, cut - 1));
        if (body.length > 1) {
            const edge = k => body.map(([x, y, r], i) => { const a = body[Math.max(0, i - 1)], b = body[Math.min(body.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x + k * (b[1] - a[1]) / l * r, y - k * (b[0] - a[0]) / l * r]; });
            curve(big, edge(1)); curve(big, edge(-1).reverse(), 'L'); big.Z();
            if (body[0][2] > 3.4) { const side = body.at(-1)[1] < body[0][1] - Math.abs(body.at(-1)[0] - body[0][0]) * 0.4 ? -1 : (body.at(-1)[0] > body[0][0] ? 1 : -1) * (night ? -1 : 1); const a = edge(side * 0.72), b = edge(side * 0.28).reverse(); a[0] = b.at(-1); a[a.length - 1] = b[0]; curve(sun, a); curve(sun, b, 'L'); sun.Z(); }
        }
        if (rest.length > 1) (fine[Math.max(0.8, f1(rest[0][2] * 1.5))] ??= []).push(rest);
    }
    const marks = pen(), trunk = chains[0].map(i => nodes[i]).filter(n => n.r > root * 0.55 && n.y < -8); for (const n of trunk) if (roll() < 0.8) { const x = n.x + (roll() - 0.6) * n.r, l = n.r * (0.4 + roll() * 0.4); marks.M(x - l / 2, n.y); marks.Q(x, n.y + 1.6, x + l / 2, n.y - 0.2); }
    return `<path d="${big.d}" fill="var(--k)" stroke-width="${ink}"/><path d="${big.d}" fill="var(--bark)" stroke="none"/><path d="${sun.d}" fill="var(--barkl)" stroke="none"/><path d="${marks.d}" ${mid}/><g stroke="var(--twig)">${Object.entries(fine).map(([k, list]) => { const p = pen(); for (const l of list) curve(p, thinOut(l, 0.6)); return `<path d="${p.d}" stroke-width="${k}"/>`; }).join('')}</g>`;
}

/* ───── Hoa, lá ───── */
// Bông năm cánh nghiêng theo hướng dir; tilt < 1 là nhìn chếch nên dẹt lại
function flower(p, [x, y, R, turn, tilt, dir]) {
    const c = Math.cos(dir), s = Math.sin(dir), at = (r, a) => { const u = r * R * Math.cos(a), v = r * R * Math.sin(a), m = (u * c + v * s) * tilt, n = v * c - u * s; return [x + m * c - n * s, y + m * s + n * c]; };
    p.M(...at(0.4, turn - 0.63)); for (let i = 0; i < 5; i++) { const a = turn + i * 72 * RAD; p.C(...at(1.3, a - 0.38), ...at(1.3, a + 0.38), ...at(0.4, a + 0.63)); }
}
// Lá phong bảy thùy nhọn, thùy giữa chỉ theo hướng turn
const LOBES = [[-135, 0.46], [-93, 0.78], [-46, 0.96], [0, 1.1], [46, 0.96], [93, 0.78], [135, 0.46]];
function maple7(p, [x, y, R, turn, tilt]) {
    const c = Math.cos(turn), s = Math.sin(turn), at = (r, a) => { const u = r * R * Math.sin(a * RAD) * tilt, v = -r * R * Math.cos(a * RAD); return [x + u * c - v * s, y + u * s + v * c]; };
    p.M(...at(0.16, 180)); LOBES.forEach(([a, l], i) => { p.L(...at(l, a)); if (i < 6) p.L(...at(0.36, (a + LOBES[i + 1][0]) / 2)); }); p.Z();
}
const paths = (shape, list) => { const p = pen(); for (const f of list) shape(p, f); return p.d; };
const discs = (list, less) => list.map(([x, y, r]) => { const q = f1(r * less); return `M${join([x - q, y])}a${join([q, q])} 0 1 1 0 .1z`; }).join('');
// Rải hoa lá dọc một cành dài L: giữa dày, đầu cành thưa và nhỏ dần
function strew(seed, { L, W, n, R, pack, taper, bend = 9, from = 0.02, to = 1.04 }) {
    const roll = dice(seed * 733 + 11), wide = () => (roll() + roll() + roll() - 1.5) / 0.75, sway = (roll() - 0.5) * bend, list = [];
    for (let k = 0; list.length < n && k < 500; k++) { const t = from + roll() * (to - from), x = L * t, y = 4 * sway * t * (1 - t) + wide() * W * (0.26 + Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.12)) * 0.56), r = R * (1.08 - taper * t) * (0.85 + roll() * 0.3); if (list.every(f => Math.hypot(f[0] - x, f[1] - y) > (f[2] + r) * pack)) list.push([x, y, r, roll(), roll(), roll(), t]); }
    return { list, sway };
}
// Màu của mỗi nhành đặt khi dùng: --A cánh sáng, --B cánh khuất, --C kẽ tối, --D nhụy
const KINDS = {
    sakura: { count: 8, spec: { L: 46, W: 8, n: 15, R: 4.9, pack: 0.6, taper: 0.36 }, less: 0.86, shape: flower, turn: f => [f[0], f[1], f[2], f[3] * 1.25, 0.64 + f[4] * 0.36, f[5] * 6.28] },
    momiji: { count: 8, spec: { L: 46, W: 7.5, n: 17, R: 7.1, pack: 0.46, taper: 0.3, bend: 6 }, shape: maple7, turn: f => [f[0], f[1], f[2], Math.PI / 2 + (f[3] - 0.5) * 2.4 + (f[1] > 0 ? 0.5 : -0.5), 0.7 + f[4] * 0.3] },
    mini: { count: 5, spec: { L: 18, W: 5.5, n: 7, R: 3.2, pack: 0.6, taper: 0.25, bend: 4 }, less: 0.86, shape: flower, turn: f => [f[0], f[1], f[2], f[3] * 1.25, 0.75 + f[4] * 0.25, f[5] * 6.28] },
    minileaf: { count: 5, spec: { L: 18, W: 4.6, n: 9, R: 4.1, pack: 0.46, taper: 0.2, bend: 3 }, shape: maple7, turn: f => [f[0], f[1], f[2], Math.PI / 2 + (f[3] - 0.5) * 2.4, 0.75 + f[4] * 0.25] }
};
const STRANDS = [40, 60, 84, 112, 144, 178];   // độ dài các dải hoa rủ
const ID = { sakura: 'a', momiji: 'm', mini: 'i', minileaf: 'j' };
const sprigs = {};
const sprig = (kind, i) => sprigs[kind + i] ??= (() => { const K = KINDS[kind], { list, sway } = strew(i + 1, K.spec); return { list: list.map(K.turn), twig: kind.startsWith('mini') ? '' : `M-6 0Q${f1(K.spec.L * 0.45)} ${f1(2 * sway)} ${f1(K.spec.L * 0.98)} 0` }; })();
const strand = i => sprigs['r' + i] ??= (() => { const L = STRANDS[i], { list } = strew(i + 1, { L, W: 3.4, n: Math.round(L / 5.6), R: 4.9, pack: 0.55, taper: 0.45, bend: 10, from: 0, to: 1 }), sway = (dice(i * 91 + 96)() - 0.5) * 12; return { list: list.map(([x, y, r, a, b, c, t]) => [y + sway * t * t, x, r, a * 1.25, 0.6 + b * 0.4, c * 6.28]), twig: `M0 -4Q0 ${f1(L / 2)} ${f1(sway)} ${L}` }; })();
// Hoa: đốm tối lót dưới cho từng bông tách nhau. Lá: vài lá tối nằm dưới, không lót đốm
const symbol = (id, { list, twig }, shape, less, dots, wood = 'twig') => { const part = (from, to) => paths(shape, list.filter((_, i) => i % 7 >= from && i % 7 < to));
    return `<g id="${id}" stroke="none">${twig ? `<path d="${twig}" stroke="var(--T,var(--${wood}))" stroke-width="1.2"/>` : ''}<path d="${less ? discs(list, less) : part(0, 2)}" fill="var(--C)"/><path d="${less ? part(0, 2) : part(2, 4)}" fill="var(--B)"/><path d="${less ? part(2, 7) : part(4, 7)}" fill="var(--A)"/>${dots ? `<path d="${list.filter(f => f[2] > dots).map(([x, y]) => `M${join([x, y])}h0`).join('')}" stroke="var(--D)" stroke-width="1.5"/>` : ''}</g>`; };
// Khai báo các nhành dùng trong cảnh, đặt một lần ở đầu cảnh: flora('sakura', 'strand', 'mini')
export const flora = (...kinds) => `<defs>${kinds.map(kind => kind === 'strand' ? STRANDS.map((_, i) => symbol('r' + i, strand(i), flower, 0.86, 2.8, 'vine')).join('') : Array.from({ length: KINDS[kind].count }, (_, i) => symbol(ID[kind] + i, sprig(kind, i), KINDS[kind].shape, KINDS[kind].less, kind === 'sakura' ? 3 : 0)).join('')).join('')}</defs>`;

/* ───── Khoác hoa lá lên cành ───── */
const tint = ([a, b, c, d], body) => `<g style="--A:var(--${a});--B:var(--${b});--C:var(--${c})${d ? `;--D:var(--${d})` : ''}">${body}</g>`;
// Bỏ những nhành bị nhành phía trước che gần kín: tệp nhẹ, vẽ nhanh, nhìn không khác
function prune(layers) {
    const taken = new Set();
    return [...layers].reverse().map(layer => layer.reverse().filter(s => { const cells = new Set(), c = Math.cos(s.turn * RAD), n = Math.sin(s.turn * RAD); for (const [x, y, r] of s.of.list) { const u = x * s.kx, v = y * s.ky, cx = s.x + u * c - v * n, cy = s.y + u * n + v * c, q = r * Math.abs(s.kx) * 0.8; for (let i = Math.ceil((cx - q) / 1.6); i * 1.6 <= cx + q; i++) for (let j = Math.ceil((cy - q) / 1.6); j * 1.6 <= cy + q; j++) if (Math.hypot(i * 1.6 - cx, j * 1.6 - cy) <= q) cells.add(i * 4096 + j); }
        let seen = 0; for (const k of cells) if (!taken.has(k)) seen++; if (seen < cells.size * 0.27) return false; for (const k of cells) taken.add(k); return true; }).reverse()).reverse();
}
const place = (layer, tones) => tones.map((tone, i) => { const list = layer.filter(s => s.tone === i); return list.length ? tint(tone, list.map(s => `<use href="#${s.id}" transform="translate(${f1(s.x)} ${f1(s.y)}) rotate(${Math.round(s.turn)}) scale(${f1(s.kx)} ${f1(s.ky)})"/>`).join('')) : ''; }).join('');
// Đậm nhạt: ban ngày nắng rọi từ trên, ban đêm đèn hắt từ dưới lên; phía sau tối hơn phía trước
function dress({ nodes, chains }, { kind, seed, tones, every = 3, size = 1, thin = 1.9, fork = 34, flat = 0, depth = [0, 0.8, 1.6], gain = 1.6, mix = 0.8, back = -8, front = 9 }) {
    const roll = dice(seed * 77 + 5), ys = nodes.filter(n => n.r < thin).map(n => n.y), top = Math.min(...ys), low = Math.max(...ys), layers = [[], [], []];
    for (const chain of chains) for (let k = chain.length - 1, c = 0; k > 0; k -= every, c++) {
        const a = nodes[chain[k]], b = nodes[chain[Math.max(0, k - 2)]]; if (a.r > thin) break;
        let dir = Math.atan2(a.y - b.y, a.x - b.x) / RAD; if (flat) dir = Math.abs(dir) < 90 ? dir * (1 - flat) : 180 - ((540 + 180 - dir) % 360 - 180) * (1 - flat);
        dir += c ? (c % 2 ? fork : -fork) * (0.7 + roll() * 0.6) : (roll() - 0.5) * 16;
        const side = a.z < back ? 0 : a.z > front ? 2 : 1, h = (a.y - top) / (low - top || 1), tone = clamp(Math.floor(depth[side] + (night ? h * 1.25 : 1 - h) * gain + (roll() - 0.5) * mix), 0, tones.length - 1), i = Math.floor(roll() * KINDS[kind].count), kx = f1((0.62 + roll() * 0.3) * size);
        layers[side].push({ id: ID[kind] + i, of: sprig(kind, i), x: a.x, y: a.y, z: a.z, turn: dir, kx, ky: (flat ? Math.cos(dir * RAD) < 0 : roll() < 0.5) ? -kx : kx, tone });
    }
    return layers.map(l => l.sort((p, q) => p.z - q.z));
}
const tones = (name, n) => Array.from({ length: n }, (_, i) => ['a', 'b', 'c', 'd'].map(k => `${name}${k}${i + 1}`));

/* ───── 桜 Anh đào ───── */
const CHERRY = {
    limbs: [[null, [0, 3, 0], [0, -5, 0], [-4, -24, 0], [2, -44, 0], [-2, -62, 0]], [[0, 0.6], [-24, -58, 14], [-60, -84, 26], [-104, -96, 20], [-134, -92, 14]], [[0, 0.74], [30, -66, -14], [70, -92, -22], [112, -100, -10], [140, -94, -6]], [[0, 0.95], [-20, -100, -10], [-52, -140, -14], [-78, -158, -10]], [[0, 0.98], [20, -100, 10], [48, -146, 12], [70, -170, 8]], [[0, 0.98], [0, -106, 20], [-8, -156, 22], [2, -190, 14]]],
    pads: [[-116, -104, 16, 44, 24, 30, 50], [-76, -140, -10, 50, 30, 40, 70], [-32, -180, 0, 54, 26, 40, 70], [34, -186, 6, 54, 26, 40, 70], [80, -150, 10, 50, 30, 40, 70], [122, -108, -8, 42, 24, 30, 50], [0, -136, 24, 56, 24, 20, 40]]
};
// Khung mẫu rộng 330, cao 220; w, h phóng khung cành còn bông hoa giữ nguyên cỡ
export function cherry({ w = 330, h = 220, seed = 1, ink, base = 9 * Math.min(w / 330, h / 220), ...more } = {}) {
    const tree = grow({ ...CHERRY, seed, w: w / 330, h: h / 220, base }), T = tones('f', 4), [a, b, c] = prune(dress(tree, { kind: 'sakura', seed, tones: T, ...more }));
    return place(a, T) + wood(tree, seed, { ink }) + place(b, T) + place(c, T);
}
// Anh đào rủ: cành chính vòng ra như đài phun nước, từ đó từng dải hoa mảnh buông xuống
const WEEPING = {
    limbs: [[null, [0, 3, 0], [0, -6, 0], [-6, -42, 0], [4, -84, 0], [-2, -128, 0]], [[0, 0.72], [-34, -138, 20], [-88, -196, 34], [-156, -220, 30], [-206, -196, 22]], [[0, 0.95], [-26, -186, -14], [-70, -246, -24], [-130, -266, -24], [-176, -246, -20]], [[0, 0.98], [-8, -190, 6], [-26, -254, 10], [-60, -288, 12], [-96, -286, 14]],
        [[0, 0.98], [10, -188, -6], [26, -256, -10], [58, -290, -10], [98, -288, -12]], [[0, 0.9], [34, -180, 14], [82, -240, 24], [142, -262, 26], [186, -240, 20]], [[0, 0.7], [44, -132, -20], [104, -190, -30], [170, -210, -26], [216, -186, -18]], [[0, 0.99], [2, -180, 30], [0, -236, 40], [6, -274, 34]]],
    pads: [[-120, -234, 26, 70, 18, 20, 40], [-90, -274, -10, 70, 18, 24, 40], [0, -296, 0, 80, 16, 30, 50], [96, -278, 0, 70, 18, 24, 40], [140, -238, 10, 70, 18, 24, 40]]
};
export function weeping({ w = 470, h = 320, seed = 1, ink, every = 2, clear = 74, rag = 46, base = 13 * Math.min(w / 470, h / 320), ...more } = {}) {   // clear: dải hoa dừng cách mặt đất chừng này
    const kx = w / 470, ky = h / 320, tree = grow({ ...WEEPING, seed, w: kx, h: ky, base, step: 7, kill: 15, tip: 0.5 }), T = tones('f', 4), roll = dice(seed * 71 + 9), hang = [[], [], []], half = 230 * kx;
    for (const chain of tree.chains) for (let k = 3; k < chain.length; k += every) {
        const a = tree.nodes[chain[k]]; if (a.r > base * 0.42 || a.y > -150 * ky) continue;
        const side = a.z < -10 * kx ? 0 : a.z > 14 * kx ? 2 : 1, want = (-clear * ky + 40 * ky * Math.abs(a.x) / half - a.y) * (0.72 + roll() * 0.28) - (side ? roll() * rag * ky * (side === 2 ? 1.3 : 0.7) : 0); if (want < 30) continue;
        const j = STRANDS.reduce((b, L, i) => Math.abs(L - want) < Math.abs(STRANDS[b] - want) ? i : b, 0), h1 = (a.y + 300 * ky) / (130 * ky), p = roll(), q = roll();
        hang[side].push({ id: 'r' + j, of: strand(j), x: a.x + (roll() - 0.5) * 4, y: a.y, turn: -a.x / half * 5 + (q - 0.5) * 3, kx: q < 0.5 ? -1 : 1, ky: clamp(want / STRANDS[j], 0.85, 1.2), tone: clamp(Math.floor([0, 1, 1.9][side] + (night ? h1 * 1.3 : (1 - h1) * 0.8) + (p - 0.5) * 0.8), 0, 3) });
    }
    hang.forEach(l => l.sort((p, q) => Math.abs(q.x) - Math.abs(p.x)));
    const [a, b, c] = dress(tree, { kind: 'sakura', seed, tones: T, thin: 2.4, every: 4, ...more }), [r0, s0, r1, s1, r2, s2] = prune([hang[0], a, hang[1], b, hang[2], c]);
    return place(r0, T) + place(s0, T) + wood(tree, seed, { ink }) + place(r1, T) + place(s1, T) + place(r2, T) + place(s2, T);
}

/* ───── 紅葉 Phong ───── */
// Phong Nhật chia nhiều thân từ gần gốc, tán xếp thành từng tầng ngang
const MAPLE = {
    limbs: [[null, [0, 3, 0], [0, -4, 0], [3, -18, 0], [-2, -34, 0]], [[0, 0.8], [-18, -56, 8], [-44, -92, 14], [-84, -118, 10], [-112, -122, 8]], [[0, 0.98], [4, -76, -6], [-10, -122, -6], [-22, -166, 0], [-40, -184, 4]], [[0, 0.95], [24, -62, 4], [44, -104, 10], [52, -150, 4], [72, -172, 0]], [[1, 0.4], [-60, -80, 20], [-98, -84, 24], [-124, -80, 20]], [[3, 0.36], [64, -84, -12], [102, -94, -16], [128, -92, -10]], [[2, 0.5], [14, -132, 14], [36, -140, 18]]],
    pads: [[-96, -88, 20, 48, 8, 30, 50], [-88, -126, 6, 50, 9, 32, 60], [-40, -156, -6, 50, 9, 34, 60], [-26, -190, 0, 48, 9, 30, 60], [58, -178, 4, 48, 9, 32, 60], [78, -140, 6, 48, 9, 32, 60], [104, -100, -10, 46, 8, 30, 50], [16, -134, 20, 44, 8, 20, 40]]
};
export function maple({ w = 330, h = 215, seed = 1, ink, tone = 'l', base = 8 * Math.min(w / 330, h / 215), ...more } = {}) {
    const tree = grow({ ...MAPLE, seed, w: w / 330, h: h / 215, base, kill: 12 }), T = tones(tone, 5).map(t => t.slice(0, 3)), [a, b, c] = prune(dress(tree, { kind: 'momiji', seed, tones: T, flat: 0.75, fork: 16, depth: [0, 1, 2], gain: 2.2, thin: 2, ...more }));
    return place(a, T) + wood(tree, seed, { ink }) + place(b, T) + place(c, T);
}

/* ───── Cây ở xa ───── */
// Cùng cách mọc nhưng ít cành, hoa lá li ti
export function far(kind, { w = 84, h = 70, seed = 1, tone = kind === 'mini' ? 'f' : 'l', n = kind === 'mini' ? 4 : 5 } = {}) {
    const plan = kind === 'mini' ? CHERRY : MAPLE, tree = grow({ ...plan, pads: plan.pads.map(p => [...p.slice(0, 6), p[6] * 5]), seed, w: w / 330, h: h / 220, base: 3.2, step: 4, reach: 40, kill: 6, tip: 0.3 }), T = tones(tone, n).map(t => t.slice(0, 3));
    const [a, b, c] = prune(dress(tree, { kind, seed, tones: T, every: 4, thin: 1.6, back: -3, front: 3, flat: kind === 'mini' ? 0 : 0.8, fork: kind === 'mini' ? 34 : 16, depth: kind === 'mini' ? [0.3, 1, 1.8] : [0, 1, 2], gain: kind === 'mini' ? 1.6 : 2.2 }));
    return place(a, T) + wood(tree, seed, { flare: 0.6, thick: 1.1 }) + place(b, T) + place(c, T);
}
// Rặng cây xa liền nhau: một mảng tối mép lô nhô, trên đó là các nhành li ti. Mảnh dài w, ghép nối tiếp được
export function haze(kind, tone, { w = 240, low = 15, high = 27, seed = 1, n = 40 } = {}) {
    const roll = dice(seed * 383 + 1), T = tones(tone, 3).map(t => t.slice(0, 3)), top = x => low + (high - low) * (0.5 + 0.3 * Math.sin(x / w * 6.283 * 2 + seed) + 0.2 * Math.sin(x / w * 6.283 * 5 + seed * 2)), p = pen();
    p.M(0, 2); p.L(0, -top(0) + 5); for (let x = 0; x < w;) { const u = Math.min(w, x + 7 + roll() * 7); p.Q((x + u) / 2, -top((x + u) / 2) - 1 - roll() * 4, u, -top(u) + 5); x = u; } p.L(w, 2); p.Z();
    const list = Array.from({ length: n }, (_, i) => { const x = (i + roll()) / n * w, k = Math.sqrt(roll()), h = night ? 1 - k : k, j = Math.floor(roll() * KINDS[kind].count); return { id: ID[kind] + j, of: sprig(kind, j), x, y: -top(x) * (0.1 + k * 0.92), z: k, turn: -90 + (roll() - 0.5) * (kind === 'mini' ? 150 : 40) + (kind === 'mini' ? 0 : roll() < 0.5 ? 80 : -80), kx: 1, ky: roll() < 0.5 ? -1 : 1, tone: clamp(Math.floor(h * 2.6 + roll() * 0.9), 0, 2) }; });
    return `<path d="${p.d}" fill="var(--${tone}c1)" stroke="none"/>${place(prune([list])[0], T)}`;
}
// Cánh hoa, lá rụng quanh gốc: chính các nhành trên cây nằm bẹp xuống đất, giữa dày, ra ngoài lác đác dần. tones: từ tối tới sáng
export function litter(kind, x, y, rx, tones, { seed = 1, n = 22, size = 0.8 } = {}) {
    const roll = dice(seed * 211 + 7), list = Array.from({ length: n }, () => { const a = roll() * 6.283, d = roll() ** 0.7, j = Math.floor(roll() * KINDS[kind].count); return { id: ID[kind] + j, x: Math.cos(a) * d * rx, y: Math.sin(a) * d * rx * 0.34, turn: (roll() - 0.5) * 70 + (roll() < 0.5 ? 180 : 0), kx: size, ky: size, tone: Math.floor(roll() * tones.length) }; });
    return `<g transform="translate(${x} ${y}) scale(1 .5)" style="--T:none">${place(list, tones.map(t => ['a', 'b', 'c'].map(k => t[0] + k + t.slice(1))))}</g>`;
}
// Một chiếc lá phong đang rơi, có cuống và viền mực
export const leaf = (x, y, r, fill, turn = 0) => at(x, y, line(`M0 0V${f1(r * 0.85)}`, 1.3) + path(paths(maple7, [[0, 0, r, 0, 1]]), fill, 'stroke-width="1.3"'), turn);
