// Bộ nét chung của tranh phố Nhật (scripts/build-city-art.mjs): hình phẳng, viền mực 2px như phần còn lại của web.
// Mỗi cảnh vẽ hai lần: night = false là ban ngày, night = true là lúc phố lên đèn. Màu ghi bằng tên trong INKS.
import { readFileSync } from 'node:fs';

// Nét chữ trên biển hiệu, chuyển sẵn thành đường vẽ để máy nào cũng ra đúng một kiểu chữ: "chữ": [bề rộng, đường vẽ] trong ô cao 100.
// r lấy từ phông RocknRoll One, k lấy từ phông Kaisei Tokumin ExtraBold, cả hai theo giấy phép trong OFL-glyphs.txt.
const GLYPHS = JSON.parse(readFileSync(new URL('glyphs.json', import.meta.url), 'utf8'));

export let night = false;
export const setNight = value => { night = value; };
export const pick = (day, dark) => night ? dark : day;
export const lit = body => night ? body : '';   // chỉ có khi lên đèn
export const sunny = body => night ? '' : body;

/* ───── Màu: [ban ngày, ban đêm]. Thiếu màu đêm thì tự nhuộm chàm ───── */
const INKS = {
    k: ['#1f2a44', '#0b1029'], w: ['#ffffff', '#c6ccf2'], paper: ['#fffaf0', '#e6dfee'],
    p: ['#f7a8bd', '#c577a8'], p2: ['#fde0e8', '#e3a9c8'], p3: ['#ee8aa6', '#a75c92'],
    y: ['#ffd95c', '#e0b667'], o: ['#f2a05c', '#cc7d5f'], r: ['#dd5a4a', '#c8495a'], r2: ['#b8402f', '#8f3354'],
    g: ['#5fae7d', '#2f7478'], g2: ['#2f7a56', '#1f5464'], g3: ['#a8d8a6', '#5c9f96'], g4: ['#cfe8b8', '#79b09c'],
    b: ['#8e9ae6', '#5d69c6'], b2: ['#c6cdf8', '#8f99e0'], a: ['#303967', '#28306e'], c: ['#4b557d', '#2a3168'], c2: ['#66729e', '#363f80'],
    s: ['#bfe0f5', '#4364a6'], s2: ['#8cc6ea', '#345493'], s3: ['#e3f2fb', '#6480bd'],
    wd: ['#cf9462', '#84586b'], wd2: ['#a86f45', '#654560'], wd3: ['#e3b487', '#ab7c7e'], wd4: ['#7d5236', '#432f50'],
    stone: ['#d9dbe6', '#6a75b0'], stone2: ['#b9bfd3', '#525c98'], stone3: ['#eceef5', '#838dc4'],
    // tường nhà
    cream: ['#fff0d2', '#4a4a86'], ice: ['#dcebfb', '#3b4a88'], rose: ['#fbd0d6', '#574583'], coral: ['#f3ab92', '#633f74'], mint: ['#bfe5d6', '#35577f'], lilac: ['#d3d6f8', '#414889'], brick: ['#cf7460', '#5c3260'],
    // kính: ban ngày cùng màu trời, ban đêm nhà có người thì sáng
    gl: ['#a9d3ec', '#1c2452'], on: ['#a9d3ec', '#ffd86b'], on2: ['#a9d3ec', '#ffb45e'], on3: ['#a9d3ec', '#fff1c4'],
    cl: ['#ffffff', '#3a4688'], st: ['#ffffff', '#fff1c4'], mo: ['#ffd95c', '#ffeeb0'], mo2: ['#f7c844', '#f2d98a'],
    // người và thú: ban đêm đứng dưới đèn nên chỉ tối đi một chút
    skin: ['#ffe6d4', '#f2cdc4'], cheek: ['#f7a8bd', '#ee8fae'], mouth: ['#dd5a4a', '#d2495a'], hair: ['#3b4680', '#2c3468'], shine: ['#7b88cc', '#5f6bb5'], iris: ['#c0593f', '#c0593f'],
    lampw: ['#ffffff', '#e9b98a'], gold: ['#f2b53c', '#c99a5a'],
    roofg: ['#79c3ab', '#3d8790'], thatch: ['#b98d63', '#75566a'], thatch2: ['#d9b384', '#96737c'], fuji: ['#8ea1e4', '#3f4d9e'], snow: ['#ffffff', '#bfc8f3'],
    sea: ['#96d3f0', '#2c4a93'], sea2: ['#6fbde6', '#233c80'], sea3: ['#c3e8f8', '#4468b4'], hill: ['#a9d9b6', '#2a5570'], hill2: ['#86c49c', '#21465f'], far: ['#cdd3f4', '#2a3168'],
    rl: ['#dd5a4a', '#f0674f'], rl2: ['#c04a3b', '#a83c50'], fuji2: ['#a9b8ee', '#5160b4'], trail: ['#5f70bf', '#ffd98a'], rail: ['#e4e8f7', '#8b96d6'], straw: ['#e9c98f', '#a9836f'], field: ['#f6dc8c', '#8d7a78'],
    tower: ['#dd5a4a', '#ff8a45'], towerw: ['#ffffff', '#ffe3a6'], treeb: ['#e3f2fb', '#8fa8f5'], shade: ['#c9d6ea', '#2c3470'], sky: ['#dfe0fb', '#1c2150'],
    hoian: ['#ffd36b', '#9a7a78'], hoian2: ['#f6b955', '#856877'], tile: ['#b5654a', '#643f5f'],
    // vật tự phát sáng: đèn lồng, biển hiệu
    lamp: ['#fff6e2', '#ffdf8a'], lampr: ['#dd5a4a', '#ff7a55'], glow: ['#ffd95c', '#ffc24d'], flame: ['#f2a05c', '#ff9a3d'],
    sw: ['#ffffff', '#fff6da'], sy: ['#ffd95c', '#ffe071'], sr: ['#dd5a4a', '#ff6a5c'], sp: ['#f7a8bd', '#ff8fb8'], sb: ['#7fc4ea', '#7fe4f7'], sg: ['#5fae7d', '#7df0b0'], sv: ['#8e9ae6', '#b3a4ff'], so: ['#f2a05c', '#ffa552'], sk: ['#1f2a44', '#2a1230']
};
const chan = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = list => '#' + list.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const dusk = color => { const [r, g, b] = chan(color); return hex([r * 0.36 + 6, g * 0.38 + 12, b * 0.5 + 44]); };
export const paint = (svg, own = {}) => svg
    .replace(/var\(--([a-z]+\d?)\)/g, (whole, name) => { const ink = own[name] ?? INKS[name]; if (!ink) throw new Error(`Chưa có màu ${name}`); const [day, dark] = [ink].flat(); return night ? dark ?? dusk(day) : day; })
    .replace(/scale\([^)]*\)|-?\d*\.\d{2,}/g, n => n[0] === 's' ? n : +(+n).toFixed(Math.abs(n) < 1 ? 2 : 1));

/* ───── Nét cơ bản ───── */
export const bare = 'stroke="none"', thin = 'stroke-width="1.3"', mid = 'stroke-width="1.6"';
const ink = color => color === 'none' ? 'none' : `var(--${color})`;
export const at = (x, y, body, turn = 0, s = 1) => `<g transform="translate(${x} ${y})${turn ? ` rotate(${turn})` : ''}${s === 1 ? '' : s < 0 ? ` scale(${s} ${-s})` : ` scale(${s})`}">${body}</g>`;
export const flip = body => `<g transform="scale(-1 1)">${body}</g>`;
export const both = body => body + flip(body);   // vẽ nửa phải, soi gương ra nửa trái
export const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${ink(fill)}"${extra && ' ' + extra}/>`;
export const line = (d, w, color) => `<path d="${d}"${w ? ` stroke-width="${w}"` : ''}${color ? ` stroke="var(--${color})"` : ''}/>`;
export const cord = (d, color, w) => line(d, w + 4) + line(d, w, color);   // dây, cành, sào: có viền mực hai bên
export const rect = (x, y, w, h, fill = 'none', r = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${r ? ` rx="${r}"` : ''} fill="${ink(fill)}"${extra && ' ' + extra}/>`;
export const dot = (x, y, r, fill = 'none', extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${ink(fill)}"${extra && ' ' + extra}/>`;
export const oval = (x, y, rx, ry, fill = 'none', extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${ink(fill)}"${extra && ' ' + extra}/>`;
export const many = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
export const ring = (n, body, from = 0) => many(n, i => `<g transform="rotate(${+(from + i * 360 / n).toFixed(1)})">${body}</g>`);
export const dice = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };   // ngẫu nhiên nhưng lần nào cũng ra như nhau
export const halo = (x, y, r, color = 'glow', strong = 0.16) => lit(`<g ${bare} fill="var(--${color})">${dot(x, y, r).replace('fill="none"', `fill-opacity="${strong}"`)}${dot(x, y, r * 0.62).replace('fill="none"', `fill-opacity="${strong}"`)}</g>`);

/* ───── Chữ trên biển hiệu ───── */
// font: r nét tròn cho biển phố, k nét thư pháp cho đền chùa. (x, y) là tâm của cả dòng chữ.
export function words(text, x, y, size, { font = 'r', color = 'k', down = false } = {}) {
    const list = [...text].map(ch => { const glyph = GLYPHS[font][ch]; if (!glyph) throw new Error(`Chưa có nét chữ ${ch} (${font})`); return [ch, ...glyph]; }), k = size / 100;
    let run = down ? y - list.length * size / 2 : x - list.reduce((sum, [, wide]) => sum + wide, 0) * k / 2;
    return `<g fill="var(--${color})" ${bare}>${list.map(([ch, wide, d]) => {
        const place = down ? `${x - wide * k / 2} ${run}` : `${run} ${y - size / 2}`;
        run += down ? size : wide * k;
        return `<path transform="translate(${place}) scale(${k.toFixed(3)})${down && ch === 'ー' ? ' rotate(90 50 50)' : ''}" d="${d}"/>`;
    }).join('')}</g>`;
}
// Biển hiệu: ban đêm tự phát sáng, có quầng dẹt quanh biển.
export const aura = (x, y, w, h, fill, far = 8) => lit(`<rect x="${x - w / 2 - far}" y="${y - h / 2 - far}" width="${w + far * 2}" height="${h + far * 2}" rx="${far + 2}" fill="var(--${fill})" fill-opacity=".2" ${bare}/>`);
export function sign(x, y, w, h, text, { fill = 'sw', color = ['sr', 'sk', 'sv', 'sg', 'a', 'r', 'g2'].includes(fill) ? 'sw' : 'k', down = h > w, size, font, r = 2, dim = false } = {}) {
    const n = text.length, fit = size ?? Math.min(down ? w * 0.78 : h * 0.72, (down ? h : w) * 0.92 / n);
    return (dim ? '' : aura(x, y, w, h, fill)) +
        rect(x - w / 2, y - h / 2, w, h, fill, r) + (text ? words(text, x, y, fit, { font, color, down }) : '');
}

/* ───── Cửa sổ ───── */
// Lưới cửa sổ: góc trên trái (x, y), mỗi ô w x h, bước dx, dy. share: tỉ lệ ô sáng đèn ban đêm.
export function windows(x, y, cols, rows, w, h, dx, dy, { share = 0.6, seed = 7, warm = ['on', 'on', 'on2', 'on3'] } = {}) {
    const roll = dice(seed * 7919 + cols * 31 + rows), sets = {};
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const a = roll(), b = roll(), color = night && a < share ? warm[Math.floor(b * warm.length)] : 'gl';
        (sets[color] ??= []).push(`M${+(x + i * dx).toFixed(1)} ${+(y + j * dy).toFixed(1)}h${w}v${h}h${-w}z`);
    }
    return Object.entries(sets).map(([color, list]) => path(list.join(''), color, bare)).join('');
}

/* ───── Trời ───── */
// Mây tranh cuộn (すやり霞): các thanh bo tròn xếp lệch nhau.
export const cloud = (x, y, w, fill = 'cl') => { const h = 13, a = w * 0.62, b = w, c = w * 0.5; return at(x, y,
    path(`M${-a / 2 + 10} 0H${a / 2 + 10}a${h / 2} ${h / 2} 0 0 1 0 ${h}H${a / 2 - 2}a4 4 0 0 0 0 8H${b / 2}a${h / 2} ${h / 2} 0 0 1 0 ${h}H${-c / 2}a${h / 2} ${h / 2} 0 0 1 0 ${-h}H${-c / 2 + 14}a4 4 0 0 0 0 -8H${-a / 2 + 10}a${h / 2} ${h / 2} 0 0 1 0 ${-h}Z`, fill)); };
export const stars = (list, color = 'st') => lit(`<g ${bare} fill="var(--${color})">${list.map(([x, y, r = 1.4]) => r > 2 ? `<path d="M${x} ${y - r * 2}Q${x + r * 0.3} ${y - r * 0.3} ${x + r * 2} ${y}Q${x + r * 0.3} ${y + r * 0.3} ${x} ${y + r * 2}Q${x - r * 0.3} ${y + r * 0.3} ${x - r * 2} ${y}Q${x - r * 0.3} ${y - r * 0.3} ${x} ${y - r * 2}Z"/>` : `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`);
// Ban ngày là mặt trời, ban đêm là mặt trăng
export const moon = (x, y, r) => halo(x, y, r * 1.6, 'mo', 0.1) + dot(x, y, r, 'mo') + lit(path(`M${x - r * 0.45} ${y - r * 0.2}a${r * 0.2} ${r * 0.2} 0 1 0 .1 0ZM${x + r * 0.3} ${y + r * 0.3}a${r * 0.14} ${r * 0.14} 0 1 0 .1 0ZM${x + r * 0.2} ${y - r * 0.55}a${r * 0.1} ${r * 0.1} 0 1 0 .1 0Z`, 'mo2', bare));

/* ───── Neo vào dải ───── */
// Tệp tranh không có cỡ riêng, trình duyệt vẽ vừa khít dải với tỉ lệ 1:1, phần thừa bị mép dải cắt. ground: tọa độ y = 0 nằm ở đáy dải.
const anchor = (place, body) => `<svg ${place} overflow="visible">${body.join('')}</svg>`;
export const right = (...body) => anchor('x="100%"', body);
export const middle = (...body) => anchor('x="50%"', body);
export const ground = (...body) => anchor('y="100%"', body);
export const groundRight = (...body) => anchor('x="100%" y="100%"', body);
export const groundMiddle = (...body) => anchor('x="50%" y="100%"', body);
export const across = (part, ...body) => anchor(`x="${part}%"`, body), groundAt = (part, ...body) => anchor(`x="${part}%" y="100%"`, body);
export const from = (width, body) => `<g class="f${width}">${body}</g>`, upto = (width, body) => `<g class="u${width}">${body}</g>`;   // chỉ hiện khi dải rộng từ, hoặc chưa tới, width px
export const sink = (limit, px, ...body) => `<g class="s${limit}-${px}">${body.join('')}</g>`;   // dải thấp hơn limit px (đang có kết quả tra từ, màn hình thấp) thì cả cảnh lặn xuống px, nhường trời cho chữ
