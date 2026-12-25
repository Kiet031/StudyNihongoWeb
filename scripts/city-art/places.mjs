// Nhà cửa và danh thắng của tranh phố Nhật. Gốc tọa độ của mỗi hình là chân nhà: y = 0 là mặt đất, đi lên là y âm, x = 0 là giữa hình.
import { at, aura, bare, both, cord, dot, halo, line, lit, many, mid, night, oval, path, pick, rect, ring, sign, thin, windows, words } from './kit.mjs';

/* ───── Mái, cây, đèn dùng chung ───── */
// Mái cong đầu đao: rộng w, cao h, nóc rộng top, đầu mái hất lên lift. Phần dưới y > 0 là mặt dưới mái.
export function eaves(w, h, top, { color = 'c2', lift = 8, tiles = 11, under = 'wd2', body = w * 0.55 } = {}) {
    const a = w / 2, t = top / 2, edge = `M${-a} ${-lift}Q${-a * 0.55} 1 0 1T${a} ${-lift}`;
    return path(`M${-a * 0.86} ${-lift * 0.4}L${-body / 2 - 2} 8H${body / 2 + 2}L${a * 0.86} ${-lift * 0.4}Z`, under, mid) +
        path(`${edge}L${a - 1} ${-lift - 4.5}Q${t + (a - t) * 0.3} ${-h * 0.5} ${t} ${-h}H${-t}Q${-t - (a - t) * 0.3} ${-h * 0.5} ${1 - a} ${-lift - 4.5}Z`, color) +
        line(many(tiles, i => { const u = (i + 1) / (tiles + 1) * 2 - 1, x = u * a * 0.96; return `M${t * u} ${-h + 1}Q${u * (t + (a - t) * 0.3)} ${-h * 0.5} ${x} ${-4.5 - lift * u * u}`; }), 1.1) +
        line(`M${1 - a} ${-lift - 4.5}Q${-a * 0.55} -4 0 -4T${a - 1} ${-lift - 4.5}`, 1.3);
}
// Tán cây, bụi, mây: nhiều hình tròn dính nhau, chỉ có viền ở ngoài cùng.
export const puff = (list, fill, w = 2) => `<g stroke-width="${w * 2}">${list.map(([x, y, r]) => dot(x, y, r, fill)).join('')}</g><g ${bare}>${list.map(([x, y, r]) => dot(x, y, r, fill)).join('')}</g>`;
const speck = (x, y, r, color) => many(5, i => { const a = i * 72 * Math.PI / 180; return dot(x + Math.sin(a) * r * 0.62, y - Math.cos(a) * r * 0.62, r * 0.52, color, bare); }) + dot(x, y, r * 0.24, 'y', bare);
// tone: [tán, tán sáng, hoa]; pink là anh đào, red là phong, green là cây thường
const TONES = { pink: ['p', 'p2', 'w'], pale: ['p2', 'w', 'p'], red: ['r', 'o', 'y'], gold: ['o', 'y', 'w'], green: ['g', 'g3', 'g3'], deep: ['g2', 'g', 'g'] };
export function tree(tone = 'pink', { blossoms = tone[0] === 'p', trunk = 'wd4' } = {}) {
    const [main, light, spot] = TONES[tone];
    return path('M-7 0C-5 -14 -7 -24 -14 -36L-8 -40L0 -28L9 -42L14 -38C6 -26 5 -14 8 0Z', trunk) +
        puff([[-26, -50, 17], [-10, -66, 20], [14, -68, 20], [30, -50, 17], [2, -46, 18]], main) +
        `<g ${bare}>${dot(-14, -70, 11, light)}${dot(12, -73, 10, light)}${dot(-29, -54, 8, light)}${dot(28, -54, 8, light)}</g>` + line('M-34 -45A14 14 0 0 1 -22 -58M-18 -36A15 15 0 0 1 -4 -47M12 -38A15 15 0 0 1 27 -46M-2 -62A15 15 0 0 1 13 -70', 1.3) +
        (blossoms ? [[-22, -42, 5], [-4, -76, 5.5], [20, -60, 5.5], [2, -50, 4.6], [34, -45, 4.4], [-32, -56, 4.4]].map(([x, y, r]) => speck(x, y, r, spot)).join('') : '');
}
export const bush = (w, tone = 'green') => { const [main, light] = TONES[tone]; return puff([[-w * 0.32, -6, w * 0.17], [-w * 0.08, -11, w * 0.2], [w * 0.17, -9, w * 0.19], [w * 0.36, -5, w * 0.15]], main) + dot(-w * 0.1, -14, w * 0.09, light, bare) + dot(w * 0.18, -12, w * 0.08, light, bare); };
// Đèn lồng giấy 提灯
export const lantern = (x, y, { s = 1, fill = 'lampr', text = '', color = fill === 'lampr' ? 'sw' : 'k', long = 1, strong } = {}) => at(x, y, halo(0, 0, 24, fill === 'lampr' ? 'lampr' : 'glow', strong) +
    path(`M-6 ${-11 * long}C-12 ${-7 * long} -12 ${7 * long} -6 ${11 * long}H6C12 ${7 * long} 12 ${-7 * long} 6 ${-11 * long}Z`, fill) + line(`M-9.500 ${-5.500 * long}Q0 ${-3 * long} 9.500 ${-5.500 * long}M-9.500 ${5.500 * long}Q0 ${8 * long} 9.500 ${5.500 * long}${text ? '' : 'M-10.500 0Q0 2.500 10.500 0'}`, 0.9) +
    rect(-5.5, -13.5 * long, 11, 3.4, 'k', 1, bare) + rect(-4.5, 10.4 * long, 9, 3.4, 'k', 1, bare) + (text ? words(text, 0, 0.5, text.length > 1 ? 9.5 : 13, { font: 'k', color, down: true }) : ''), 0, s);
// Đèn đá 灯籠
export const toro = () => halo(0, -39, 26) + rect(-14, -6, 28, 6, 'stone2', 1.5) + rect(-10, -11, 20, 5, 'stone', 1) + path('M-4.500 -11L-3.500 -27H3.500L4.500 -11Z', 'stone') + path('M-11 -27H11L9 -32H-9Z', 'stone2') + rect(-8, -47, 16, 15, 'stone') + rect(-4.5, -44, 9, 9, night ? 'on' : 'c', 1, thin) +
    path('M-17 -46Q-8 -50 -6 -58H6Q8 -50 17 -46Q0 -43 -17 -46Z', 'stone2') + path('M-3 -58Q-5 -64 0 -68Q5 -64 3 -58Z', 'stone');

/* ───── Kyoto ───── */
// Tháp năm tầng
export function pagoda({ tiers = 5, w = 128, wood = 'rl', wall = 'lampw' } = {}) {
    let y = 0, out = rect(-w * 0.42, -9, w * 0.84, 9, 'stone', 1) + line(`M${-w * 0.42} -4.500H${w * 0.42}`, 1.1); y = -9;
    for (let i = 0; i < tiers; i++) {
        const roof = w * (1 - i * 0.07), body = w * 0.52 * (1 - i * 0.085), h = i ? 20 : 31, open = night && i % 2 === 0;
        const p = body / 2, post = 4.4;
        out += rect(-p, y - h - 6, body, h + 6, wall) + (i ? '' : rect(-9, y - 24, 18, 24, open ? 'on' : 'wd4', 0, mid) + line(`M0 ${y - 24}V${y}`, 1.3)) +
            (i ? rect(-6.5, y - h + 1, 13, h - 5, open ? 'on' : 'wd4', 0, thin) : '') +
            both(rect(p - post / 2 - 2, y - h - 4, post, h + 4, wood, 0, mid) + rect(p * 0.42, y - h - 4, post - 0.6, h + 4, wood, 0, thin) + rect(p * 0.42 + 5.4, y - h + 3, p * 0.58 - 9.4, 8, open ? 'on2' : 'g2', 0, 'stroke-width="1"')) +
            rect(-p - 5, y - 4.6, body + 10, 4.6, wood, 0, mid) + line(many(7, k => `M${-p - 2 + k * (body + 4) / 6} ${y - 4.6}V${y}`), 1);
        y -= h;
        out += at(0, y, eaves(roof, i === tiers - 1 ? 26 : 17, i === tiers - 1 ? 10 : body * 0.86, { under: 'wd3', body, lift: 8 }));
        y -= i === tiers - 1 ? 25 : 15.5;
    }
    return out + at(0, y, path('M-6 0L-4 -5H4L6 0Z', 'y', mid) + line('M0 -5V-58', 3) + line('M-7 -13H7M-7 -18H7M-6.500 -23H6.500M-6 -28H6M-5.500 -33H5.500M-5 -38H5M-4 -43H4', 2.2, 'gold') + path('M0 -62Q-4 -55 0 -51Q4 -55 0 -62Z', 'y', thin));
}
// Cổng đền Inari, gốc ở giữa hai chân
export const torii = ({ plaque = '', dark = false } = {}) => { const red = dark ? 'rl2' : 'rl';
    return both(path('M49 -132L53 0H67L61 -132Z', red) + path('M52.500 -15L53 0H67L66.300 -15Z', 'k', bare) + rect(48, -5, 24, 5, 'stone2', 1, mid)) +
        rect(-72, -107, 144, 10, red) + both(rect(51.5, -112, 5, 5, red, 0, thin) + rect(59, -112, 5, 5, red, 0, thin)) + rect(-5, -126, 10, 20, red, 0, mid) +
        path('M-86 -139Q0 -127 86 -139L83 -128Q0 -117 -83 -128Z', red) + path('M-94 -150Q0 -135 94 -150L88 -139Q0 -127 -88 -139Z', 'k', bare) + line('M-94 -150Q0 -135 94 -150L88 -139Q0 -127 -88 -139Z') +
        (plaque ? sign(0, -115, 17, 25, plaque, { fill: 'y', font: 'k', down: true, size: 11, dim: true }) : ''); };
// Hành lang nghìn cổng 千本鳥居: các cổng nhỏ dần vào trong
export function toriiTunnel(n = 6) {
    const step = i => 0.8 ** i, lift = s => (1 - s) * -46;
    let out = path('M-46 0L-9 -34H9L46 0Z', 'stone') + line('M-37 -8H37M-29 -15.500H29M-22 -22H22M-16 -27.500H16', 1.2) + rect(-17, -66, 34, 33, night ? 'on2' : 'g4', 0, bare) + (night ? dot(0, -46, 9, 'on3', bare) : oval(-6, -38, 11, 9, 'g3', bare) + oval(9, -40, 9, 10, 'g3', bare));
    for (let i = n - 1; i >= 0; i--) { const s = step(i), body = torii({ dark: i > 2 });
        out += at(0, lift(s), `<g stroke-width="${+(Math.max(1.3, 2 - i * 0.14) / s).toFixed(1)}">${body}</g>` + (i < 4 ? both(lantern(66, -84, { s: 0.62, fill: 'lamp' })) : ''), 0, +s.toFixed(3)); }
    return out;
}
// Mái ngói phẳng nhìn thẳng của nhà phố
export const tiles = (w, h, { over = 10, color = 'c2', ridge = true } = {}) => { const a = w / 2 + over, b = w / 2 + (ridge ? 0 : over - 3), n = Math.round(w / 9);
    return path(`M${-a} 0L${-b} ${-h}H${b}L${a} 0Z`, color) + line(many(n - 1, i => { const u = (i + 1) / n * 2 - 1; return `M${u * b} ${-h}L${u * a} -2`; }), 1.1) +
        `<g stroke-width="1.1">${many(n, i => dot(-a + (i + 0.5) * 2 * a / n, 0, 2.7, 'c'))}</g>` + (ridge ? rect(-b - 3, -h - 5, 2 * b + 6, 6, 'c', 2.5, mid) + both(path(`M${b - 1} ${-h + 1}V${-h - 8}Q${b + 7} ${-h - 9} ${b + 6} ${-h + 1}Z`, 'c', mid)) : ''); };
const bars = (x, y, w, h, n, color = 'wd4') => rect(x, y, w, h, night ? 'on' : 'wd4', 0, mid) + line(many(n - 1, i => `M${x + (i + 1) * w / n} ${y}V${y + h}`), 1.7, night ? color : 'wd3') + rect(x, y, w, h, 'none', 0, mid);
export const noren = (x, y, w, h, n, color, text) => many(n, i => path(`M${x + i * w / n} ${y}h${w / n}v${h - (i % 2 ? 1 : 0)}q${-w / n / 2} 2 ${-w / n} 0Z`, color, mid)) + (text ? [...text].map((ch, i) => words(ch, x + (i + 0.5) * w / text.length, y + h * 0.52, Math.min(h * 0.72, w / text.length * 0.8), { font: 'k', color: 'sw' })).join('') : '');
// Nhà phố gỗ 町家
export function machiya({ w = 122, wall = 'cream', text = '茶', cloth = 'a', lamp = 'lampr', lampText = '', board = '', turn = false } = {}) {
    const p = w / 2, body = rect(-p, -48, w, 48, 'wd') + bars(-p + 7, -38, w * 0.44, 29, 11) + rect(-p + 7, -9, w * 0.44, 9, 'wd2', 0, mid) + rect(w * 0.06, -41, w * 0.36, 41, night ? 'on2' : 'wd4', 0, mid) + line(`M${w * 0.24} -41V0`, 1.3) +
        noren(w * 0.06, -42, w * 0.36, 19, 3, cloth, text) + at(0, -47, tiles(w, 14, { ridge: false })) +
        rect(-p + 5, -95, w - 10, 34, wall) + both(rect(p - 11, -95, 6, 34, 'wd2', 0, mid)) + rect(-w * 0.27, -87, w * 0.54, 18, night ? 'on' : 'wd4', 6, mid) + line(many(9, i => `M${-w * 0.27 + (i + 1) * w * 0.054} -87V-69`), 2.6, wall) + rect(-w * 0.27, -87, w * 0.54, 18, 'none', 6, mid) + at(0, -94, tiles(w, 24));
    return (turn ? `<g transform="scale(-1 1)">${body.replace(noren(w * 0.06, -42, w * 0.36, 19, 3, cloth, text), noren(w * 0.06, -42, w * 0.36, 19, 3, cloth, ''))}</g>` + words(text, -w * 0.24, -32, 14, { font: 'k', color: 'sw' }) : body) +
        (board ? sign((turn ? -1 : 1) * (p + 2), -76, 15, 38, board, { fill: 'lamp', font: 'k' }) : '') + (lamp ? lantern((turn ? 1 : -1) * -w * 0.02, -31, { s: 0.85, fill: lamp, text: lampText }) : '');
}
// Cây tre: thân đốt, ngọn cong, lá mọc thành chùm
export function bamboo(h, bend = 12) {
    const on = t => [bend * t * t, -h * t], n = Math.round(h / 24), tuft = (x, y, turn, tone) => at(x, y, path('M0 0Q9 -8 22 -5Q12 3 0 0ZM0 0Q9 1 17 9Q6 9 0 0ZM0 0Q4 -11 13 -15Q9 -4 0 0Z', tone, thin), turn);
    return path(`M-3 0Q-3 ${-h * 0.5} ${bend - 1} ${-h}L${bend + 0.5} ${-h}Q3.500 ${-h * 0.5} 3 0Z`, 'g3') + line(many(n - 1, i => { const [x, y] = on((i + 1) / n), w = 3.2 - 2 * (i + 1) / n; return `M${x - w - 0.6} ${y}H${x + w + 0.6}`; }), 1.6) +
        [0.38, 0.5, 0.6, 0.7, 0.79, 0.88, 0.96].map((t, i) => { const [x, y] = on(t); return tuft(x, y, i % 2 ? 185 : -6, i % 3 ? 'g' : 'g2'); }).join('');
}

/* ───── Tokyo ───── */
const rim = (d, color) => lit(`<g stroke="var(--${color})" fill="var(--${color})">${path(d).replace('fill="none"', 'fill-opacity=".12" stroke-opacity=".12" stroke-width="34"')}${path(d).replace('fill="none"', 'fill-opacity=".12" stroke-opacity=".14" stroke-width="16"')}</g>`);   // quầng dẹt ôm theo dáng tháp
// Tháp sắt: bề rộng thân ở từng độ cao, giằng chéo, đoạn màu xen kẽ
function lattice(h, wide, marks, { w = 1.3 } = {}) {
    return marks.slice(1).map(([t, color], i) => { const from = marks[i][0], a = wide(from), b = wide(t), y0 = -h * from, y1 = -h * t;
        return path(`M${-a} ${y0}L${-b} ${y1}H${b}L${a} ${y0}Z`, color, bare) + line(`M${-a} ${y0}L${b} ${y1}M${a} ${y0}L${-b} ${y1}M${-b} ${y1}H${b}`, w); }).join('');
}
export function tokyoTower(h = 250) {
    const wide = t => h * (0.011 + 0.135 * Math.max(0, 1 - t / 0.9) ** 2.15), red = pick('r', 'tower'), white = pick('w', 'towerw');
    const curve = (from, to) => { const p = many(13, i => { const t = from + (to - from) * i / 12; return `${i ? 'L' : ''}${wide(t)} ${-h * t}`; }); return p; };
    const side = curve(0, 0.86), mirror = many(13, i => { const t = 0.86 * (1 - i / 12); return `L${-wide(t)} ${-h * t}`; });
    const deck = (t, w, d) => { const y = -h * t; return rect(-w - 3, y - 1.5, 2 * w + 6, 4, white, 1, mid) + path(`M${-w} ${y - 1}L${-w * 0.92} ${y - d}H${w * 0.92}L${w} ${y - 1}Z`, white) + rect(-w * 0.8, y - d + 3.5, w * 1.6, 4, night ? 'on3' : 's2', 0, 'stroke-width="1"') + rect(-w * 0.86, y - d - 3, w * 1.72, 3, red, 0, mid); };
    return rim(`M${side}${mirror}Z`, 'tower') + lattice(h, wide, [[0], [0.1, red], [0.19, red], [0.27, red], [0.34, red], [0.4, red], [0.5, white], [0.57, red], [0.63, white], [0.69, red], [0.74, red], [0.8, white], [0.86, red]]) +
        path(`M${-wide(0) + h * 0.036} 0C${-h * 0.075} ${-h * 0.11} ${-h * 0.045} ${-h * 0.15} 0 ${-h * 0.15}S${h * 0.075} ${-h * 0.11} ${wide(0) - h * 0.036} 0Z`, 'sky') + line(`M${-wide(0.17)} ${-h * 0.17}H${wide(0.17)}`, 3.4, white) + line(`M${side}${mirror}Z`) +
        rect(-h * 0.06, -h * 0.06, h * 0.12, h * 0.06, 'stone3', 1, mid) + rect(-h * 0.045, -h * 0.045, h * 0.09, h * 0.018, night ? 'on' : 's2', 0, 'stroke-width="1"') + deck(0.42, h * 0.062, 14) + deck(0.735, h * 0.026, 9) +
        cord(`M0 ${-h * 0.86}V${-h * 0.93}`, white, 3) + line(`M0 ${-h * 0.93}V${-h}`, 2.4, pick('r', 'tower')) + (night ? dot(0, -h, 2.4, 'sr', bare) + halo(0, -h, 10, 'sr', 0.25) : '');
}
export function skytree(h = 285) {
    const tone = pick('s3', 'treeb'), wide = t => h * (0.028 + 0.052 * Math.max(0, 1 - t / 0.52) ** 1.5);
    const deck = (t, w, d, color) => { const y = -h * t; return path(`M${-w * 0.62} ${y}L${-w} ${y - d * 0.62}V${y - d}H${w}V${y - d * 0.62}L${w * 0.62} ${y}Z`, color) + rect(-w, y - d * 0.92, w * 2, d * 0.3, night ? 'on3' : 's2', 0, 'stroke-width="1.1"'); };
    const n = 9, seam = t => wide(t * 0.54);
    return rim(`M${-wide(0)} 0L${-wide(0.27)} ${-h * 0.27}V${-h * 0.8}H${wide(0.27)}V${-h * 0.27}L${wide(0)} 0Z`, 'treeb') + path(`M${-wide(0)} 0${many(12, i => `L${-wide(0.54 * (i + 1) / 12)} ${-h * 0.54 * (i + 1) / 12}`)}V${-h * 0.76}H${wide(1)}V${-h * 0.54}${many(12, i => `L${wide(0.54 * (11 - i) / 12)} ${-h * 0.54 * (11 - i) / 12}`)}Z`, tone) +
        line(many(n, i => { const a = i / n, b = (i + 1) / n; return `M${-seam(a)} ${-h * 0.54 * a}L${seam(b)} ${-h * 0.54 * b}M${seam(a)} ${-h * 0.54 * a}L${-seam(b)} ${-h * 0.54 * b}`; }) + `M0 0V${-h * 0.54}M0 ${-h * 0.6}V${-h * 0.76}`, 0.9, pick('c2', 'b2')) +
        deck(0.545, h * 0.075, h * 0.062, tone) + deck(0.7, h * 0.052, h * 0.045, tone) + path(`M${-h * 0.017} ${-h * 0.745}V${-h * 0.8}H${h * 0.017}V${-h * 0.745}Z`, tone) + path(`M${-h * 0.011} ${-h * 0.8}V${-h * 0.93}H${h * 0.011}V${-h * 0.8}Z`, tone, mid) + line(many(6, i => `M${-h * 0.011} ${-h * (0.815 + i * 0.018)}H${h * 0.011}`), 1) + line(`M0 ${-h * 0.93}V${-h}`, 2.4) + (night ? dot(0, -h, 2.2, 'sr', bare) + halo(0, -h, 10, 'sr', 0.25) : '');
}
// Tòa nhà văn phòng: roof là kiểu mái, cửa sổ theo lưới, đêm thì vài nhà còn làm việc
export function office({ w = 60, h = 150, wall = 'ice', seed = 1, cols = Math.round(w / 13), rows = Math.round(h / 15), share = 0.55, roof = 'flat', side = 0.24, band = false, line: edgeW = 2 } = {}) {
    const p = w / 2, dx = (w - 10) / cols, dy = (h - 16) / rows, ww = band ? dx : dx * 0.6;
    return ({ mast: line(`M${-w * 0.12} ${-h}V${-h - 26}M${w * 0.1} ${-h}V${-h - 14}`, 2), tank: rect(-w * 0.32, -h - 11, w * 0.3, 11, 'stone2', 2, mid) + rect(w * 0.06, -h - 7, w * 0.26, 7, 'stone', 1, mid), step: rect(-w * 0.32, -h - 13, w * 0.64, 14, wall) + line(`M0 ${-h - 13}V${-h - 28}`, 2), slope: path(`M${-p} ${-h}L${p} ${-h - 20}V${-h}Z`, wall), flat: '' }[roof]) +
        rect(-p, -h, w, h, wall, 0, edgeW === 2 ? '' : `stroke-width="${edgeW}"`) + (side ? rect(-p, -h, w * side * 0.5, h, 'shade', 0, bare) : '') +
        windows(-p + 5 + (dx - ww) / 2, -h + 9, cols, rows, +ww.toFixed(1), +(dy * 0.56).toFixed(1), dx, dy, { seed, share }) + rect(-p, -h, w, h, 'none', 0, edgeW === 2 ? '' : `stroke-width="${edgeW}"`) + line(`M${-p} ${-h + 4}H${p}`, 1.2);
}
// Tháp cong đan chéo
export const cocoon = (h = 200, w = 62) => { const p = w / 2, shell = `M${-p * 0.72} 0C${-p * 1.25} ${-h * 0.35} ${-p * 1.1} ${-h * 0.8} 0 ${-h}C${p * 1.1} ${-h * 0.8} ${p * 1.25} ${-h * 0.35} ${p * 0.72} 0Z`, arc = (a, b, t) => `M${a} ${-h * t}Q${(a + b) / 2 * 1.2} ${-h * (t + 0.1)} ${b} ${-h * (t + 0.24)}`, id = `c${Math.round(h)}`;
    return `<clipPath id="${id}"><path d="${shell}"/></clipPath>` + path(shell, 'a') + `<g clip-path="url(#${id})">${windows(-p, -h * 0.94, 7, 15, 5, 4, 9, 12.4, { seed: 5, share: 0.6 })}${line(many(8, i => arc(-p * 1.2, p * 1.2, -0.16 + i * 0.13) + arc(p * 1.2, -p * 1.2, -0.16 + i * 0.13)), 2.6, pick('w', 'b2'))}</g>` + path(shell); };
// Nhà ống treo đầy biển hiệu 雑居ビル
export function shops({ w = 58, h = 128, wall = 'cream', signs = [], seed = 3, awning = 'r', name = '', top = '', topFill = 'sy', side = 1 } = {}) {
    const p = w / 2, floors = Math.round((h - 34) / 22), fh = (h - 34) / floors;
    return signs.map(([, fill, y, sh = 34, sw = 15]) => aura(side * (p + sw / 2 + 0.5), -h + y + sh / 2, sw, sh, fill)).join('') + (top ? line(`M${-p + 9} ${-h}V${-h - 8}M${p - 9} ${-h}V${-h - 8}`, 2) + sign(0, -h - 19, w - 6, 23, top, { fill: topFill }) : rect(-p + 6, -h - 8, 15, 8, 'stone2', 1, mid)) + rect(-p, -h, w, h, wall) + rect(-p, -h, w, 5, 'shade', 0, bare) +
        many(floors, i => { const y = -h + 9 + i * fh, on = night && dice3(seed + i) > 0.28; return rect(-p + 6, y, w - 12, fh - 9, on ? ['on', 'on2', 'on3'][(seed + i) % 3] : 'gl', 0, mid) + line(`M${-p + 6 + (w - 12) / 3} ${y}v${fh - 9}M${-p + 6 + (w - 12) * 2 / 3} ${y}v${fh - 9}`, 1.1); }) +
        rect(-p, -30, w, 30, 'wd4') + rect(-p + 5, -25, w * 0.52, 25, night ? 'on' : 's3', 0, mid) + line(`M${-p + 5 + w * 0.26} -25V0`, 1.2) + rect(p - w * 0.36, -23, w * 0.27, 14, night ? 'on3' : 's3', 0, mid) +
        path(`M${-p - 3} -31H${p + 3}L${p + 6} -21H${-p - 6}Z`, awning) + many(Math.round(w / 12), i => i % 2 ? '' : path(`M${-p - 3 + i * (w + 6) / Math.round(w / 12)} -31h${(w + 6) / Math.round(w / 12)}l${i * 1.2 - 2} 10h${-(w + 12) / Math.round(w / 12)}Z`, 'w', bare)) + path(`M${-p - 3} -31H${p + 3}L${p + 6} -21H${-p - 6}Z`) + (name ? sign(0, -39, w * 0.92, 13, name, { fill: 'sw', dim: true }) : '') +
        signs.map(([text, fill, y, sh = 34, sw = 15]) => sign(side * (p + sw / 2 + 0.5), -h + y + sh / 2, sw, sh, text, { fill, dim: true })).join('');
}
const dice3 = n => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
// Tàu điện chạy trên cầu cạn
export const train = (cars, stripe = 'g', { bridge = true } = {}) => { const L = 92; return (bridge ? rect(-6, 0, cars * L + 12, 9, 'stone2') + many(cars * 2 + 1, i => path(`M${i * L / 2 - 9} 9H${i * L / 2 + 9}L${i * L / 2 + 5} 16V60H${i * L / 2 - 5}V16Z`, 'stone', mid)) : '') +
    many(cars, i => at(i * L, 0, (i ? '' : path('M0 -2V-25Q0 -30 6 -30H12V-2Z', 'stone3')) + rect(i ? 1 : 6, -30, i ? L - 2 : L - 7, 28, 'stone3', 2) + rect(i ? 1 : 6, -11, i ? L - 2 : L - 7, 5, stripe, 0, bare) + (i ? '' : path('M3.500 -23Q4 -26 8 -26H15V-14H3Z', 's2', thin) + (night ? dot(4, -7, 2.2, 'on3', bare) : dot(4, -7, 2, 'y', bare))) +
        many(3, k => rect(20 + k * 24, -25, 16, 10, night ? 'on' : 's2', 1.5, thin)) + line(`M${i ? 1 : 6} -2H${L - 1}`))) ; };
// Máy bán nước, hòm thư
export const vending = (color = 'r') => halo(0, -17, 22, 'sb', 0.14) + rect(-10, -34, 20, 34, color, 1.5) + rect(-7.5, -31, 15, 16, night ? 'on3' : 's3', 1, thin) + many(2, j => many(4, i => rect(-6 + i * 3.3, -29 + j * 7.5, 2.2, 5, ['r', 'b', 'g', 'o'][(i + j) % 4], 0.6, bare))) + rect(-6, -10, 12, 5, 'k', 1, bare);
export const postbox = () => rect(-3, -12, 6, 12, 'c2', 0, mid) + rect(-9, -34, 18, 23, 'r', 3) + rect(-6, -29, 12, 3, 'k', 1, bare) + words('〒', 0, -19, 9, { color: 'w' });

/* ───── Osaka ───── */
export function castle({ w = 190 } = {}) {
    const k = w / 190, wallColor = 'lampw', tier = [[128, 21, 164, 17], [108, 17, 142, 16], [88, 16, 118, 15], [68, 15, 94, 14], [50, 17, 76, 17]];
    let y = -46, out = path('M-98 0Q-82 -22 -76 -46H76Q82 -22 98 0Z', 'stone2') + line('M-90 -12H-58M-46 -12H-12M4 -12H40M54 -12H91M-84 -24H-70M-60 -24H-24M-14 -24H16M30 -24H62M72 -24H84M-79 -35H-44M-32 -35H2M14 -35H46M56 -35H78M-52 0V-12M8 0V-12M48 -12V-24M-34 -12V-24M22 -24V-35M-50 -24V-35M-10 -35V-46M52 -35V-46', 1.1) + rect(-12, -22, 24, 22, 'wd4', 0, mid) + line('M0 -22V0', 1.2);
    tier.forEach(([body, h, roof, rh], i) => {
        const p = body / 2, n = Math.round(body / 15);
        out += rect(-p, y - h, body, h, wallColor) + windows(-p + 6, y - h + 7, n, 1, 5, 7, (body - 17) / (n - 1), 0, { seed: 11 + i, share: 0.8 }) + (i === 4 ? rect(-p, y - 6, body, 6, 'wd4', 0, thin) + rect(-p - 4, y - 3, body + 8, 3.5, 'gold', 0, thin) : '');
        y -= h; out += at(0, y, eaves(roof, rh, i === 4 ? 20 : body * 0.78, { color: 'roofg', under: 'w', lift: 6, tiles: Math.round(roof / 12), body }));
        if (i === 0 || i === 2) { const g = i ? 26 : 34, gh = i ? 17 : 21; out += at(0, y - 1, path(`M${-g - 5} 1Q${-g * 0.4} ${-gh * 0.4} 0 ${-gh - 6}Q${g * 0.4} ${-gh * 0.4} ${g + 5} 1L${g - 4} 1Q${g * 0.3} ${-gh * 0.3} 0 ${-gh + 3}Q${-g * 0.3} ${-gh * 0.3} ${4 - g} 1Z`, 'roofg', mid) + path(`M${4 - g} 1Q${-g * 0.3} ${-gh * 0.3} 0 ${-gh + 3}Q${g * 0.3} ${-gh * 0.3} ${g - 4} 1Z`, 'w', thin) + dot(0, -gh * 0.32, 2.6, 'gold', thin)); }
        if (i === 1) out += both(at(38, y - 1, path('M-20 1Q-7 -6 0 -18Q7 -6 20 1L14 1Q5 -4 0 -11Q-5 -4 -14 1Z', 'roofg', mid) + path('M-14 1Q-5 -4 0 -11Q5 -4 14 1Z', 'w', thin)));
        y -= rh - 1;
    });
    return at(0, 0, out + at(0, y, rect(-13, -4, 26, 5, 'roofg', 1, mid) + both(path('M10 -4Q8 -12 14 -17Q13 -11 17 -9Q16 -4 13 -2Z', 'gold', thin))), 0, k);
}
// Tháp 通天閣 của khu Shinsekai
export function tsutenkaku(h = 235) {
    const steel = pick('stone3', 'stone3'), neon = night ? ['sp', 'sb', 'sy', 'sg'] : ['r', 'r', 'r', 'r'], u = h / 235;
    const frame = (y0, y1, a, b, n) => path(`M${-a} ${y0}L${-b} ${y1}H${b}L${a} ${y0}Z`, steel) + line(many(n, i => { const t = i / n, v = (i + 1) / n, x0 = a + (b - a) * t, x1 = a + (b - a) * v, p = y0 + (y1 - y0) * t, q = y0 + (y1 - y0) * v; return `M${-x0} ${p}L${x1} ${q}M${x0} ${p}L${-x1} ${q}M${-x1} ${q}H${x1}`; }), 1.1, 'c2') + path(`M${-a} ${y0}L${-b} ${y1}H${b}L${a} ${y0}Z`);
    return at(0, 0, both(path('M20 -58L34 0H50L30 -58Z', steel) + line('M27 -44L38 -28L30 -24L43 -8', 1.1, 'c2')) + rect(-36, -72, 72, 15, 'stone3', 2) + rect(-31, -68, 62, 6, night ? 'on' : 's2', 0, thin) + frame(-72, -166, 19, 14, 6) +
        aura(0, -118, 15, 72, 'sr') + sign(0, -118, 15, 72, '大阪通天', { fill: 'sr', dim: true, size: 12.5 }) + both(line('M21.500 -72L17 -166', 2.6, neon[1])) +
        path('M-17 -166L-31 -176H31L17 -166Z', 'stone2') + aura(0, -186, 66, 18, 'sb', 7) + rect(-33, -196, 66, 20, 'stone3', 4) + rect(-29, -192, 58, 9, night ? 'on3' : 's2', 2, thin) + line('M-14 -192V-183M0 -192V-183M14 -192V-183', 1.1) + path('M-31 -196Q-24 -208 -13 -208H13Q24 -208 31 -196Z', 'r') + rect(-10, -219, 20, 11, 'stone3', 1, mid) + line('M-8 -213.500H8', 3, night ? 'sy' : 'y') + line('M0 -219V-235', 2.4) + (night ? dot(0, -235, 2.4, 'sr', bare) + halo(0, -235, 9, 'sr', 0.25) : ''), 0, u);
}
// Biển bạch tuộc của quán takoyaki
export const octopus = (s = 1) => at(0, 0, lit(dot(0, -30, 50).replace('fill="none"', `fill="var(--sr)" fill-opacity=".14" ${bare}`)) +
    path('M-30 -8C-44 -6 -52 4 -46 12C-42 17 -35 13 -38 8M-18 -2C-28 8 -34 20 -24 24C-17 26 -14 19 -20 17M18 -2C28 8 34 20 24 24C17 26 14 19 20 17', 'none', 'stroke-width="14"') + path('M-30 -8C-44 -6 -52 4 -46 12C-42 17 -35 13 -38 8M-18 -2C-28 8 -34 20 -24 24C-17 26 -14 19 -20 17M18 -2C28 8 34 20 24 24C17 26 14 19 20 17M26 -14C40 -14 46 -26 44 -38', 'none', 'stroke-width="14"') +
    path('M-30 -8C-44 -6 -52 4 -46 12C-42 17 -35 13 -38 8M-18 -2C-28 8 -34 20 -24 24C-17 26 -14 19 -20 17M18 -2C28 8 34 20 24 24C17 26 14 19 20 17M26 -14C40 -14 46 -26 44 -38', 'none', 'stroke="var(--sr)" stroke-width="10"') +
    path('M-34 -18C-42 -52 -22 -72 0 -72S42 -52 34 -18C28 4 -28 4 -34 -18Z', 'sr') + path('M-37.500 -46Q0 -58 37.500 -46L38 -36Q0 -48 -38 -36Z', 'sw') + path('M36 -46L52 -54L49 -43L55 -35L38 -37Z', 'sw') + line('M-20 -50.500V-42M0 -53V-44M20 -50.500V-42', 2.4, 'b') +
    both(dot(12.5, -26, 8.5, 'w') + dot(11, -25, 4.4, 'k', bare) + dot(9.6, -27, 1.6, 'w', bare)) + both(oval(24, -13, 5, 3.2, 'p', bare)) + path('M-6 -9A6 6 0 1 0 6 -9A6 6 0 1 0 -6 -9Z', 'sr', mid) + dot(0, -9, 2.2, 'k', bare) +
    line('M44 -36V-74', 5.4) + line('M44 -36V-74', 2, 'wd3') + dot(44, -80, 12, 'o') + path('M33 -84Q36 -92 44 -92T55 -84Q52 -78 48 -82Q44 -76 40 -81Q36 -78 33 -84Z', 'wd4', thin) + `<g ${bare}>${dot(40, -87, 1.3, 'g')}${dot(47, -87, 1.3, 'g')}</g>`, 0, s);
// Quầy hàng 屋台: name là biển, goods là đồ bày trên quầy
export const stall = ({ w = 100, name = 'たこ焼き', color = 'r', goods = '', lamps = 4, fill = 'sy', back = 'wd2' } = {}) => { const p = w / 2, n = Math.round(w / 14);
    return rect(-p + 5, -62, w - 10, 62, night ? 'on2' : back) + both(rect(p - 8, -70, 5, 70, 'wd', 0, mid)) + goods + rect(-p - 1, -27, w + 2, 6, 'wd3') + path(`M${-p + 2} -21H${p - 2}V0H${-p + 2}Z`, color) + many(n, i => i % 2 ? '' : path(`M${-p + 2 + i * (w - 4) / n} -21h${(w - 4) / n}v21h${-(w - 4) / n}Z`, 'w', bare)) + path(`M${-p + 2} -21H${p - 2}V0H${-p + 2}Z`) +
        path(`M${-p + 3} -92H${p - 3}L${p + 9} -70H${-p - 9}Z`, color) + many(n, i => i % 2 ? '' : path(`M${-p + 3 + i * (w - 6) / n} -92h${(w - 6) / n}L${-p - 9 + (i + 1) * (w + 18) / n} -70h${-(w + 18) / n}Z`, 'w', bare)) + path(`M${-p + 3} -92H${p - 3}L${p + 9} -70H${-p - 9}Z`) + `<g stroke-width="1.6">${many(n, i => path(`M${-p - 9 + i * (w + 18) / n} -70h${(w + 18) / n}q${-(w + 18) / n / 2} 11 ${-(w + 18) / n} 0Z`, i % 2 ? color : 'w'))}</g>` +
        sign(0, -101, w * 0.86, 20, name, { fill }) + many(lamps, i => lantern(-p + 13 + i * (w - 26) / Math.max(1, lamps - 1), -50, { s: 0.58, strong: 0.1 })); };
// Thuyền du ngoạn
export const boat = (w = 120, name = '') => { const p = w / 2; return path(`M${-p} -13H${p}Q${p - 2} 4 ${p - 16} 7H${-p + 12}Q${-p + 2} 2 ${-p} -13Z`, 'y') + line(`M${-p + 2} -7H${p - 1}`, 2.4, 'r') + rect(-p + 16, -36, w - 34, 4, 'w', 2) + line(many(5, i => `M${-p + 20 + i * (w - 42) / 4} -32V-13`), 1.8) + (night ? many(4, i => dot(-p + 26 + i * (w - 52) / 3, -29, 2.6, 'on', bare) + halo(-p + 26 + i * (w - 52) / 3, -28, 9, 'glow', 0.18)) : '') + (name ? words(name, 0, -1, 9, { color: 'k' }) : ''); };
// Mặt nước: sóng lượn dài hết bề ngang, đáy vẽ dư xuống dưới
export const water = (y, { fill = 'sea', len = 120, amp = 7, from = -1300, n = 23, deep = 80, phase = 0 } = {}) => path(`M${from + phase} ${y}q${len / 2} ${-amp * 2} ${len} 0${many(n, () => `t${len} 0`)}V${y + deep}H${from + phase}Z`, fill);
export const ripple = (y, { len = 120, amp = 5, from = -1300, n = 23, phase = 0, color, w = 1.6 } = {}) => line(`M${from + phase} ${y}q${len / 2} ${-amp * 2} ${len} 0${many(n, () => `t${len} 0`)}`, w, color);
// Vệt đèn in xuống nước, chỉ có ban đêm: [x, rộng, màu]
export const shine = (y, list) => lit(`<g ${bare}>${list.map(([x, w, color], k) => many(4, i => rect(x - w / 2 + ((i + k) % 2 ? 4 : -4), y + i * 8, w * (1 - i * 0.16), 3, color, 1.5).replace('/>', ` fill-opacity="${0.62 - i * 0.12}"/>`))).join('')}</g>`);

/* ───── Núi Phú Sĩ ───── */
// Đường mòn chữ chi lên đỉnh, mỗi trạm một cờ cấp độ. Ban đêm người leo núi soi đèn thành một dải sáng như thật.
export function fuji({ w = 820, h = 210, flags = ['N5', 'N4', 'N3', 'N2', 'N1'] } = {}) {
    const a = w / 2, c = h * 0.19, slope = t => c + (a - c) * (1 - t) ** 1.8;   // nửa bề rộng núi ở độ cao t
    const edge = side => many(15, i => { const t = i / 14; return `L${side * slope(side < 0 ? t : 1 - t)} ${-(side < 0 ? t : 1 - t) * (h - 6)}`; });
    const rim = `L${-c} ${-h + 5}Q${-c * 0.75} ${-h - 4} ${-c * 0.48} ${-h + 2}T0 ${-h}T${c * 0.52} ${-h - 1}T${c} ${-h + 5}`, body = `M${-a} 0${edge(-1)}${rim}${edge(1)}Z`;
    const flank = (side, from, to) => many(7, i => { const t = from + (to - from) * i / 6; return `L${side * slope(t)} ${-t * (h - 6)}`; }), at2 = (u, t) => `L${u * slope(t)} ${-t * h}`;
    const snow = `M${-slope(0.6)} ${-0.6 * (h - 6)}${flank(-1, 0.6, 1)}${rim}${flank(1, 1, 0.57)}${[[0.8, 0.66], [0.66, 0.5], [0.44, 0.65], [0.2, 0.45], [0.04, 0.62], [-0.2, 0.49], [-0.42, 0.66], [-0.62, 0.53], [-0.8, 0.67]].map(([u, t]) => at2(u, t)).join('')}Z`;
    const stop = [[-0.62, 0.17], [0.42, 0.36], [-0.4, 0.55], [0.34, 0.75], [0, 1]].map(([u, t]) => [u * slope(t), -h * t + (t === 1 ? 2 : 0)]);
    const way = [[-0.2 * a, 0], ...stop], bend = way.slice(1).map(([x, y], i) => `Q${(way[i][0] + x) / 2 + (i % 2 ? 26 : -26) * (i < 4 ? 1 : 0.2)} ${(way[i][1] + y) / 2 + 9} ${x} ${y}`).join('');
    const lamps = night ? way.slice(1).map(([x, y], i) => { const [x0, y0] = way[i], cx = (x0 + x) / 2 + (i % 2 ? 26 : -26) * (i < 4 ? 1 : 0.2), cy = (y0 + y) / 2 + 9, n = [13, 14, 9, 7, 6][i]; return many(n, j => { const t = (j + 0.5) / n, px = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * cx + t * t * x, py = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t * t * y; return dot(px, py, 4.6, 'on').replace('/>', ` fill-opacity=".22" ${bare}/>`) + dot(px, py, 1.9, 'on3', bare); }); }).join('') : '';
    return path(body, 'fuji') + `<g ${bare}>${path(`M${c} ${-h + 5}${many(15, i => { const t = 1 - i / 14; return `L${slope(t)} ${-t * (h - 6)}`; })}H${a * 0.3}Q${a * 0.16} ${-h * 0.4} ${c * 0.3} ${-h * 0.62}Z`, 'fuji2')}</g>` + path(snow, 'snow') + path(body) + (night ? '' : line(`M${way[0][0]} 0${bend}`, 2.2, 'trail').replace('/>', ' stroke-dasharray="1 6"/>')) + lamps +
        stop.map(([x, y], i) => { const s = 1.12 - i * 0.05; return at(x, y, line('M0 0V-31', 2.2) + (night ? halo(9, -23, 18, 'glow', 0.2) : '') + path('M0 -31H26L21 -23.500L26 -16H0Z', i === 4 ? 'sr' : 'sy', mid) + words(flags[i], 11, -23.4, 11.5, { color: i === 4 ? 'sw' : 'k' }) + dot(0, 0, 2.6, 'w', mid), 0, +s.toFixed(2)); }).join('');
}
// Búp bê daruma: mới tô một mắt, đỗ rồi mới tô mắt còn lại
export const daruma = (s = 1) => at(0, 0, path('M0 -108C36 -108 54 -80 54 -48C54 -16 33 0 0 0S-54 -16 -54 -48C-54 -80 -36 -108 0 -108Z', 'r') + path('M0 -86C26 -90 41 -76 39 -56C37 -38 22 -33 0 -33S-37 -38 -39 -56C-41 -76 -26 -90 0 -86Z', 'w') +
    line('M-32 -68C-26 -80 -13 -79 -7 -71M32 -68C26 -80 13 -79 7 -71', 5) + both(dot(18, -57, 10.5, 'w')) + dot(18, -57, 5.6, 'k', bare) + line('M-4 -51Q0 -47 4 -51M-10 -41Q0 -45 10 -41') + line('M-24 -40Q-16 -47 -10 -43M24 -40Q16 -47 10 -43', 3.4) +
    line('M-44 -25C-34 -31 -28 -21 -36 -16M44 -25C34 -31 28 -21 36 -16', 3, 'y') + words('合格', 0, -16, 19, { font: 'k', color: 'y' }), 0, s);
// Giá treo thẻ cầu nguyện 絵馬
export const emaRack = (list = ['合格', '夢', '必勝', '学', '文', '福']) => rect(-46, -62, 5, 62, 'wd2', 0, mid) + rect(41, -62, 5, 62, 'wd2', 0, mid) + path('M-56 -60L-48 -74H48L56 -60Z', 'c2') + line('M-41 -52H41M-41 -28H41', 3) + many(6, i => at(-27 + (i % 3) * 27, i < 3 ? -50 : -26, line('M0 -2V3', 1.4) + path('M-10 7L0 2L10 7V18H-10Z', i % 2 ? 'wd3' : 'straw', mid) + words(list[i], 0, 12.4, list[i].length > 1 ? 7.4 : 9, { font: 'k', color: 'r' }), i % 2 ? 4 : -3));
export const pineTree = (s = 1) => at(0, 0, path('M-6 0C-3 -16 -8 -26 -3 -42C0 -54 -1 -64 4 -76L8 -75C6 -62 7 -52 5 -42C3 -28 9 -16 6 0Z', 'wd4') + line('M-3 -30L-15 -34M5 -44L16 -48M0 -58L-10 -62', 4.4) + [[-16, -31, 16], [16, -44, 17], [-11, -58, 16], [7, -73, 16]].map(([x, y, r]) => path(`M${x - r} ${y}A${r} ${r * 0.86} 0 0 1 ${x + r} ${y}Q${x} ${y + r * 0.42} ${x - r} ${y}Z`, 'g2', mid) + line(`M${x} ${y - 1}V${y - r * 0.62}M${x - 2} ${y - 1}L${x - r * 0.55} ${y - r * 0.4}M${x + 2} ${y - 1}L${x + r * 0.55} ${y - r * 0.4}`, 1)).join(''), 0, s);

/* ───── Miyajima ───── */
export function seaTorii(s = 1) {
    const roof = 'M-128 -176Q0 -146 128 -176L122 -164Q0 -134 -122 -164Z';
    return at(0, 0, both(path('M77 -64L81 0H93L88 -64Z', 'rl') + path('M35 -64L31 0H43L46 -64Z', 'rl') + rect(29, -54, 66, 6, 'rl', 0, mid) + rect(33, -30, 63, 6, 'rl', 0, mid) + path('M50 -150C52 -100 49 -50 47 0H77C75 -50 72 -100 70 -150Z', 'rl') + path('M73 -68L82 -73L92 -68L90 -62H75ZM32 -68L41 -73L50 -68L48 -62H33Z', 'thatch', mid)) +
        rect(-88, -118, 176, 12, 'rl') + both(rect(75, -124, 6, 6, 'rl', 0, thin)) + path('M-114 -162Q0 -136 114 -162L108 -146Q0 -120 -108 -146Z', 'rl') + path(roof, 'thatch') + path('M-128 -176Q0 -146 128 -176L125 -181Q0 -152 -125 -181Z', 'c') + rect(-11, -142, 22, 30, 'a', 1.5) + rect(-8, -139, 16, 24, 'gold', 0, thin) + words('厳島', 0, -127, 10, { font: 'k', down: true }), 0, s);
}
// Hành lang đền trên mặt nước
export const seaShrine = (n = 4, step = 46) => { const L = n * step; return many(n + 1, i => rect(i * step - 3, -58, 6, 62, 'r', 0, mid)) + rect(-8, -14, L + 16, 7, 'wd3', 0, mid) + line(many(n * 4, i => `M${i * step / 4 + 4} -24V-14`), 1.4) + line(`M-6 -24H${L + 6}`, 3.4, 'r') + line(`M-6 -25.700H${L + 6}M-6 -22.300H${L + 6}`, 1) + many(n, i => lantern((i + 0.5) * step, -42, { s: 0.7, fill: 'lamp' })) + rect(-6, -62, L + 12, 6, 'r', 0, mid) + path(`M-24 -57Q-10 -60 0 -80H${L}Q${L + 10} -60 ${L + 24} -57Z`, 'thatch') + rect(-6, -85, L + 12, 6, 'c', 2.5, mid) + line(many(Math.round(L / 11), i => `M${i * 11 + 4} -79L${i * 11.8 + 1} -59`), 0.9); };
export const ferry = (name = '宮島') => path('M-70 -14H74L62 6Q60 9 54 9H-54Q-60 8 -62 4Z', 'w') + path('M-66 -4H69L62 6Q60 9 54 9H-54Q-60 8 -62 4Z', 'r', mid) + rect(-48, -30, 84, 16, 'w') + many(6, i => rect(-42 + i * 13, -26, 8, 7, night ? 'on' : 's2', 1, thin)) + rect(-30, -44, 46, 14, 'w') + many(3, i => rect(-24 + i * 13, -40, 9, 6, night ? 'on3' : 's2', 1, thin)) + rect(-14, -57, 13, 13, 'r', 1) + rect(-14, -53, 13, 4, 'y', 0, bare) + line('M36 -30V-46M-62 -14V-24', 1.8) + words(name, 52, -8.6, 9.5);
export const hills = (list, fill) => path(`M${list[0][0]} ${list[0][1]}${list.slice(1).map(([x, y], i) => { const [a, b] = list[i]; return `C${a + (x - a) * 0.45} ${b} ${a + (x - a) * 0.55} ${y} ${x} ${y}`; }).join('')}V200H${list[0][0]}Z`, fill);

/* ───── Yokohama ───── */
export function wheel(r = 84) {
    const c = -r - 34, tone = ['sr', 'sy', 'sg', 'sb', 'sp', 'so', 'sv', 'sy'], n = 16, spoke = many(n, i => { const a = i * 22.5 * Math.PI / 180; return `M${14 * Math.sin(a)} ${c - 14 * Math.cos(a)}L${r * Math.sin(a)} ${c - r * Math.cos(a)}`; });
    return line(`M-6 ${c}L-44 0M6 ${c}L44 0M-34 -24H34`, 6) + line(`M-6 ${c}L-44 0M6 ${c}L44 0M-34 -24H34`, 2.4, 'stone3') + (night ? dot(0, c, r + 12).replace('fill="none"', `fill="none" stroke="var(--sp)" stroke-opacity=".16" stroke-width="22"`) : '') +
        dot(0, c, r) + dot(0, c, r - 9, 'none', mid) + (night ? many(n, i => { const a = i * 22.5 * Math.PI / 180; return line(`M${14 * Math.sin(a)} ${c - 14 * Math.cos(a)}L${(r - 9) * Math.sin(a)} ${c - (r - 9) * Math.cos(a)}`, 2.4, tone[i % 8]); }) + dot(0, c, r - 26).replace('fill="none"', 'fill="none" stroke="var(--sb)" stroke-width="2" stroke-dasharray="2 6"') + dot(0, c, r - 44).replace('fill="none"', 'fill="none" stroke="var(--sy)" stroke-width="2" stroke-dasharray="2 6"') : line(spoke, 1.2, 'c') + dot(0, c, r - 26, 'none', 'stroke-width="1.1"')) +
        many(n, i => { const a = i * 22.5 * Math.PI / 180, x = (r + 1) * Math.sin(a), y = c - (r + 1) * Math.cos(a); return at(x, y, rect(-6, -3, 12, 11, tone[i % 8], 3.5, mid) + rect(-3.6, 0, 7.2, 4, 'w', 1, bare)); }) + dot(0, c, 14, 'w') + rect(-10, c - 5, 20, 10, 'k', 1.5, bare) + words('10:25', 0, c, 6.4, { color: 'sy' }) + rect(-52, -8, 104, 8, 'stone2', 1.5);
}
// Tháp Landmark thon dần từng nấc
export const landmark = (h = 235) => { const s = h / 235, d = 'M-34 0V-150L-30 -156V-186L-25 -192V-222L-21 -227V-235H21V-227L25 -222V-192L30 -186V-156L34 -150V0Z'; return at(0, 0, path(d, 'cream') + rect(-34, -150, 9, 150, 'shade', 0, bare) + line('M-10 -232V0M10 -232V0', 1.1) + windows(-6, -224, 1, 14, 12, 4.4, 1, 15.6, { seed: 5 }) + [-1, 1].map(side => windows(side < 0 ? -20 : 14, -222, 1, 2, 6, 4.4, 1, 14, { seed: 4 + side }) + windows(side < 0 ? -25 : 14, -188, 1, 2, 11, 4.4, 1, 15.6, { seed: 7 + side }) + windows(side < 0 ? -29 : 14, -145, 1, 9, 15, 4.4, 1, 15.6, { seed: 3 + side })).join('') + path(d) + rect(-19, -243, 38, 8, 'stone2', 0, mid) + (night ? dot(-15, -246, 2, 'sr', bare) + dot(15, -246, 2, 'sr', bare) : ''), 0, s); };
export const waveTower = (w, h, wall = 'ice', seed = 1) => { const p = w / 2, d = `M${-p} 0V${-h + 22}Q${-p + 4} ${-h} ${p - 6} ${-h}Q${p} ${-h} ${p} ${-h + 8}V0Z`; return path(d, wall) + windows(-p + 6, -h + 28, Math.round((w - 10) / 11), Math.round((h - 36) / 13), 6.5, 6.5, 11, 13, { seed }) + path(d); };
export const sail = (h = 120) => { const d = `M-34 0C-30 ${-h * 0.5} -8 ${-h * 0.86} 34 ${-h}V0Z`; return path(d, 'w') + `<clipPath id="sail"><path d="${d}"/></clipPath><g clip-path="url(#sail)">${windows(-26, -h + 14, 6, 9, 6, 5, 10, 11.5, { seed: 12, share: 0.65 })}</g>` + path(d); };
export const redBrick = (n = 5) => { const L = n * 34; return path(`M${-L / 2 - 6} -58L${-L / 2 + 10} -74H${L / 2 - 10}L${L / 2 + 6} -58Z`, 'c2') + rect(-L / 2, -58, L, 58, 'brick') + line(`M${-L / 2} -31H${L / 2}M${-L / 2} -50H${L / 2}`, 1.3) + many(n, i => { const x = -L / 2 + 17 + i * 34; return path(`M${x - 8} -34V-42A8 8 0 0 1 ${x + 8} -42V-34Z`, night ? 'on' : 's2', mid) + line(`M${x} -50V-34`, 1.1) + (i % 2 ? path(`M${x - 9} 0V-17A9 9 0 0 1 ${x + 9} -17V0Z`, night ? 'on2' : 'wd4', mid) + line(`M${x} -26V0`, 1.1) : path(`M${x - 8} -7V-18A8 8 0 0 1 ${x + 8} -18V-7Z`, night ? 'on' : 's2', mid) + line(`M${x} -26V-7`, 1.1)); }) + rect(-L / 2, -58, L, 58) + rect(-11, -88, 22, 16, 'brick', 0, mid) + path('M-14 -88L0 -98L14 -88Z', 'c2', mid); };
export const bayBridge = (w = 420) => { const a = w * 0.27, tower = x => path(`M${x - 11} 0L${x - 6} -132H${x + 6}L${x + 11} 0H${x + 5}L${x + 2.5} -40H${x - 2.5}L${x - 5} 0Z`, 'rail') + rect(x - 7, -96, 14, 5, 'rail', 0, mid); return line(many(9, i => { const d = (i + 1) * w * 0.026; return `M${-a} -128L${-a - d} -46M${-a} -128L${-a + d} -46M${a} -128L${a - d} -46M${a} -128L${a + d} -46`; }), 1.1, 'c2') + tower(-a) + tower(a) + rect(-w / 2, -48, w, 8, 'rail') + (night ? many(15, i => dot(-w / 2 + 14 + i * (w - 28) / 14, -51, 2, 'on', bare)) + dot(-a, -135, 2.4, 'sr', bare) + dot(a, -135, 2.4, 'sr', bare) : ''); };
export const liner = (s = 1) => at(0, 0, path('M-104 -20H112L92 8Q88 13 80 13H-84Q-94 12 -97 4Z', 'w') + path('M-101 -8H104L92 8Q88 13 80 13H-84Q-94 12 -97 4Z', 'a', mid) + path('M-84 -20V-38H78L90 -20Z', 'w') + path('M-70 -38V-54H52L64 -38Z', 'w') + many(13, i => dot(-88 + i * 14, -14, 2.4, night ? 'on' : 's2', thin)) + many(11, i => rect(-78 + i * 14, -33, 8.5, 7, night ? ['on', 'on3', 'on2'][i % 3] : 's2', 1, thin)) + many(8, i => rect(-64 + i * 14, -49, 8.5, 6, night ? ['on3', 'on', 'on'][i % 3] : 's2', 1, thin)) + path('M-30 -54L-26 -78H-4L-8 -54Z', 'r') + path('M-27.500 -69L-26 -78H-4L-5.500 -69Z', 'a', mid) + line('M34 -54V-76M34 -72L72 -38', 1.4), 0, s);
export const lighthouse = () => path('M-13 0L-8 -66H8L13 0Z', 'w') + path('M-11.800 -14L-10.600 -30H10.600L11.800 -14ZM-9.500 -44L-8.400 -58H8.400L9.500 -44Z', 'r', bare) + path('M-13 0L-8 -66H8L13 0Z') + rect(-12, -70, 24, 5, 'c2', 1, mid) + rect(-7, -84, 14, 14, night ? 'on3' : 's2', 0, mid) + path('M-10 -84Q0 -98 10 -84Z', 'r') + lit(path('M7 -80L190 -112V-58L7 -74Z', 'on3', bare).replace('/>', ' fill-opacity=".16"/>') + dot(0, -77, 16, 'on3', bare).replace('/>', ' fill-opacity=".25"/>'));

/* ───── Phố lễ hội ───── */
export const yagura = () => { const cloth = (y, w, h) => many(8, i => rect(-w / 2 + i * w / 8, y, w / 8, h, i % 2 ? 'w' : 'r', 0, bare)) + rect(-w / 2, y, w, h); return line('M-34 0L-28 -96M34 0L28 -96M-30 -30L28 -66M30 -30L-28 -66', 6.4) + line('M-34 0L-28 -96M34 0L28 -96M-30 -30L28 -66M30 -30L-28 -66', 3, 'wd') + cloth(-34, 72, 30) + rect(-44, -102, 88, 7, 'wd3') + cloth(-98, 82, 20) + rect(-33, -146, 5, 46, 'wd', 0, mid) + rect(28, -146, 5, 46, 'wd', 0, mid) + at(0, -116, dot(0, 0, 13, 'r') + dot(0, 0, 9.5, 'paper') + path('M0 0A4.700 4.700 0 0 1 0 -9.500M0 0', 'none', thin) + dot(0, 0, 3.4, 'k', bare)) + at(0, -145, eaves(104, 22, 34, { color: 'r', under: 'wd2', lift: 8, tiles: 9 })) + dot(0, -170, 4, 'y'); };
export const firework = (x, y, r, a, b) => lit(`<g>${dot(x, y, r * 0.9, a, bare).replace('/>', ' fill-opacity=".1"/>')}${at(x, y, ring(18, line(`M0 ${-r * 0.42}V${-r * 0.82}`, 2.2, a) + dot(0, -r, 2, a, bare)) + ring(12, line(`M0 ${-r * 0.2}V${-r * 0.44}`, 2, b) + dot(0, -r * 0.6, 1.7, b, bare), 15) + dot(0, 0, 3, 'on3', bare))}</g>`);
export const goldfishBag = () => line('M0 -20L-4 -8M0 -20L4 -8', 1.4) + path('M-4 -8H4C14 -4 13 14 0 14S-14 -4 -4 -8Z', 'sea3', mid) + path('M-5 4C-2 0 3 0 6 3L10 0V7L6 4C3 8 -2 8 -5 4Z', 'r', thin);

/* ───── Làng Shirakawa ───── */
// Nhà mái tranh chắp tay 合掌造り nhìn từ đầu hồi, mái phủ tuyết
export function gassho({ w = 148, h = 142, snow = true, seed = 1 } = {}) {
    const a = w / 2, b = a * 0.8, wall = 34, out = `M${-a - 6} ${-wall + 6}L-7 ${-h}Q0 ${-h - 7} 7 ${-h}L${a + 6} ${-wall + 6}L${a - 9} ${-wall - 2}L0 ${-h + 26}L${9 - a} ${-wall - 2}Z`;
    const lamp = i => night ? ['on', 'on2', 'on'][(seed + i) % 3] : 'paper', pane = (x, y, pw, ph, i) => rect(x - pw / 2, y, pw, ph, lamp(i), 0, mid) + line(`M${x} ${y}v${ph}M${x - pw / 2} ${y + ph / 2}h${pw}`, 1);
    return path(`M${-b} ${-wall}L0 ${-h + 20}L${b} ${-wall}Z`, 'wd2') + line(`M${-b * 0.72} -58H${b * 0.72}M${-b * 0.45} -84H${b * 0.45}`, 3) + line(many(7, i => { const x = -b * 0.75 + i * b * 0.25; return `M${x} ${-wall}V${-wall - (1 - Math.abs(x) / b) * (h - 20 - wall) + 8}`; }), 1) + pane(0, -76 - h * 0.13, 15, 14, 0) + pane(-15, -78, 17, 15, 1) + pane(15, -78, 17, 15, 2) + pane(-30, -54, 19, 15, 3) + pane(0, -54, 22, 15, 4) + pane(30, -54, 19, 15, 5) +
        rect(-b, -wall, 2 * b, wall, 'wd') + many(4, i => pane(-b + 13 + i * 17, -26, 15, 20, 6 + i)) + rect(b - 34, -28, 26, 28, night ? 'on2' : 'wd4', 0, mid) + line(`M${b - 21} -28V0`, 1.2) + path(`M${-b - 12} ${-wall + 7}L${-b + 4} ${-wall - 5}H${b - 4}L${b + 12} ${-wall + 7}Z`, 'thatch') + (snow ? path(`M${-b - 12} ${-wall + 5}L${-b + 4} ${-wall - 8}H${b - 4}L${b + 12} ${-wall + 5}Q${b} ${-wall + 1} ${b - 14} ${-wall + 3}T${b - 44} ${-wall + 1}T${-b + 30} ${-wall + 3}T${-b - 12} ${-wall + 5}Z`, 'snow', mid) : '') +
        path(out, 'thatch') + line(many(11, i => { const t = (i + 1) / 12; return `M${-7 - (a - 1) * t} ${-h + (h - wall + 6) * t}l11 7M${7 + (a - 1) * t} ${-h + (h - wall + 6) * t}l-11 7`; }), 1.1) +
        (snow ? path(`M${-a - 9} ${-wall + 4}L-9 ${-h - 4}Q0 ${-h - 13} 9 ${-h - 4}L${a + 9} ${-wall + 4}Q${a + 2} ${-wall + 5} ${a - 3} ${-wall - 4}Q${a * 0.78} ${-wall - 8} ${a * 0.7} ${-wall - 22}Q${a * 0.5} ${-wall - 34} ${a * 0.42} ${-wall - 48}Q${a * 0.2} ${-h + 34} 0 ${-h + 12}Q${-a * 0.2} ${-h + 34} ${-a * 0.42} ${-wall - 48}Q${-a * 0.5} ${-wall - 34} ${-a * 0.7} ${-wall - 22}Q${-a * 0.78} ${-wall - 8} ${3 - a} ${-wall - 4}Q${-a - 2} ${-wall + 5} ${-a - 9} ${-wall + 4}Z`, 'snow') : '');
}
export const cedar = (h = 90, snow = true) => rect(-3.5, -14, 7, 14, 'wd4', 0, mid) + [[0.14, 0.3], [0.38, 0.235], [0.6, 0.17]].map(([t, half], i) => { const y = -h * t - 4, a = h * half, top = y - h * 0.38; return path(`M${-a} ${y}Q${-a * 0.35} ${y - h * 0.12} 0 ${top}Q${a * 0.35} ${y - h * 0.12} ${a} ${y}Q${a * 0.5} ${y + 6} 0 ${y + 3}T${-a} ${y}Z`, i % 2 ? 'g' : 'g2') + (snow ? path(`M${-a * 0.62} ${y - h * 0.08}Q${-a * 0.25} ${y - h * 0.17} 0 ${top}Q${a * 0.25} ${y - h * 0.17} ${a * 0.62} ${y - h * 0.08}Q${a * 0.4} ${y - h * 0.05} ${a * 0.25} ${y - h * 0.1}T${-a * 0.2} ${y - h * 0.08}T${-a * 0.62} ${y - h * 0.08}Z`, 'snow', mid) : ''); }).join('');
export const waterMill = () => { const r = 26; return at(0, -r - 2, ring(8, line(`M0 0V${-r}`, 5) + line(`M0 0V${-r}`, 2, 'wd3') + rect(-7, -r - 4, 14, 5, 'wd', 0, mid)) + dot(0, 0, r, 'none', 'stroke-width="6"') + `<circle r="${r}" stroke="var(--wd3)" stroke-width="2.600"/>` + dot(0, 0, 5, 'wd')); };
export const gull = (s = 1) => at(0, 0, path('M-17 -5Q-9 -12 -1 -2Q8 -12 17 -8Q8 -5 3 2Q-1 6 -5 2Q-9 -4 -17 -5Z', 'w', mid) + dot(4, -1, 0.9, 'k', bare), 0, s);

/* ───── Hội An: đầu cầu phía Việt Nam của trang Dịch thuật ───── */
// Đèn lồng lụa, mỗi chiếc một dáng
export const silk = (x, y, s = 1, color = 'sr', shape = 0) => at(x, y, halo(0, 0, 26, color, 0.16) + line('M0 -22V-13', 1.6) + path(['M-5 -13C-20 -10 -20 10 -5 13H5C20 10 20 -10 5 -13Z', 'M-5 -14C-10 -12 -18 -4 -16 3C-14 10 -7 11 -5 14H5C7 11 14 10 16 3C18 -4 10 -12 5 -14Z', 'M-4 -15L-16 0L-4 15H4L16 0L4 -15Z'][shape], color) + line(['M-1.500 -13C-8 -8 -8 8 -1.500 13M1.500 -13C8 -8 8 8 1.500 13', 'M-1.500 -14C-7 -6 -7 6 -1.500 14M1.500 -14C7 -6 7 6 1.500 14', 'M-1 -15L-6 0L-1 15M1 -15L6 0L1 15M-16 0H16'][shape], 1) + rect(-5.5, -15.5, 11, 3.2, 'k', 1, bare) + rect(-5, 12.6, 10, 3, 'k', 1, bare) + line('M0 15V25M-2.500 16L-3.500 23M2.500 16L3.500 23', 1.6, 'gold'), 0, s);
export const oldHouse = ({ w = 100, h = 84, door = 'g2', seed = 0, vine = true } = {}) => { const p = w / 2, tone = ['sr', 'sy', 'sp', 'sb', 'sg', 'so'], win = x => rect(x - 9, -h + 12, 18, 22, night ? 'on' : 'wd4', 0, mid) + rect(x - 15, -h + 11, 6.500, 24, door, 0, thin) + rect(x + 8.500, -h + 11, 6.500, 24, door, 0, thin);
    return rect(-p, -h, w, h, 'hoian') + rect(-p, -h, w, 6, 'hoian2', 0, bare) + win(-w * 0.26) + win(w * 0.26) + line(`M${-p} -45H${p}`, 1.4) + rect(-p + 9, -35, w - 18, 35, night ? 'on2' : 'wd4') + line(many(5, i => `M${-p + 9 + (i + 1) * (w - 18) / 6} -35V0`), 1.4) + rect(-p + 9, -35, (w - 18) / 3, 35, door, 0, mid) + rect(p - 9 - (w - 18) / 3, -35, (w - 18) / 3, 35, door, 0, mid) +
        at(0, -h + 1, tiles(w, 21, { color: 'tile' })) + many(3, i => silk(-w * 0.32 + i * w * 0.32, -29, 0.58, tone[(seed + i * 2) % 6], (seed + i) % 3)) + (vine ? puff([[-p + 4, -h - 3, 8], [-p + 16, -h - 8, 9], [-p - 4, -h + 9, 7], [-p - 2, -h + 22, 5.500]], 'p3', 1.6) + dot(-p + 13, -h - 11, 3, 'p2', bare) + dot(-p - 5, -h + 7, 2.400, 'p2', bare) : ''); };
// Chùa Cầu, còn gọi là cầu Nhật Bản
export function japanBridge(w = 250) {
    const p = w / 2, wing = p * 0.94;
    return path(`M${-p} 22V-26H${p}V22H${p - 26}Q${p - 28} -8 ${p * 0.52} -8T${p * 0.26} 22H${p * 0.18}Q${p * 0.16} -10 0 -10T${-p * 0.18} 22H${-p * 0.26}Q${-p * 0.28} -8 ${-p * 0.52} -8T${26 - p} 22Z`, 'stone') + line(`M${-p} -19H${p}`, 1.3) + rect(-wing, -62, wing * 2, 36, 'brick') + rect(-wing, -36, wing * 2, 10, 'wd2', 0, mid) +
        many(9, i => { const x = -wing + 12 + i * (wing * 2 - 24) / 8; return i === 4 ? '' : rect(x - 6.500, -57, 13, 17, night ? 'on' : 'wd4', 1, mid) + line(`M${x} -57V-40`, 1.1); }) + rect(-20, -76, 40, 50, 'brick') + path('M-11 -26V-46Q-11 -56 0 -56T11 -46V-26Z', night ? 'on2' : 'wd4', mid) + sign(0, -65, 26, 9, '', { fill: 'gold', dim: true }) +
        both(path(`M18 -60L26 -78H${wing - 14}Q${wing - 2} -76 ${wing + 14} -66L${wing + 8} -59Z`, 'tile') + line(many(8, i => `M${32 + i * (wing - 36) / 8} -77L${30 + i * (wing - 22) / 8} -61`), 1) + path(`M24 -78H${wing - 14}Q${wing - 4} -82 ${wing + 2} -90Q${wing + 1} -78 ${wing + 14} -66Q${wing} -74 ${wing - 14} -74H24Z`, 'c', thin)) +
        path('M-34 -72Q-22 -78 -16 -94H16Q22 -78 34 -72Z', 'tile') + line('M-12 -93L-20 -73M-4 -93L-7 -73M4 -93L7 -73M12 -93L20 -73', 1) + path('M-22 -100Q-16 -94 -12 -94H12Q16 -94 22 -100Q18 -90 12 -90H-12Q-18 -90 -22 -100Z', 'c', thin) + both(silk(p * 0.36, -50, 0.62, 'sy', 0) + silk(p * 0.7, -50, 0.62, 'sr', 1));
}
export const lilyBoat = (tone = 'sr') => path('M-30 -8Q0 2 30 -8Q22 8 0 8T-30 -8Z', 'wd2') + silk(-12, -20, 0.55, tone, 0) + silk(8, -20, 0.55, 'sy', 1);
// Cờ dọc の ぼ り ở phố hội
export const banner = (text, fill = 'r', h = 78) => line(`M0 0V${-h}`, 2.6) + line(`M0 ${-h + 3}H18`, 2) + path(`M2 ${-h + 5}H18V${-h + 5 + text.length * 13 + 8}Q10 ${-h + 9 + text.length * 13 + 6} 2 ${-h + 5 + text.length * 13 + 8}Z`, fill, mid) + words(text, 10, -h + 9 + text.length * 6.5, 11.5, { font: 'k', color: ['r', 'a', 'b', 'g2'].includes(fill) ? 'sw' : 'k', down: true });
// Thẻ học kẹp trên dây
export const cardLine = (x0, x1, y, list) => { const n = list.length, sag = t => y + 40 * t * (1 - t); return line(`M${x0} ${y}Q${(x0 + x1) / 2} ${y + 20} ${x1} ${y}`, 1.8) + list.map(([text, fill], i) => { const t = (i + 0.7) / (n + 0.4), x = x0 + (x1 - x0) * t; return at(x, sag(t), rect(-13, 2, 26, 35, fill, 2.5) + rect(-9.500, 5.500, 19, 28, 'none', 1.5, 'stroke-width="1"') + words(text, 0, 19.500, 16, { font: 'k', color: fill === 'a' || fill === 'r' ? 'sw' : 'k' }) + rect(-2.200, -3, 4.400, 9, 'wd3', 1, thin), (i % 3 - 1) * 3); }).join(''); };
export const tea = () => line('M0 0V-86', 4.6) + line('M0 0V-86', 1.6, 'wd3') + path('M-46 -72Q-40 -96 0 -102Q40 -96 46 -72Q34 -77 23 -72Q12 -77 0 -72Q-12 -77 -23 -72Q-34 -77 -46 -72Z', 'rl') + line('M0 -102Q-18 -92 -23 -72M0 -102V-72M0 -102Q18 -92 23 -72', 1.2) + rect(-40, -20, 72, 6, 'rl2') + line('M-34 -14V0M26 -14V0', 3) + oval(-14, -22, 7, 2.4, 'w', mid) + path('M-18 -27H-10L-11.500 -22H-16.500Z', 'g3', thin);

// Thuyền buồm nhỏ
export const sail2 = () => path('M-26 -8H28L20 4H-18Z', 'wd') + line('M0 -8V-56', 2.4) + path('M3 -54Q26 -34 24 -13H3Z', 'w', mid) + path('M-3 -46Q-20 -30 -21 -13H-3Z', 'r', mid);
