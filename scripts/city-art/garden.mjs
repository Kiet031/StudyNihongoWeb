// Đồ vật của hai cảnh vườn: công viên hoa anh đào (Trang chủ) và rừng phong (Thẻ ghi nhớ). Cây cối nằm ở trees.mjs.
// Gốc tọa độ của mỗi hình là chỗ chạm đất: y = 0 là mặt đất, đi lên là y âm, x = 0 là giữa hình.
import { at, bare, both, dot, halo, line, lit, many, mid, night, oval, path, rect, thin } from './kit.mjs';
import { lantern } from './places.mjs';

const f1 = n => +n.toFixed(1);

// Hoa năm cánh nhỏ
const bloom = (x, y, r, color = 'ba', heart = 'bh') => many(5, i => { const a = i * 72 * Math.PI / 180; return dot(f1(x + Math.sin(a) * r * 0.6), f1(y - Math.cos(a) * r * 0.6), f1(r * 0.52), color, bare); }) + dot(x, y, f1(r * 0.26), heart, bare);

/* ───── Đèn ───── */
// Đèn giấy đặt đất 行灯, đứng thành hàng dọc lối đi
const andon = fill => halo(0, -17, 26, 'glow', 0.18) + rect(-9, -3, 18, 4, 'wd4', 1, mid) + rect(-7.5, -29, 15, 26, fill, 1.5, mid) + line('M-7.500 -20H7.500M-7.500 -11H7.500M0 -29V-3', 0.9) + path('M-10 -29H10L7 -34H-7Z', 'wd4', mid);
// Đèn lục giác trên cọc 雪洞, đèn của mùa hoa
export const bonbori = (h = 62) => halo(0, -h, 34, 'glow', 0.18) + line(`M0 0V${-h + 12}`, 5) + line(`M0 0V${-h + 12}`, 1.8, 'wd3') + rect(-6, -3, 12, 4, 'wd4', 1, mid) + path(`M-7 ${-h + 13}L-12 ${-h - 9}H12L7 ${-h + 13}Z`, 'bon') + path(`M-3.500 ${-h + 13}L-5 ${-h - 9}M3.500 ${-h + 13}L5 ${-h - 9}`, 'none', 'stroke-width=".9"') +
    path(`M-15 ${-h - 9}H15L6 ${-h - 17}H-6Z`, 'wd4', mid) + rect(-8.5, -h + 12, 17, 3.6, 'wd4', 1, mid) + dot(0, -h - 19, 2.4, 'wd4', mid) + bloom(0, -h + 2, 5, night ? 'bf' : 'bd');

/* ───── Nước và cầu ───── */
// Cầu vồng đỏ 太鼓橋: rộng w, vồng lên rise
export function archBridge({ w = 230, rise = 40 } = {}) {
    const a = w / 2, y = (x, lift = 0) => f1(-rise * (1 - (x / a) ** 2) - lift), arc = (lift, k = 1) => { const p = a * k; return `M${f1(-p)} ${y(p, lift)}Q0 ${f1(2 * y(0, lift) - y(p, lift))} ${f1(p)} ${y(p, lift)}`; };
    const n = Math.round(w / 30), posts = Array.from({ length: n + 1 }, (_, i) => -a + 5 + i * (w - 10) / n);
    return both(path(`M${f1(a * 0.42)} ${y(a * 0.42)}L${f1(a * 0.46)} 12H${f1(a * 0.46 + 7)}L${f1(a * 0.42 + 6)} ${y(a * 0.42)}Z`, 'rl2', mid)) + line(`M${f1(-a * 0.44)} ${f1(-rise * 0.36)}H${f1(a * 0.44)}`, 5.4) + line(`M${f1(-a * 0.44)} ${f1(-rise * 0.36)}H${f1(a * 0.44)}`, 2, 'rl2') +
        line(arc(20), 7) + line(arc(20), 3, 'rl') + line(arc(12), 4.6) + line(arc(12), 1.6, 'rl') + posts.map(x => rect(f1(x - 2.2), f1(+y(x) - 24), 4.4, 25, 'rl', 0, mid) + path(`M${f1(x - 3)} ${f1(+y(x) - 24)}Q${f1(x - 3)} ${f1(+y(x) - 30)} ${f1(x)} ${f1(+y(x) - 32)}Q${f1(x + 3)} ${f1(+y(x) - 30)} ${f1(x + 3)} ${f1(+y(x) - 24)}Z`, 'gold', 'stroke-width="1.2"')).join('') +
        lit(posts.map((x, i) => i % 2 ? '' : halo(f1(x), f1(+y(x) - 29), 17, 'glow', 0.24) + dot(f1(x), f1(+y(x) - 29), 3.6, 'on3', thin)).join('')) + line(arc(-1), 11) + line(arc(-1), 7, 'rl') + line(arc(-3.4), 1.8, 'rl2') + line(Array.from({ length: Math.round(w / 9) }, (_, i) => { const x = -a + 5 + i * 9; return `M${f1(x)} ${f1(+y(x) - 1.500)}v3.500`; }).join(''), 0.9);
}
// Thuyền thiên nga đạp nước trong hồ công viên
export const swan = (s = 1) => at(0, 0, halo(-5, -27, 30, 'glow', 0.2) + path('M-15 -33H4V-14H-15Z', 'cabin', bare) + path('M-26 -12Q-30 -22 -20 -20Q-6 -16 8 -16Q14 -17 15 -26Q15 -36 9 -40Q3 -44 5 -51Q8 -59 17 -57Q25 -55 24 -46Q23 -40 25 -32Q28 -20 24 -9Q21 3 6 4H-14Q-24 3 -26 -12Z', 'w') + path('M-24 -14Q-14 -10 -4 -14Q-8 -4 -18 -4Q-24 -7 -24 -14Z', 'swan', thin) + path('M24 -52L34 -48L24 -45Z', 'o', thin) + dot(18, -51, 1.8, 'k', bare) + oval(14, -46.5, 2.4, 1.5, 'bd', bare) +
    line('M-15 -20V-36M4 -17V-36', 2) + path('M-20 -36Q-6 -44 9 -36L8 -33H-19Z', 'bon', mid), 0, s);

/* ───── Chỗ ngồi ngắm hoa, không có người ───── */
// Bạt trải dưới gốc cây với hộp cơm, xiên dango ba màu và ấm trà
export const picnic = () => path('M-58 0L-44 -20H50L62 0Z', 'r') + path('M-51 -3L-40 -17H46L55 -3Z', 'none', 'stroke-width="1.1"') +
    rect(-30, -21, 30, 11, 'k', 1.5, mid) + rect(-28, -30, 26, 10, 'wd4', 1.5, mid) + path('M-26 -30Q-24 -37 -20 -37T-14 -30Z', 'w', thin) + rect(-22.5, -33, 5, 3, 'k', 0, bare) + dot(-9, -32, 3.4, 'y', thin) + dot(-4.500, -31, 2.4, 'g', thin) + line('M-28 -25H-2', 1, 'gold') +
    oval(19, -9, 14, 4.4, 'w', mid) + [[12, -12], [20, -14]].map(([x, y]) => at(x, y, line('M0 6V-12', 1.6, 'wd3') + dot(0, 0, 3.3, 'g3', thin) + dot(0, -5.500, 3.3, 'w', thin) + dot(0, -11, 3.3, 'bd', thin), 24)).join('') +
    path('M36 -7Q34 -17 42 -17T48 -7Z', 'g2', mid) + line('M48 -12L53 -15M38 -18Q42 -24 46 -18', 1.4);
// Ghế gỗ công viên
export const bench = () => line('M-26 0V-13M26 0V-13', 5) + line('M-26 0V-13M26 0V-13', 1.8, 'c2') + rect(-34, -16, 68, 5, 'wd3', 1.5, mid) + rect(-34, -29, 68, 5, 'wd3', 1.5, mid) + rect(-34, -36, 68, 5, 'wd3', 1.5, mid) + line('M-28 -36V-16M28 -36V-16', 2);

/* ───── Ghép cảnh ───── */
// Vẽ một lần, dùng lại nhiều nơi trong cùng cảnh cho tệp nhẹ: gọi def ở đầu cảnh rồi đặt bằng put(x, y, cỡ, lật)
export const stamp = (id, body) => ({ def: `<defs><g id="${id}">${body}</g></defs>`, put: (x, y, s = 1, turned = false) => `<use href="#${id}" transform="translate(${x} ${y}) scale(${turned ? -s : s} ${s})"/>` });
// Cánh hoa rơi: [x, y, cỡ, góc]
export const petals = (list, fill = 'bl') => list.map(([x, y, r = 6, turn = 0]) => at(x, y, path(`M0 ${r}C${f1(-r * 0.85)} ${f1(r * 0.4)} ${f1(-r * 0.8)} ${f1(-r * 0.6)} ${f1(-r * 0.2)} ${-r}L0 ${f1(-r * 0.72)}L${f1(r * 0.2)} ${-r}C${f1(r * 0.8)} ${f1(-r * 0.6)} ${f1(r * 0.85)} ${f1(r * 0.4)} 0 ${r}Z`, fill, thin), turn)).join('');
// Cánh hoa, lá rụng nổi trên mặt nước
export const adrift = (list, fill) => `<g ${bare}>${list.map(([x, y, r = 3]) => oval(x, y, r, f1(r * 0.45), fill)).join('')}</g>`;
// Dây đèn lồng nhỏ giăng giữa các cọc bên bờ xa
export const festoon = (x0, x1, base, h, spans, { per = 4, s = 0.42, pool = 0 } = {}) => { const step = (x1 - x0) / spans;
    return many(spans + 1, i => line(`M${f1(x0 + i * step)} ${base}V${base - h}`, 3.4) + line(`M${f1(x0 + i * step)} ${base}V${base - h}`, 1, 'wd3')) + many(spans, i => { const a = x0 + i * step, sag = 7; return line(`M${f1(a)} ${base - h + 1}Q${f1(a + step / 2)} ${base - h + 1 + sag * 2} ${f1(a + step)} ${base - h + 1}`, 1.1) +
        many(per, k => { const t = (k + 0.5) / per, x = f1(a + step * t), y = f1(base - h + 1 + 4 * sag * t * (1 - t) + 6.5 * s / 0.42); return halo(x, y, 12, (i + k) % 2 ? 'glow' : 'lampr', 0.15) + `<g transform="translate(${x} ${y})">${path(`M-3 -5C-6 -3 -6 3 -3 5H3C6 3 6 -3 3 -5Z`, (i + k) % 2 ? 'lamp' : 'lampr', 'stroke-width="1.2"')}</g>` + (pool ? lit(`<g ${bare} fill="var(--${(i + k) % 2 ? 'glow' : 'lampr'})">${many(4, j => `<rect x="${f1(x - 5 + j * 0.8 + (j % 2 ? 2 : -2))}" y="${pool + j * 6}" width="${f1(10 - j * 1.6)}" height="2.4" rx="1.2" fill-opacity="${f1(8 - j * 1.6) / 10}"/>`)}</g>`) : ''); }); }); };
// Mảng cỏ sáng lên dưới chân đèn: hai màu cỏ phẳng, không phủ màu trong suốt nên không bị đục
export const pools = (list, outer = 'lawnl', inner = 'lawnh') => lit(`<g ${bare}>${list.map(([x, y, rx]) => oval(x, y, rx, f1(rx * 0.2), outer)).join('')}${list.map(([x, y, rx]) => oval(x, y, f1(rx * 0.58), f1(rx * 0.11), inner)).join('')}</g>`);
// Đèn lồng treo dưới cành: [x, y, cỡ, màu], y là đáy cành nơi buộc dây
export const hung = list => list.map(([x, y, k, fill = 'lamp'], i) => line(`M${x} ${y}v${f1(12 + i % 3 * 4)}`, 1.2) + lantern(x, f1(y + 12 + i % 3 * 4 + 15 * k), { s: k, fill, strong: 0.2 })).join('');
// Hàng đèn giấy dọc lối đi, gần thì to, xa thì nhỏ: [x, y, cỡ]
export const lanes = (list, soil = ['mossl', 'mossh']) => pools(list.map(([x, y, k]) => [x, y, 34 * k]), ...soil) + list.map(([x, y, k], i) => at(x, y, andon(i % 3 === 1 ? 'lampr' : 'lamp'), 0, k)).join('');
