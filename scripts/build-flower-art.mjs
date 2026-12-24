// Vẽ các dải hoa đầu trang và lá bài hoa thành tệp SVG tĩnh trong public/Global/flowers/ (Global/flowers.css và index.html dùng).
// Hoa lấy từ bộ nét của trang Bài tập mỗi ngày (Global/ornaments.js, DailyUI/daily-art.js), màu lấy từ --h* trong CSS.
// Sửa hoa hoặc bố cục rồi chạy lại: node scripts/build-flower-art.mjs
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const web = new URL('../public/', import.meta.url);
const read = file => readFile(new URL(file, web), 'utf8');
const window = {};
for (const file of ['Global/ornaments.js', 'DailyUI/daily-art.js']) runInNewContext(await read(file), { window });
const { at, dot, path } = window.HananoOrnaments;
const { face, iris, kiku, leaf, momiji, pine, raceme, sakura, scallop, ume } = window.DailyArt;

// Khối màu sáng đứng trước khối màu tối trong cả hai tệp CSS, nên giữ giá trị gặp đầu tiên.
const colors = {};
for (const css of [await read('Global/nihongo.css'), await read('DailyUI/daily.css')]) {
    for (const [, name, value] of css.matchAll(/--([a-z]+\d?): (#[\da-f]{6})\b/g)) colors[name] ??= value;
}
const paint = svg => svg.replace(/var\(--([a-z]+\d?)\)/g, (whole, name) => colors[name] ?? whole);

/* ───── Bố cục ───── */
// Tệp không có cỡ riêng: trình duyệt vẽ nó vừa khít dải, tỉ lệ luôn 1:1, phần thừa bị mép dải cắt.
// Hoa neo theo mép phải, giữa hoặc đáy dải, nên một tệp dùng được cho mọi bề rộng: x âm là đo từ mép phải (hoặc giữa) sang trái.
const anchor = (place, body) => `<svg ${place} overflow="visible">${body.join('')}</svg>`;
const right = (...body) => anchor('x="100%"', body);
const middle = (...body) => anchor('x="50%"', body);
const bottom = (...body) => anchor('y="100%"', body);
// Dải hẹp nằm trên tiêu đề ở màn hình nhỏ: một nhịp 390px, lặp sang hai bên, đáy có nét mực.
const row = (...body) => middle(`<use href="#row" x="-390"/><g id="row" transform="translate(-195)">${body.join('')}</g><use href="#row" x="390"/>`);
const edge = bottom('<path d="M0 -1H4000"/>');

/* ───── Nét vẽ cỡ lớn ───── */
const zoom = (x, y, s, body, turn = 0) => at(x, y, `<g stroke-width="${+(2 / s).toFixed(2)}">${body}</g>`, turn, s);   // phóng to hình, viền vẫn 2px
const grow = (draw, list) => list.map(([x, y, r, turn, ...colors]) => at(x, y, draw(r, ...colors), turn)).join('');   // cả chùm hoa: [x, y, cỡ, góc, màu…]
const limb = (d, w, color = 'wd2') => `<path d="${d}" stroke-width="${w + 4}"/><path d="${d}" stroke="var(--${color})" stroke-width="${w}"/>`;   // cành có viền mực
const stem = (d, w = 7) => `<path d="${d}" stroke="var(--hg2)" stroke-width="${w}"/>`;
const petal = (x, y, turn, color = 'hw') => at(x, y, path('M0 12C-9 6 -9 -8 -2 -12L0 -9L2 -12C9 -8 9 6 0 12Z', color), turn);
const blade = (x, y, l, turn, color = 'hg') => zoom(x, y, 2.4, leaf(l / 2.4, l / 6.6, color), turn);

/* ───── 桜 Trang chủ ───── */
const sakuraSm = right(
    limb('M10 40C-18 30 -40 6 -72 -6M6 60C2 96 -10 128 -52 142', 6),
    grow(sakura, [[-32, 30, 30, 10], [-2, 84, 26, -16, 'hw'], [-88, 8, 20, 30, 'hw'], [-50, 140, 27, 12, 'hw'], [-6, 152, 20, -10], [-114, 150, 17, 20]]),
    petal(-154, 120, 60), petal(-84, 111, -30));
const sakuraMd = right(
    limb('M30 -2C-80 34 -190 -6 -280 18S-360 34 -396 40', 8),
    grow(sakura, [[-392, 40, 32, 10], [-326, 22, 30, -14, 'hw'], [-262, 46, 28, 24], [-196, 20, 38, 5, 'hw'], [-120, 40, 30, 12], [-40, 24, 42, 40, 'hw'], [-14, 108, 38, -10], [-46, 186, 28, 18, 'hw']]),
    petal(-300, 96, 70), petal(-90, 118, -20));
const sakuraLg = right(
    limb('M30 6C-110 40 -230 -8 -360 22S-576 58 -652 66', 9), limb('M-512 48C-540 40 -568 24 -598 -6', 4),
    grow(sakura, [[-646, 68, 42, 10], [-596, 28, 36, -14, 'hw'], [-552, 88, 32, 24], [-494, 30, 44, 5, 'hw'], [-394, 40, 34, 30], [-300, 26, 46, -20, 'hw'], [-204, 44, 32, 12], [-110, 18, 44, 40, 'hw'], [-32, 92, 50, -10], [-58, 196, 32, 18, 'hw']]),
    petal(-506, 150, 70), petal(-770, 26, -50, 'hp2'), petal(-90, 132, -20)) +
    middle(grow(sakura, [[-700, 196, 48, 18, 'hw'], [-654, 30, 32, -10]]), petal(-80, 166, 40));

/* ───── 菊 Luyện đọc ───── */
const kikuSm = row(
    [[60, 90, 52, -50, 'hg2'], [150, 90, 52, 20], [250, 90, 52, -20, 'hg2'], [330, 90, 52, 30]].map(leafs => blade(...leafs)).join(''),
    grow(kiku, [[206, 38, 40, 0, 'hy', 'hw'], [300, 48, 33, 8, 'hp', 'hw', 11], [118, 50, 29, 5, 'hw', 'hb2', 12], [372, 36, 37, 0, 'hy', 'hw'], [38, 38, 38, 0, 'hp', 'hw', 11], [256, 76, 19, 10, 'hb2', 'hw', 12], [76, 78, 17, 0, 'hy', 'hw']])) + edge;
const kikuMd = right(
    [[-250, 300, 110, -30, 'hg2'], [-190, 300, 120, 20], [-90, 300, 120, -24], [-20, 300, 110, 14, 'hg2']].map(leafs => blade(...leafs)).join(''), stem('M-150 300V90M-28 300V60'),
    grow(kiku, [[-150, 84, 72, 0, 'hy', 'hw'], [-28, 58, 54, 8, 'hp', 'hw', 11], [-226, 164, 40, 5, 'hw', 'hb2', 12], [-66, 158, 46, 10, 'hb2', 'hw', 12], [-304, 206, 38, 0, 'hp', 'hw', 11], [-6, 220, 48, 0, 'hy', 'hw']]));
const kikuLg = right(
    [[-560, 300, 130, -60, 'hg2'], [-480, 300, 130, -20, 'hg2'], [-430, 300, 130, 20], [-260, 300, 130, -30], [-200, 300, 130, 10, 'hg2'], [-110, 300, 130, 40], [-40, 260, 130, 60]].map(leafs => blade(...leafs)).join(''), stem('M-350 300V150M-150 300V120M-524 300V190', 8),
    grow(kiku, [[-350, 122, 108, 0, 'hy', 'hw'], [-130, 96, 82, 8, 'hp', 'hw', 11], [-530, 186, 58, 5, 'hw', 'hb2', 12], [-20, 232, 60, 0, 'hy', 'hw'], [-228, 232, 54, 10, 'hb2', 'hw', 12], [-640, 236, 40, 0, 'hp', 'hw', 11]]));

/* ───── 芒 Ôn/thi JLPT: trăng tròn và cỏ lau ───── */
const moon = (x, y, r) => dot(x, y, r, 'hy');
const goose = (x, y, s, turn) => at(x, y, '<path d="M-22 -9Q-11 -13 0 0Q11 -13 22 -9" stroke="var(--hb2)" stroke-width="4"/>', turn, s);
const reed = (x, y, turn, l, foot, floor, w = 3.5) => `<path d="M${foot} ${floor}Q${(x + foot) / 2 - turn * 0.6} ${(y + floor) / 2} ${x} ${y}" stroke="var(--hw)" stroke-width="${w}"/>` +
    at(x, y + 4, path(`M0 0C${-l * 0.17} ${-l * 0.25} ${-l * 0.14} ${-l * 0.75} 0 ${-l}C${l * 0.14} ${-l * 0.75} ${l * 0.17} ${-l * 0.25} 0 0Z`, 'hw') + `<path d="M0 -6V${-l * 0.7}"/>`, turn);
const reeds = (floor, w, list) => list.map(([x, y, turn, l, foot]) => reed(x, y, turn, l, foot, floor, w)).join('');
const susukiSm = right(
    moon(-98, 46, 36), goose(-206, 24, 0.7, -8), goose(-172, 40, 0.55, -4), goose(-420, 30, 0.6, -8),
    reeds(92, 2.6, [[-156, 54, -18, 36, -138], [-126, 40, -8, 40, -124], [-88, 54, 6, 36, -106], [-56, 38, 14, 42, -88], [-20, 56, 26, 36, -66], [-334, 54, -14, 36, -318], [-302, 42, 4, 38, -306], [-272, 58, 20, 32, -292], [-560, 50, -8, 38, -552], [-526, 58, 16, 34, -540], [-700, 56, -14, 36, -688]]),
    path('M-820 92Q-740 58 -620 70T-400 72T-200 70T10 62V110H-820Z', 'hg2'), path('M-820 100Q-640 74 -480 82T-180 80T10 78V110H-820Z', 'hg')) + edge;
const susukiMd = right(
    moon(-150, 86, 76), goose(-330, 42, 0.9, -8), goose(-284, 22, 0.7, -4),
    reeds(250, 3, [[-250, 96, -24, 66, -200], [-214, 66, -10, 76, -192], [-160, 98, 4, 72, -176], [-106, 60, 14, 78, -150], [-58, 100, 30, 66, -128], [-14, 70, 10, 74, -40]]),
    path('M-480 240Q-340 118 -190 146T20 126V260H-480Z', 'hg2'), path('M-400 250Q-250 164 -120 178T20 168V260H-400Z', 'hg'));
const susukiLg = right(
    moon(-400, 128, 118), goose(-740, 56, 1.1, -8), goose(-678, 84, 0.9, -4), goose(-800, 96, 0.75, -10),
    reeds(250, 3.5, [[-560, 92, -24, 84, -480], [-496, 60, -10, 92, -460], [-430, 96, 4, 88, -440], [-358, 58, 14, 94, -420], [-294, 104, 30, 82, -390], [-224, 70, 8, 86, -250], [-154, 104, 26, 78, -224], [-70, 58, 12, 92, -110], [-16, 110, 30, 78, -100]]),
    path('M-820 240Q-620 150 -440 186T-140 168T20 190V260H-820Z', 'hg2'), path('M-680 250Q-480 190 -280 214T20 206V270H-680Z', 'hg'));

/* ───── 菖蒲 Luyện nghe: từng khóm diên vĩ ───── */
const sword = (x, tip, lean, w, color, floor) => path(`M${x - w} ${floor}Q${x - w * 0.8} ${(tip + floor) / 2} ${x + lean} ${tip}Q${x + w} ${(tip + floor) / 2 + 12} ${x + w} ${floor}Z`, color);
const clump = (floor, blades, flowers) => blades.map(([x, tip, lean, w = 6], i) => sword(x, tip, lean, w, i % 2 ? 'hg' : 'hg2', floor)).join('') +
    flowers.map(([x, y, s, turn = 0]) => stem(`M${x} ${floor}V${y}`, 1.9 * s) + zoom(x, y, s, iris(), turn)).join('');
const ayameSm = row(clump(96,
    [[14, 34, -4], [62, 20, 5], [76, 44, 6], [122, 30, -6], [176, 40, 4], [186, 18, 6], [232, 32, -5], [290, 24, 5], [344, 38, -4], [352, 16, 5]],
    [[38, 42, 1.6, -6], [98, 34, 1.75, 5], [152, 48, 1.55, -4], [208, 36, 1.75, 6], [262, 46, 1.6, -5], [318, 34, 1.75, 4], [374, 48, 1.55, -6]])) + edge;
const ayameMd = right(clump(200, [[-226, 84, -10, 8], [-208, 52, 6, 8], [-164, 40, -8, 9], [-152, 78, 10, 8], [-98, 58, -8, 8], [-88, 28, 8, 9], [-40, 44, -6, 8], [-28, 76, 10, 8], [-2, 30, 4, 9]],
    [[-186, 98, 2.4, -6], [-126, 64, 2.8, 5], [-62, 100, 2.5, -4], [-12, 66, 2.7, 6]]));
const ayameLg = right(clump(200, [[-474, 104, -8, 8], [-458, 76, 5, 8], [-414, 62, -8, 9], [-402, 96, 8, 8], [-362, 80, 8, 8], [-314, 58, -12, 9], [-300, 22, 4, 10], [-256, 46, -6, 9], [-242, 74, 10, 8], [-196, 90, 10, 8], [-146, 48, -10, 9], [-134, 16, 6, 10], [-94, 60, -6, 9], [-38, 26, -8, 10], [-26, 66, 10, 9], [6, 40, 6, 9]],
    [[-434, 110, 2.3, -6], [-386, 86, 2.5, 6], [-284, 66, 3, -5], [-222, 102, 2.5, 6], [-116, 92, 2.7, -6], [-62, 58, 3.1, 4], [-6, 106, 2.5, -4]]));

/* ───── 紅葉 Thẻ ghi nhớ: lá đỏ trên mặt nước ───── */
// Nước trong một phần: trên nền hồng nhạt ra đúng màu --hs, trên nền tối thì tự dịu xuống.
const water = bottom(`<path d="M-10 -24Q50 -44 110 -24${Array.from({ length: 34 }, (_, i) => `T${230 + i * 120} -24`).join('')}V20H-10Z" fill="#96e0fe" fill-opacity=".6"/>`, `<path d="M-40 -9Q20 -23 80 -9${Array.from({ length: 34 }, (_, i) => `T${200 + i * 120} -9`).join('')}"/>`);
const momijiSm = water + middle(grow(momiji, [[33, 36, 18, -14], [70, 62, 11, 40, 'hr']]));
const momijiMd = water + grow(momiji, [[28, 34, 25, -14]]) + middle(grow(momiji, [[34, 34, 23, 24, 'hy'], [-14, 62, 12, -30, 'hr']])) + right(grow(momiji, [[-30, 30, 27, 36, 'hr']]));
const momijiLg = water + grow(momiji, [[62, 58, 45, -14], [168, 8, 29, 30, 'hr'], [96, 104, 16, -40, 'hy']]) + right(grow(momiji, [[-190, 18, 33, 20, 'hy'], [-94, 60, 49, -18], [-16, 22, 30, 36, 'hr'], [-184, 92, 18, 60, 'hr']]));
const momijiRow = water + row(grow(momiji, [[34, 34, 29, -14], [96, 14, 18, 40, 'hr'], [142, 46, 21, 16, 'hy'], [204, 26, 30, -24, 'hr'], [264, 50, 17, 50], [312, 22, 26, 12, 'hy'], [366, 48, 19, -36, 'hr']])) + edge;
const momijiRight = water + right(grow(momiji, [[-196, 34, 24, 20, 'hy'], [-108, 58, 42, -18], [-24, 26, 30, 36, 'hr'], [-184, 92, 15, 60, 'hr']]));

/* ───── 藤 AI Sensei: giàn tử đằng ───── */
const wisteria = list => list.map(([x, rows, s = 2.6]) => zoom(x, 16, s, raceme(rows, 4.7))).join('');
const vine = y => limb(`M-20 ${y}Q40 ${y - 14} 100 ${y}${Array.from({ length: 32 }, (_, i) => `T${220 + i * 120} ${y}`).join('')}`, 6);
const fronds = list => list.map(([x, turn], i) => blade(x, 8, 34, turn, i % 3 ? 'hg' : 'hg2')).join('');
const fujiSm = vine(6) + row(
    wisteria([[28, 8, 1.8], [84, 6, 1.8], [140, 9, 1.8], [196, 7, 1.8], [252, 9, 1.8], [308, 6, 1.8], [364, 8, 1.8]]),
    [[8, 150], [56, 200], [66, 140], [112, 160], [120, 215], [168, 145], [176, 200], [224, 155], [232, 215], [280, 145], [288, 205], [336, 155], [344, 210], [388, 150]].map(([x, turn], i) => blade(x, 4, 26, turn, i % 3 ? 'hg' : 'hg2')).join(''));
const fujiLg = vine(7) + middle(fronds(Array.from({ length: 30 }, (_, i) => [-725 + i * 50, i % 2 ? 150 : 212]))) +
    wisteria([[32, 15], [88, 10], [144, 17], [200, 11], [252, 14]]) + fronds([[4, 150], [58, 214], [66, 142], [114, 205], [122, 146], [170, 214], [178, 140], [226, 210], [280, 150]]) +
    right(wisteria([[-30, 12], [-86, 17], [-142, 10], [-198, 15], [-250, 11]]), fronds([[-4, 212], [-58, 146], [-64, 214], [-112, 150], [-120, 216], [-168, 142], [-176, 212], [-224, 148], [-280, 212]]));

/* ───── 萩 Dịch thuật: nhành hồ chi cong ───── */
function bough([x0, y0, x1, y1, x2, y2], n, s) {
    const on = t => [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * x1 + t * t * x2, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * y1 + t * t * y2];
    return stem(`M${x0} ${y0}Q${x1} ${y1} ${x2} ${y2}`, 1.9 * s) + Array.from({ length: n }, (_, i) => {
        const [x, y] = on(0.22 + i / (n - 1) * 0.74), side = i % 2 ? 1 : -1;
        return zoom(x, y, s, at(0, 0, leaf(14, 6.4), -34) + at(0, 0, leaf(14, 6.4, 'hg2'), 34), side > 0 ? 150 : -20) +
            zoom(x - side * 5 * s, y + side * 6 * s, s, path(scallop(5, 5.8, 1.2), i % 3 ? 'hp' : 'hp2') + dot(0, 0, 1.5, 'hr', 0));
    }).join('');
}
const hagiSm = row(bough([-30, 110, 6, 26, 104, 20], 5, 1.7), bough([96, 110, 130, 30, 236, 22], 5, 1.7), bough([226, 110, 262, 28, 372, 18], 5, 1.7));
const hagiLg = bough([-20, 330, 10, 70, 250, 14], 9, 2.5) + bough([40, 330, 50, 190, 170, 130], 4, 2.3) +
    right(bough([20, 330, -14, 60, -280, 12], 10, 2.5), bough([-40, 330, -56, 180, -170, 116], 4, 2.3));

/* ───── 梅 Ghép thẻ: cành mận ───── */
const umeSm = row(limb('M54 54C66 34 88 22 112 10M196 50C204 70 220 78 246 90M280 52C290 30 306 18 330 6', 4, 'hc'), limb('M0 54C40 40 90 72 150 46S270 60 320 44S366 66 390 54', 5, 'hc'),
    grow(ume, [[4, 54, 22, 0], [62, 46, 16, 30, 'hw'], [112, 16, 18, 10], [150, 48, 22, -14, 'hw'], [206, 58, 18, 20], [246, 82, 18, 0, 'hw'], [276, 50, 21, 40], [328, 14, 18, 0, 'hw'], [342, 54, 18, 16]]),
    [[92, 62, 5, 'hp'], [176, 30, 5, 'hp'], [308, 66, 5, 'hw'], [236, 46, 4.5, 'hw']].map(bud => dot(...bud)).join(''));
const umeLg = limb('M52 84C44 54 48 24 66 -6M20 104C40 130 60 140 84 146', 5, 'hc') + limb('M-20 130C40 96 60 60 120 44S220 30 270 8', 7, 'hc') +
    grow(ume, [[14, 108, 29, 0], [62, 74, 24, 20, 'hw'], [54, 20, 22, 10], [120, 42, 27, -14], [176, 24, 22, 30, 'hw'], [228, 26, 24, 0], [84, 146, 22, 12, 'hw'], [276, 4, 18, 0, 'hw']]) + dot(150, 62, 6, 'hp') + dot(92, 22, 5.5, 'hw') +
    right(limb('M-78 40C-84 70 -76 104 -50 132M-300 34C-316 16 -326 6 -330 -10M-500 44C-512 62 -530 72 -556 78', 5, 'hc'), limb('M20 60C-60 20 -130 62 -220 40S-380 24 -450 46S-580 40 -640 14', 7, 'hc'),
        grow(ume, [[-10, 46, 28, 0], [-66, 34, 24, 20, 'hw'], [-68, 92, 24, 10], [-42, 140, 26, -14, 'hw'], [-134, 48, 27, 30], [-206, 34, 24, 0, 'hw'], [-272, 40, 26, 12], [-330, 8, 20, 0, 'hw'], [-372, 34, 23, 16], [-436, 48, 25, -20, 'hw'], [-510, 46, 26, 8], [-560, 76, 20, 24, 'hw'], [-590, 28, 22, 0], [-644, 12, 18, 30, 'hw']]),
        dot(-100, 66, 6, 'hp'), dot(-240, 60, 6, 'hp'), dot(-404, 20, 5.5, 'hp'), dot(-474, 70, 6, 'hw'));

/* ───── 松 Tạo bộ thẻ: tán thông và mặt trời ───── */
const pads = list => list.map(([x, y, r]) => zoom(x, y, 2.2, pine(r / 2.2))).join('');
const matsuSm = right(moon(-86, 44, 32)) + row(pads([[196, 74, 34], [20, 78, 36], [298, 70, 32], [104, 66, 32], [150, 98, 36], [248, 100, 36], [60, 104, 34], [346, 100, 38]]));
const matsuLg = '<path d="M-10 330C60 270 10 214 66 168S120 96 92 40M58 180C96 190 130 196 168 220" stroke-width="11"/>' + pads([[90, 48, 46], [36, 104, 46], [142, 122, 50], [30, 186, 52], [186, 222, 56], [84, 262, 60]]) +
    right(moon(-206, 104, 70), '<path d="M10 330C-50 270 -8 208 -60 164S-104 98 -80 44M-54 172C-96 186 -124 196 -150 214" stroke-width="11"/>', pads([[-78, 54, 48], [-24, 112, 48], [-134, 130, 50], [-30, 194, 54], [-168, 218, 54], [-76, 266, 62]]));

/* ───── Ghi tệp ───── */
const FLOWERS = ['matsu', 'ume', 'sakura', 'fuji', 'ayame', 'botan', 'hagi', 'susuki', 'kiku', 'momiji'];   // đúng thứ tự CARDS trong daily-art.js
const files = {
    'sakura-sm': sakuraSm, 'sakura-md': sakuraMd, 'sakura-lg': sakuraLg, 'kiku-sm': kikuSm, 'kiku-md': kikuMd, 'kiku-lg': kikuLg,
    'susuki-sm': susukiSm, 'susuki-md': susukiMd, 'susuki-lg': susukiLg, 'ayame-sm': ayameSm, 'ayame-md': ayameMd, 'ayame-lg': ayameLg,
    'momiji-sm': momijiSm, 'momiji-md': momijiMd, 'momiji-lg': momijiLg, 'momiji-row': momijiRow, 'momiji-right': momijiRight,
    'fuji-sm': fujiSm, 'fuji-lg': fujiLg, 'hagi-sm': hagiSm, 'hagi-lg': hagiLg, 'ume-sm': umeSm, 'ume-lg': umeLg, 'matsu-sm': matsuSm, 'matsu-lg': matsuLg
};
const picture = body => paint(`<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="var(--hk)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</svg>\n`);
const card = i => paint(face(i).replace(/^<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 96"><clipPath id="c"><rect width="60" height="96" rx="4.6"/></clipPath><g clip-path="url(#c)">').replace(/<\/svg>$/, '</g></svg>\n'));

const folder = new URL('Global/flowers/', web);
await mkdir(folder, { recursive: true });
for (const old of await readdir(folder)) if (old.endsWith('.svg')) await rm(new URL(old, folder));
for (const [name, body] of Object.entries(files)) await writeFile(new URL(`${name}.svg`, folder), picture(body));
for (const [i, name] of FLOWERS.entries()) if (name !== 'botan') await writeFile(new URL(`card-${name}.svg`, folder), card(i));   // mẫu đơn là của Cửa hàng GEM, trang chủ không dùng
