// Tám cảnh đầu trang. Mỗi cảnh có bản lg (từ 64rem) và bản sm (điện thoại, máy tính bảng).
// y = 0 là đáy dải. EDGE là mép trên của khung nội dung (tính từ đáy dải): khung che phần dải ở dưới mép đó, nên nhân vật đứng ngay trên mép thì thấy trọn ở mọi bề rộng.
import { across, at, bare, cloud, dice, dot, from, ground, groundAt, groundMiddle, groundRight, halo, line, lit, many, middle, mid, moon, oval, path, pick, rect, right, sink, stars, sunny, upto, words } from './kit.mjs';
import * as P from './places.mjs';
import * as Q from './people.mjs';
import * as G from './garden.mjs';
import * as T from './trees.mjs';

const put = list => list.map(([x, body, y = 0, s = 1, turn = 0]) => at(x, y, body, turn, s)).join('');
const stand = (x, y, s, body, head) => at(x, y - Q.FOOT * s, body + head, 0, s);   // bé Hana đứng ở (x, y)

const tiny = list => list.map(([x, body, y = 0, s = 0.5]) => at(x, y, body, 0, s).replace('<g ', '<g stroke-width="2.5" ')).join('');   // hình thu nhỏ cho điện thoại: nét đậm hơn một chút cho khỏi mảnh
const lamps = (x0, y0, x1, y1, n, { sag = 10, s = 0.74 } = {}) => {   // dây đèn lồng, đỏ trắng xen kẽ
    const spot = i => { const t = i / n; return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 4 * sag * t * (1 - t)]; };
    return line(`M${x0} ${y0}Q${(x0 + x1) / 2} ${(y0 + y1) / 2 + sag * 2} ${x1} ${y1}`, 1.6) + many(n, i => { const [x, y] = spot(i + 0.5); return P.lantern(x, y + 13.5 * s, { s, fill: i % 2 ? 'lamp' : 'lampr', strong: 0.12 }); });
};
const post = (x, y, h) => line(`M${x} ${y}V${y - h}`, 5) + line(`M${x} ${y}V${y - h}`, 1.8, 'wd3');   // cọc gỗ

/* ───── Lớp xa ───── */
// Dãy nhà xa: một màu, không viền; ban đêm lác đác cửa sổ sáng.
function skyline(x0, x1, low, high, seed, fill = 'far', base = 0) {
    const roll = dice(seed), win = [[], []]; let x = x0, d = `M${x0} ${base}`;
    while (x < x1) {
        const w = 22 + Math.round(roll() * 30), h = Math.round(low + roll() * (high - low)), kind = roll();
        d += `V${base - h}` + (kind > 0.8 ? `h${w * 0.3}v-9h${w * 0.4}v9h${w * 0.3}` : kind > 0.66 ? `h${w * 0.5}v-15h2v15h${w * 0.5 - 2}` : kind > 0.55 ? `l${w} -9` : `h${w}`) + (kind > 0.55 && kind <= 0.66 ? `V${base - h}` : '');
        for (let j = 0; j < Math.floor((h - 10) / 11); j++) for (let i = 0; i < Math.floor((w - 6) / 8); i++) { const v = roll(); if (v < 0.3) win[v < 0.2 ? 0 : 1].push(`M${x + 5 + i * 8} ${base - h + 7 + j * 11}h3.500v4h-3.500z`); }
        x += w;
    }
    return path(`${d}V${base}Z`, fill, bare) + lit(path(win[0].join(''), 'on', bare) + path(win[1].join(''), 'on2', bare));
}
const street = (h, fill = 'stone2') => ground(rect(-10, -h, 4200, h + 10, fill));

/* ───── Luyện đọc: Tokyo ───── */
const tokyo = {
    sky: ['#bfe0f5', '#16224c'], own: { far: ['#a3d0ee', '#22336b'], far2: ['#b0d8f1', '#1d2c60'], cl: ['#ffffff', '#2c3f7d'] },
    lg() {
        const EDGE = -79, hana = stand(0, 0, 0.8, Q.uniform({ over: Q.newspaper() }), Q.hana({ mouth: 'smile' })), cat = at(0, 0, Q.cat({ eyes: 'happy' }), 0, 0.86), train = at(0, 0, P.train(3, 'g', { bridge: false }), 0, 1.12);
        return right(from(1240, moon(-452, 46, 21)), from(1680, stars([[-700, 60], [-640, 30], [-585, 74, 1.2]])), stars([[-250, 18], [-30, 30, 2.4], [-60, 80]]), from(1240, stars([[-520, 22, 2.4], [-392, 24], [-330, 60, 1.2]]))) + middle(stars([[-800, 40], [-690, 26, 2.4], [-640, 92, 1.2], [-820, 120]])) +
            right(from(1400, cloud(-560, 34, 120)), sunny(cloud(-28, 22, 90)), from(1240, cloud(-318, 62, 84))) + middle(cloud(-790, 60, 96)) +
            groundMiddle(skyline(-1300, 1300, 46, 100, 3, 'far2'), skyline(-1290, 1300, 30, 74, 9)) +
            groundRight(from(1680, put([[-935, P.office({ w: 52, h: 158, wall: 'ice', seed: 22, roof: 'mast' })], [-868, P.office({ w: 60, h: 118, wall: 'cream', seed: 23, roof: 'tank' })], [-805, P.office({ w: 50, h: 150, wall: 'mint', seed: 24 })]])),
                from(1240, put([[-742, P.office({ w: 56, h: 132, wall: 'cream', seed: 31, roof: 'tank' })], [-682, P.office({ w: 50, h: 166, wall: 'ice', seed: 32, roof: 'slope' })], [-624, P.office({ w: 54, h: 142, wall: 'rose', seed: 33, roof: 'tank' })], [-566, P.office({ w: 48, h: 172, wall: 'lilac', seed: 34, band: true })]])),
                from(1300, put([[-504, P.office({ w: 62, h: 212, wall: 'ice', seed: 41, roof: 'mast' })]])),
                from(1240, put([[-440, P.office({ w: 54, h: 176, wall: 'mint', seed: 42, roof: 'tank' })], [-378, P.office({ w: 58, h: 226, wall: 'lilac', seed: 43, roof: 'step', band: true })]])),
                put([[-306, P.office({ w: 74, h: 158, wall: 'cream', seed: 44, roof: 'tank' })], [-226, P.cocoon(214, 62)], [-168, P.office({ w: 44, h: 172, wall: 'rose', seed: 45 })], [-108, P.tokyoTower(270)], [-34, P.office({ w: 52, h: 150, wall: 'ice', seed: 46, roof: 'mast' })]]),
                put([[-198, P.shops({ w: 60, h: 108, wall: 'cream', awning: 'g', name: '書店', seed: 5, signs: [['本', 'sb', 8, 16], ['新聞', 'sr', 28, 32]] })], [-42, P.shops({ w: 62, h: 112, wall: 'coral', awning: 'r', name: '喫茶', seed: 9, side: -1, signs: [['ラーメン', 'sr', 6, 46], ['薬', 'sg', 56, 16]] })], [-146, P.tree('pink'), 0, 0.62], [-98, P.vending('r')], [-76, P.vending('b')], [-120, P.postbox()]])) +
            groundMiddle(from(1560, put([[-900, P.office({ w: 60, h: 150, wall: 'lilac', seed: 51, roof: 'tank' })], [-838, P.office({ w: 50, h: 118, wall: 'cream', seed: 52 })], [-766, P.skytree(284)], [-700, P.shops({ w: 58, h: 104, wall: 'mint', awning: 'b', name: '文具', seed: 6, side: -1, signs: [['寿司', 'sr', 10, 32]] })], [-820, P.tree('pink'), 0, 0.8], [-862, P.bush(60)], [-645, P.tree('green'), 0, 0.72]])),
                from(1400, put([[150, train, EDGE], [545, hana, EDGE], [494, cat, EDGE]]))) +
            groundRight(upto(1400, put([[-700, train, EDGE], [-300, hana, EDGE], [-351, cat, EDGE]]))) +
            street(9);
    },
    sm() {
        const G = -28;
        return middle(upto(700, stars([[-172, 98], [-124, 112, 2.2], [-20, 94, 1.2], [38, 104, 2.2], [118, 96], [178, 110]])), from(700, stars([[-420, 84], [-236, 90, 1.2], [96, 24, 2.2], [176, 44], [260, 18], [330, 52, 1.2], [390, 30, 2.2], [470, 20]]))) + groundMiddle(at(0, -152, from(700, moon(-290, 20, 13)) + upto(700, moon(-52, 18, 12)) + cloud(66, 8, 54) + cloud(-196, 14, 48) + from(700, cloud(330, 12, 70)))) +
            groundMiddle(skyline(-560, 560, 20, 50, 13, 'far2', G), skyline(-560, 560, 12, 34, 4, 'far', G)) +
            groundMiddle(at(0, G, tiny([[-150, P.skytree(284), 0, 0.42], [-116, P.office({ w: 58, h: 130, wall: 'cream', seed: 31, roof: 'tank' })], [-84, P.office({ w: 62, h: 168, wall: 'ice', seed: 32, roof: 'slope' })], [-51, P.office({ w: 54, h: 142, wall: 'rose', seed: 33, roof: 'tank' })], [-20, P.office({ w: 60, h: 176, wall: 'lilac', seed: 34, band: true })], [14, P.office({ w: 62, h: 124, wall: 'cream', seed: 36 })], [50, P.office({ w: 60, h: 150, wall: 'mint', seed: 35, roof: 'tank' })], [88, P.cocoon(204, 62)], [130, P.tokyoTower(270), 0, 0.43], [172, P.shops({ w: 60, h: 112, wall: 'coral', awning: 'r', name: '喫茶', seed: 9, side: -1, signs: [['ラーメン', 'sr', 6, 46]] })],
                [-190, P.office({ w: 60, h: 118, wall: 'lilac', seed: 21 })], [-224, P.shops({ w: 60, h: 104, wall: 'mint', awning: 'b', name: '文具', seed: 6, signs: [['寿司', 'sr', 10, 32]] })], [-262, P.office({ w: 62, h: 160, wall: 'rose', seed: 24, roof: 'mast' })], [-300, P.office({ w: 60, h: 128, wall: 'ice', seed: 22 })], [-336, P.shops({ w: 60, h: 118, wall: 'cream', awning: 'g', name: '書店', seed: 5, signs: [['本', 'sb', 8, 16]] })], [-376, P.office({ w: 64, h: 178, wall: 'lilac', seed: 26, band: true })], [-414, P.office({ w: 60, h: 136, wall: 'cream', seed: 27, roof: 'tank' })], [-452, P.office({ w: 62, h: 156, wall: 'mint', seed: 28, roof: 'slope' })], [-490, P.office({ w: 62, h: 120, wall: 'rose', seed: 29 })],
                [212, P.office({ w: 62, h: 150, wall: 'ice', seed: 46, roof: 'mast' })], [250, P.office({ w: 60, h: 182, wall: 'cream', seed: 47, roof: 'step' })], [288, P.shops({ w: 60, h: 122, wall: 'lilac', awning: 'g', name: '書店', seed: 11, signs: [['新聞', 'sr', 10, 32]] })], [330, P.office({ w: 62, h: 142, wall: 'rose', seed: 48 })], [370, P.office({ w: 64, h: 170, wall: 'mint', seed: 49, roof: 'tank' })], [410, P.office({ w: 62, h: 126, wall: 'cream', seed: 50 })], [450, P.office({ w: 62, h: 158, wall: 'lilac', seed: 51, roof: 'mast' })], [490, P.office({ w: 62, h: 132, wall: 'ice', seed: 52 })]]) +
                tiny([[-212, P.train(3, 'g', { bridge: false }), 0, 0.62], [152, P.tree('pink'), 0, 0.42], [-246, P.tree('green'), 0, 0.42], [-284, P.tree('pink'), 0, 0.44], [236, P.vending('b'), 0, 0.6], [306, P.tree('green'), 0, 0.44], [390, P.tree('pink'), 0, 0.46], [-394, P.tree('pink'), 0, 0.46]]) +
                tiny([[34, stand(0, 0, 1, Q.uniform({ over: Q.newspaper() }), Q.hana({ mouth: 'smile' })), 0, 0.68], [-6, Q.cat(), 0, 0.72]]))) + street(30);
    }
};

/* ───── Luyện nghe: phố kênh đào Osaka ───── */
const canal = (y, height) => ground(rect(-10, y + 11, 4200, height - 11, 'sea2', 0, bare), rect(-10, y, 4200, 12, 'stone') + line(many(90, i => `M${i * 46 + 12} ${y}v12`), 1.2)) + groundMiddle(P.water(y + 20, { len: 130, amp: 2 }), P.ripple(y + 30, { len: 90, amp: 2, phase: 20, n: 30, color: 'sea3', w: 2.4 }));
const osaka = {
    sky: ['#ffe28f', '#2b1c4a'], own: { far: ['#ffd267', '#3b2861'], far2: ['#ffd97a', '#33225a'], cl: ['#ffffff', '#4a3478'], sea: ['#8fd0ee', '#33459a'], sea2: ['#74bfe4', '#25317a'], sea3: ['#c0e6f8', '#4a60b8'], st: ['#ffffff', '#ffe9c0'], mo: ['#f79a5b', '#ffeeb0'] },
    lg() {
        const Q0 = -44, hana = stand(0, 0, 0.8, Q.uniform({ right: ['M13 10C22 8 28 2 30 -6', 30, -8] }), Q.hana({ eyes: 'smile', front: Q.headphones() })), tanuki = at(0, 0, Q.tanuki({ phones: true }), 0, 0.84);
        return right(stars([[-40, 20, 2.4], [-168, 26], [-300, 22], [-400, 30, 1.2], [-460, 18, 2.4]]), from(1100, stars([[-560, 40]])), from(1400, stars([[-680, 24], [-760, 60, 1.2]]))) + middle(stars([[-800, 26], [-700, 60, 1.2]])) +
            right(from(1240, moon(-352, 38, 19)), from(1400, cloud(-560, 30, 110)), from(1680, cloud(-700, 58, 84)), cloud(-262, 24, 70)) + middle(from(1560, cloud(-690, 34, 84))) +
            groundMiddle(skyline(-1300, 1300, 12, 24, 5, 'far2', Q0), skyline(-1290, 1300, 6, 18, 11, 'far', Q0)) +
            groundRight(at(0, Q0,
                from(1680, put([[-698, P.shops({ w: 58, h: 112, wall: 'mint', awning: 'g', name: '書店', seed: 21, signs: [['歌', 'sp', 10, 17], ['本', 'sb', 30, 17]] })], [-622, P.shops({ w: 56, h: 134, wall: 'rose', awning: 'r', name: 'ラーメン', seed: 23, signs: [['ホテル', 'sv', 12, 38]] })]])) +
                from(1400, put([[-546, P.shops({ w: 60, h: 104, wall: 'cream', awning: 'b', name: '洋食', seed: 25, top: '映画', topFill: 'sb', signs: [['花', 'sp', 12, 17]] })]])) +
                from(1240, put([[-470, P.shops({ w: 58, h: 128, wall: 'lilac', awning: 'r', name: '居酒屋', seed: 27, signs: [['お好み焼', 'so', 10, 54]] })], [-428, P.vending('r')]]) + lamps(-441, -92, -291, -88, 5)) +
                put([[-34, P.shops({ w: 60, h: 128, wall: 'lilac', awning: 'b', name: '喫茶', seed: 12, side: -1, top: '音楽', topFill: 'sp', signs: [['カラオケ', 'sv', 10, 50]] })], [-116, P.office({ w: 78, h: 78, wall: 'coral', seed: 14, side: 0 })], [-116, P.stall({ w: 70, name: 'たこ焼き', lamps: 3 }), 0, 0.72], [-112, P.octopus(), -90, 0.78],
                    [-206, P.tsutenkaku(), 0, 0.77], [-264, P.shops({ w: 54, h: 108, wall: 'cream', awning: 'r', name: '寿司', seed: 5, signs: [['酒', 'sr', 10, 17], ['うどん', 'sy', 32, 38]] })], [-384, hana, 2], [-326, tanuki, 2], [-336, Q.note(0, 0, 0.9, 'r', true), -118], [-414, Q.note(0, 0, 0.7, 'b'), -118]]))) +
            groundMiddle(from(1560, at(-752, Q0, put([[0, P.castle(), 0, 0.83], [-104, P.tree('pink'), 0, 0.72], [94, P.tree('pink'), 0, 0.62], [66, P.bush(40)], [-66, P.bush(46)]])))) +
            canal(Q0, 44) + groundRight(P.shine(-26, [[-34, 34, 'sp'], [-116, 44, 'sy'], [-206, 26, 'sr'], [-264, 26, 'sy'], [-428, 18, 'sb'], [-470, 34, 'so'], [-546, 30, 'sb']])) + groundMiddle(at(-320, -15, P.boat(126, '大阪')));
    },
    sm() {
        const G = -34;
        return middle(stars([[128, 18, 2.2], [160, 42], [184, 16], [260, 24], [330, 50, 1.2], [390, 28, 2.2], [470, 20]])) + groundMiddle(at(0, -136, moon(90, -12, 12) + cloud(-70, 12, 46) + cloud(172, 2, 40))) +
            groundMiddle(skyline(-560, 560, 14, 34, 13, 'far2', G), skyline(-560, 560, 8, 22, 4, 'far', G)) +
            groundMiddle(at(0, G, tiny([[-146, P.castle(), 0, 0.41], [-190, P.tree('pink'), 0, 0.4], [-102, P.tree('pink'), 0, 0.36],
                [-68, P.shops({ w: 58, h: 122, wall: 'lilac', awning: 'r', name: '居酒屋', seed: 27, signs: [['串焼', 'so', 10, 34]] })], [72, P.shops({ w: 58, h: 118, wall: 'cream', awning: 'g', name: '寿司', seed: 5, side: -1, signs: [['うどん', 'sy', 10, 40]] })], [112, P.tsutenkaku(), 0, 0.41], [160, P.office({ w: 78, h: 60, wall: 'coral', seed: 14, side: 0 })], [161, P.octopus(), -32, 0.46],
                [204, P.shops({ w: 60, h: 116, wall: 'lilac', awning: 'b', name: '喫茶', seed: 12, top: '音楽', topFill: 'sp' })], [246, P.shops({ w: 58, h: 128, wall: 'rose', awning: 'r', name: 'ラーメン', seed: 23, signs: [['ホテル', 'sv', 12, 38]] })], [290, P.shops({ w: 58, h: 106, wall: 'mint', awning: 'g', name: '書店', seed: 21, signs: [['本', 'sb', 12, 17]] })], [330, P.tree('pink')], [368, P.shops({ w: 60, h: 130, wall: 'cream', awning: 'b', name: '洋食', seed: 25, signs: [['歌', 'sp', 12, 17]] })], [410, P.shops({ w: 60, h: 112, wall: 'lilac', awning: 'r', name: 'カフェ', seed: 31 })], [452, P.tree('green')], [490, P.shops({ w: 60, h: 124, wall: 'rose', awning: 'g', name: '寿司', seed: 33 })],
                [-232, P.stall({ w: 100, name: 'たこ焼き' }), 0, 0.54], [-290, P.stall({ w: 100, name: '串焼', color: 'b', fill: 'sb' }), 0, 0.54], [-338, P.tree('green'), 0, 0.5], [-376, P.shops({ w: 60, h: 118, wall: 'cream', awning: 'g', name: 'カフェ', seed: 35, signs: [['花', 'sp', 12, 17]] })], [-418, P.shops({ w: 60, h: 130, wall: 'mint', awning: 'r', name: 'ラーメン', seed: 37 })], [-458, P.tree('pink')], [-496, P.shops({ w: 60, h: 110, wall: 'lilac', awning: 'b', name: '書店', seed: 39 })]]) + lamps(-52, -52, 56, -50, 5, { sag: 5, s: 0.44 }) +
                tiny([[-14, stand(0, 0, 1, Q.uniform({ right: ['M13 10C22 8 28 2 30 -6', 30, -8] }), Q.hana({ eyes: 'smile', front: Q.headphones() })), 1, 0.66], [30, Q.tanuki({ phones: true }), 1, 0.68]]) + Q.note(-48, -70, 0.62, 'r', true) + Q.note(46, -72, 0.55, 'b'))) +
            canal(G, 34) + groundMiddle(P.shine(-18, [[160, 24, 'sr'], [204, 20, 'sp'], [112, 14, 'sy'], [-68, 18, 'so'], [290, 18, 'sb']]), at(-150, -12, P.boat(124, '大阪'), 0, 0.62), from(700, at(330, -12, P.boat(124, '大阪'), 0, 0.62)));
    }
};

/* ───── AI Sensei: Kyoto ───── */
const kyoto = {
    sky: ['#dfe0fb', '#1c2150'], own: { hill: ['#b9dcc4', '#263a68'], hill2: ['#93cba6', '#1f3158'], far: ['#cbcff5', '#2a3170'], cl: ['#ffffff', '#343d7c'] },
    lg() {
        const EDGE = -216;
        const hana = stand(0, 0, 0.8, Q.wagasa(26, 4, 1.05, 10) + Q.kimono({ cloth: 'p', right: 'up' }), Q.hana({ style: 'buns', mouth: 'smile' })), fox = at(0, 0, Q.fox(), 0, 0.98);
        return middle(stars([[-790, 40, 2.4], [-700, 90], [-350, 60, 1.2], [-120, 20, 2.4], [40, 44], [160, 18], [440, 40, 2.4], [560, 74], [700, 28], [790, 90, 1.2], [-620, 22]]), moon(-440, 48, 22), cloud(-660, 34, 110), cloud(70, 24, 96), cloud(690, 44, 120)) +
            groundMiddle(P.hills([[-1300, -210], [-930, -262], [-640, -226], [-300, -268], [0, -238], [330, -306], [600, -240], [900, -276], [1300, -220]], 'hill'),
                at(322, -270, halo(0, 0, 38, 'flame', 0.16) + words('大', 0, 0, 46, { font: 'k', color: pick('w', 'flame') })),
                P.hills([[-1300, -170], [-860, -196], [-560, -232], [-200, -222], [150, -230], [520, -224], [800, -206], [1300, -180]], 'hill2'),
                // Trái: tháp năm tầng và phố trà
                from(1400, put([[-804, P.machiya({ wall: 'lampw', text: '寿', cloth: 'r', lamp: 'lamp', board: '蕎麦' })], [-664, P.machiya({ board: '抹茶', turn: true })]])),
                put([[-540, P.pagoda()], [-604, P.tree('pink'), 0, 0.86], [-628, P.bush(56)], [-468, P.toro()]]),
                // Phải: nghìn cổng torii, rừng tre
                from(1240, [[700, 250, 10], [724, 214, -8], [752, 262, 12], [786, 226, 8], [815, 256, -10], [842, 230, 6]].map(([x, h, bend]) => at(x, 0, P.bamboo(h, bend))).join('')),
                put([[560, P.toriiTunnel(), 0, 1.12], [676, P.toro(), 0, 1.05], [726, P.tree('red'), 0, 0.72], [800, P.tea(), 0, 0.96]]),
                // Trên mép khung chat
                put([[-392, P.tree('pink'), EDGE, 0.78], [-300, hana, EDGE], [-222, fox, EDGE], [236, P.toro(), EDGE, 0.86], [396, P.tree('pink'), EDGE, 0.84], [352, P.bush(48), EDGE + 1]]), Q.bubble(-128, EDGE - 62, 92, 28, '聞いてね!', { tail: -1, size: 13 })) +
            street(7, 'stone');
    },
    sm() {
        const G = -26;
        return middle(stars([[-430, 20], [-310, 34, 2.2], [-196, 18], [-30, 14, 1.2], [70, 30, 2.2], [190, 14], [260, 18], [380, 30, 2.2], [470, 20]])) + groundMiddle(at(0, -140, moon(-78, 22, 12) + cloud(-194, 18, 50) + cloud(96, 10, 44) + from(700, cloud(330, 14, 70)))) +
            groundMiddle(P.hills([[-560, -58], [-400, -84], [-240, -62], [-60, -88], [120, -66], [262, -108], [400, -70], [560, -88]], 'hill'), at(262, -84, halo(0, 0, 18, 'flame', 0.16) + words('大', 0, 0, 24, { font: 'k', color: pick('w', 'flame') })), P.hills([[-560, -44], [-300, -58], [-60, -48], [160, -60], [360, -46], [560, -56]], 'hill2')) +
            groundMiddle(at(0, G, tiny([[-182, P.machiya({ board: '抹茶', turn: true }), 0, 0.52], [-132, P.pagoda(), 0, 0.4], [-98, P.tree('pink'), 0, 0.46], [-256, P.machiya({ wall: 'lampw', text: '寿', cloth: 'r', lamp: 'lamp', board: '蕎麦' }), 0, 0.52], [-312, P.tree('red'), 0, 0.5], [-354, P.toro(), 0, 0.7], [-420, P.machiya({ wall: 'mint', text: '酒', cloth: 'g2' }), 0, 0.52], [-482, P.tree('pink'), 0, 0.56],
                [142, P.toriiTunnel(), 0, 0.64], [214, P.toro(), 0, 0.7], [250, P.tree('pink'), 0, 0.5], [446, P.tea(), 0, 0.62], [500, P.tree('red'), 0, 0.56]]) + [[330, 92, 6], [346, 78, -5], [362, 96, 6], [380, 84, 5], [394, 92, -6]].map(([x, h, bend]) => at(x, 0, P.bamboo(h, bend), 0, 1)).join('') +
                tiny([[-46, stand(0, 0, 1, Q.wagasa(26, 4, 1.05, 10) + Q.kimono({ cloth: 'p', right: 'up' }), Q.hana({ style: 'buns', mouth: 'smile' })), 0, 0.68], [10, Q.fox(), 0, 0.78]]) + Q.bubble(52, -70, 62, 20, '聞いてね!', { tail: -1, size: 9.6 }))) + ground(rect(-10, G, 4200, 40, 'stone'));
    }
};

/* ───── Ôn/thi JLPT: núi Phú Sĩ ───── */
const fuji = {
    sky: ['#cdeee4', '#14294f'], own: { hill: ['#a5d9b0', '#24506a'], hill2: ['#86c79a', '#1d4359'], cl: ['#ffffff', '#2f4a7c'], fuji: ['#8ea1e4', '#3f4d9e'] },
    lg() {
        const EDGE = -40;
        const hana = stand(0, 0, 0.8, Q.uniform({ right: ['M13 10C22 8 28 0 28 -10', 28, -13] }), Q.hana({ front: Q.headband('合格') })), shiba = at(0, 0, Q.shiba({ band: '必勝' }), 0, 0.88);
        return across(72, stars([[-330, 40, 2.4], [-240, 24], [-150, 60, 1.2], [70, 20, 2.4], [150, 70, 1.2], [272, 18], [320, 60, 2.4], [400, 30]]), moon(216, 50, 22), cloud(-262, 62, 104), from(1240, stars([[-400, 70, 1.2]]) + cloud(120, 26, 72))) + middle(stars([[-810, 30], [-690, 60, 2.4], [-640, 24, 1.2]]), from(1560, cloud(-690, 30, 84))) +
            groundAt(72, at(0, -20, P.fuji(), 0, 0.88)) +
            groundMiddle(P.hills([[-1300, -44], [-980, -60], [-700, -50], [-420, -54], [-100, -36], [240, -46], [560, -42], [860, -62], [1300, -44]], 'hill')) +
            groundMiddle(from(1560, put([[-752, P.pagoda(), 0, 0.8], [-822, P.tree('pink'), 0, 0.9], [-690, P.tree('pink'), 0, 0.98], [-648, P.bush(58)], [-778, P.bush(50)]]))) +
            groundAt(72, put([[126, P.daruma(), EDGE + 1, 0.56], [186, hana, EDGE], [246, shiba, EDGE]]), from(1560, put([[-404, P.emaRack(), EDGE, 0.92], [-340, P.pineTree(), EDGE, 0.8]]))) +
            groundRight(from(1560, put([[-96, P.torii(), 0, 1.04], [-6, P.tree('pink'), 0, 1.05], [-130, P.toro()], [-62, P.toro()], [-176, P.bush(54)]]))) +
            street(8, 'g3');
    },
    sm() {
        const G = -28;
        return middle(upto(700, stars([[44, 18, 1.2], [92, 32, 2.2], [146, 16], [186, 40]])), from(700, stars([[-120, 28, 1.2], [20, 20], [130, 34, 2.2], [214, 18], [290, 44], [380, 26, 2.2], [470, 20]]))) + groundMiddle(at(0, -150, moon(92, 18, 13) + cloud(-140, 26, 54) + from(700, cloud(300, 14, 70) + cloud(-360, 10, 64)))) +
            groundMiddle(at(-32, G, P.fuji({ w: 480, h: 106 }), 0, 0.82), P.hills([[-560, -44], [-400, -58], [-260, -38], [-40, -30], [160, -38], [360, -56], [560, -42]], 'hill')) +
            groundMiddle(at(0, G, tiny([[82, P.daruma(), 1, 0.36], [116, stand(0, 0, 1, Q.uniform({ right: ['M13 10C22 8 28 0 28 -10', 28, -13] }), Q.hana({ front: Q.headband('合格') })), 0, 0.68], [156, Q.shiba({ band: '必勝' }), 0, 0.7], [-184, P.tree('pink'), 0, 0.46],
                [-256, P.pagoda(), 0, 0.42], [-300, P.tree('pink'), 0, 0.6], [-350, P.toro(), 0, 0.66], [-396, P.pineTree(), 0, 0.76], [-456, P.tree('pink'), 0, 0.62]]) +
                from(480, tiny([[244, P.torii(), 0, 0.6], [204, P.toro(), 0, 0.66], [306, P.tree('pink'), 0, 0.62], [366, P.emaRack(), 0, 0.72], [424, P.pineTree(), 0, 0.72], [476, P.tree('pink'), 0, 0.6]])))) + ground(rect(-10, G, 4200, 40, 'g3'));
    }
};

/* ───── Khám phá bộ thẻ: cổng nước Miyajima ───── */
const miyajima = {
    sky: ['#ffdcc6', '#231f52'], own: { hill: ['#f3b9a4', '#332c6b'], hill2: ['#9fd0b0', '#27456a'], cl: ['#ffffff', '#423a80'], sea: ['#8fd3ea', '#27488f'], sea2: ['#6cc0e0', '#20397a'], sea3: ['#b9e6f3', '#33589f'] },
    lg() {
        const hana = stand(0, 0, 0.8, Q.traveler(), Q.hana({ front: Q.beret() })), deer = at(0, 0, Q.deer(), 0, 0.84);
        return right(stars([[-40, 60], [-180, 24, 2.4], [-280, 40, 1.2], [-420, 22], [-480, 20]]), from(1240, stars([[-620, 26, 2.4], [-700, 60, 1.2]]) + moon(-540, 46, 21), cloud(-650, 58, 100)), cloud(-376, 18, 84), cloud(-186, 34, 90)) + middle(stars([[-800, 30], [-700, 66, 1.2], [-580, 24, 2.4]]), from(1560, cloud(-690, 44, 110))) +
            groundMiddle(P.hills([[-1300, -92], [-960, -78], [-640, -66], [-300, -72], [40, -70], [360, -98], [620, -150], [840, -190], [1300, -130]], 'hill')) +
            groundRight(P.hills([[-560, -50], [-420, -64], [-240, -104], [-70, -168], [90, -150], [300, -90]], 'hill2'), put([[-150, P.pineTree(), -92, 0.7], [-52, P.pagoda(), -112, 0.44], [-108, P.tree('red'), -92, 0.5]])) +
            groundMiddle(P.water(-56, { fill: 'sea3', len: 130, amp: 3 })) +
            groundRight(put([[-108, P.seaShrine(5), -38, 0.96]]), P.shine(-34, [[-376, 90, 'rl'], [-108, 24, 'glow'], [-64, 24, 'glow'], [-20, 24, 'glow']]), at(-376, -34, P.seaTorii(0.9)), from(1240, at(-610, -42, P.ferry()))) +
            groundMiddle(from(1560, put([[-752, path('M-74 6Q-60 -22 -20 -24T40 -14Q66 -10 78 6Z', 'stone') + put([[-22, P.pineTree(1.3), -20], [26, P.toro(), -13, 0.9]]), -36], [-560, P.sail2(), -40]]))) +
            groundMiddle(P.water(-30, { fill: 'sea', len: 120, amp: 5, phase: 40 }), P.ripple(-20, { len: 120, amp: 5, phase: 86, color: 'sea3', w: 3 })) +
            groundRight(path('M-282 6Q-262 -32 -196 -37T20 -44V20H-282Z', 'field'), oval(-238, -13, 9, 4, 'stone2', mid), put([[-204, hana, -34], [-148, deer, -36], [-24, P.toro(), -40, 0.92]])) +
            groundMiddle(P.water(-8, { fill: 'sea2', len: 110, amp: 5 })) + right(sunny(from(1240, put([[-522, P.gull(), 108], [-560, P.gull(0.8), 86]]))));
    },
    sm() {
        return middle(stars([[48, 20, 1.2], [112, 30, 2.2], [156, 14], [186, 44], [260, 22], [330, 46, 1.2], [384, 26, 2.2], [470, 20]])) + groundMiddle(at(0, -130, moon(82, 14, 12) + cloud(-160, 30, 48) + cloud(148, 16, 44))) +
            groundMiddle(P.hills([[-560, -52], [-400, -44], [-200, -40], [0, -44], [120, -66], [230, -96], [330, -84], [560, -60]], 'hill'), P.hills([[40, -30], [120, -46], [200, -76], [280, -90], [380, -70], [560, -58]], 'hill2'), tiny([[238, P.pagoda(), -72, 0.24], [186, P.tree('red'), -58, 0.34], [300, P.pineTree(), -66, 0.44], [420, P.tree('red'), -54, 0.4], [480, P.pineTree(), -54, 0.46]]),
                P.water(-34, { fill: 'sea3', len: 90, amp: 2 }), tiny([[164, P.seaShrine(6), -22, 0.52]]), P.shine(-18, [[-20, 44, 'rl']]), tiny([[-20, P.seaTorii(), -18, 0.52], [-146, P.ferry(), -24, 0.52]]),
                from(700, tiny([[-300, path('M-74 6Q-60 -22 -20 -24T40 -14Q66 -10 78 6Z', 'stone') + put([[-22, P.pineTree(1.3), -20], [26, P.toro(), -13, 0.9]]), -20, 0.62], [-420, P.sail2(), -24, 0.7]])),
                P.water(-16, { fill: 'sea', len: 84, amp: 3, phase: 30 }), path('M62 6Q76 -20 116 -24T560 -30V20H62Z', 'field'),
                tiny([[104, stand(0, 0, 1, Q.traveler(), Q.hana({ front: Q.beret() })), -20, 0.66], [146, Q.deer(), -22, 0.7], [230, P.toro(), -24, 0.7]]), P.water(-5, { fill: 'sea2', len: 78, amp: 3 }));
    }
};

/* ───── Dịch thuật: cảng Yokohama bên này, phố cổ Hội An bên kia ───── */
const harbour = {
    sky: ['#e9dbf7', '#241f54'], own: { hill: ['#cfc3ef', '#332d72'], hill2: ['#a9d8b8', '#2b4d74'], cl: ['#ffffff', '#40388a'], sea: ['#94d1f0', '#2c4796'], sea2: ['#74bfe6', '#253b80'], sea3: ['#c0e6f8', '#3a5aa8'], far: ['#d2c4ef', '#312a70'] },
    lg() {
        const EDGE = -184, hana = stand(0, 0, 0.82, Q.kimono({ cloth: 'p', right: 'out' }), Q.hana({ style: 'buns' })), cat = at(0, 0, Q.cat({ hat: Q.nonLa() }), 0, 1.02);
        return middle(stars([[-800, 30, 2.4], [-560, 24], [-470, 60, 1.2], [-330, 26, 2.4], [-60, 20], [60, 30, 1.2], [330, 22, 2.4], [440, 56], [560, 24], [680, 40, 2.4], [800, 22]]), moon(-262, 42, 20), cloud(150, 22, 84), cloud(600, 36, 120)) +
            groundMiddle(skyline(-1300, -180, 26, 66, 8, 'far', EDGE - 4), P.hills([[150, EDGE], [330, EDGE - 34], [520, EDGE - 62], [700, EDGE - 40], [900, EDGE - 74], [1300, EDGE - 30]], 'hill'), P.water(EDGE - 14, { fill: 'sea3', len: 130, amp: 2.5, deep: 300 }),
                at(-20, EDGE + 26, P.bayBridge(470), 0, 0.86), P.water(EDGE - 2, { fill: 'sea', len: 120, amp: 4, deep: 300, phase: 30 }),
                upto(1240, rect(-1300, EDGE + 50, 900, 140, 'stone')),
                // Yokohama
                put([[-484, P.sail(150), EDGE + 60], [-430, P.waveTower(36, 112, 'lilac', 3), EDGE + 30], [-388, P.waveTower(34, 90, 'rose', 5), EDGE + 30]]),
                from(1240, put([[-598, P.landmark(), -6, 1.06], [-556, P.waveTower(42, 196, 'ice', 1), 0]])),
                from(1400, put([[-706, P.wheel(), -4, 1.1], [-812, P.waveTower(44, 176, 'mint', 9)], [-856, P.waveTower(42, 144, 'cream', 11)], [-676, P.redBrick(5), 0, 0.98], [-812, P.tree('green'), 0, 0.72], [-772, P.bush(50)]])),
                // Hội An
                put([[486, P.oldHouse({ w: 92, h: 82, seed: 2 }), EDGE + 6, 0.92], [394, P.oldHouse({ w: 84, h: 70, seed: 4, vine: false }), EDGE + 6, 0.92]]),
                from(1240, put([[606, P.oldHouse({ w: 100, h: 96, seed: 1 }), -86, 1.02]])),
                from(1400, put([[826, P.oldHouse({ w: 104, h: 100, seed: 3 }), -70, 1.05], [716, P.oldHouse({ w: 96, h: 86, seed: 5, vine: false }), -78, 1.05]])),
                from(1240, P.water(-26, { fill: 'sea2', len: 110, amp: 4, from: 556, n: 6 }) + at(724, -24, P.japanBridge(250), 0, 1.02) + P.water(-12, { fill: 'sea', len: 110, amp: 4, from: 556, n: 6, phase: 0 }) + P.shine(-8, [[640, 40, 'sr'], [700, 30, 'sy'], [790, 40, 'sr']]) + at(628, -10, P.lilyBoat())),
                put([[-150, hana, EDGE], [132, cat, EDGE]]), Q.bubble(-68, EDGE - 72, 92, 30, 'こんにちは', { tail: -1, size: 14 }), Q.bubble(48, EDGE - 50, 82, 30, 'Xin chào', { tail: 1, size: 14 }),
                [[258, EDGE - 84, 0.8, 'sr', 0], [290, EDGE - 76, 0.8, 'sy', 1], [322, EDGE - 68, 0.8, 'sb', 2]].map(([x, y, s, c, k]) => P.silk(x, y, s, c, k)).join('') + post(232, EDGE, 112) + line(`M232 ${EDGE - 110}Q296 ${EDGE - 90} 352 ${EDGE - 76}`, 1.6)) + from(1240, groundMiddle(rect(-1300, -8, 800, 20, 'stone2')));
    },
    sm() {
        const G = -26;
        return middle(stars([[-430, 20], [-388, 40, 2.2], [-196, 12], [-100, 14, 1.2], [122, 16, 2.2], [190, 30], [260, 18], [380, 30, 2.2], [470, 20]])) + groundMiddle(at(0, -140, from(700, moon(-222, 18, 13) + cloud(-330, 12, 70) + cloud(330, 6, 64)) + cloud(76, 4, 40))) +
            groundMiddle(skyline(-560, -60, 24, 50, 13, 'far', G), P.hills([[60, -34], [160, -58], [280, -46], [400, -74], [560, -50]], 'hill'), P.water(G - 12, { fill: 'sea3', len: 90, amp: 2 }), at(0, G + 6, P.bayBridge(300), 0, 0.5), P.water(G - 4, { fill: 'sea', len: 84, amp: 2.4, phase: 20 })) +
            groundMiddle(at(0, G, tiny([[-144, P.wheel(), 0, 0.48], [-94, P.landmark(), 0, 0.42], [-196, P.waveTower(44, 170, 'mint', 9), 0, 0.46], [-226, P.sail(150), 0, 0.5], [-262, P.waveTower(42, 144, 'rose', 11), 0, 0.5], [-314, P.redBrick(5), 0, 0.6], [-376, P.tree('green'), 0, 0.5], [-428, P.lighthouse(), 0, 0.72], [-480, P.liner(), 2, 0.5],
                [118, P.oldHouse({ w: 92, h: 82, seed: 2 }), 0, 0.6], [176, P.oldHouse({ w: 84, h: 70, seed: 4, vine: false }), 0, 0.6], [286, P.japanBridge(250), -14, 0.62], [398, P.oldHouse({ w: 100, h: 96, seed: 1 }), 0, 0.6], [460, P.oldHouse({ w: 92, h: 78, seed: 3 }), 0, 0.6]]) +
                tiny([[-52, stand(0, 0, 1, Q.kimono({ cloth: 'p', right: 'out' }), Q.hana({ style: 'buns' })), 0, 0.68], [58, Q.cat({ hat: Q.nonLa() }), 0, 0.78]]) + Q.bubble(-3, -70, 62, 20, 'こんにちは', { tail: -1, size: 10 }) + Q.bubble(9, -42, 56, 20, 'Xin chào', { tail: 1, size: 10 }))) + groundMiddle(rect(-900, G, 800, 40, 'stone2'), rect(84, G, 800, 40, 'field'));
    }
};

/* ───── Ghép thẻ: phố lễ hội mùa hè ───── */
const matsuri = {
    sky: ['#bfe9ee', '#1a1d4e'], own: { hill: ['#a3dcd0', '#28336e'], hill2: ['#8fd0b4', '#223062'], cl: ['#ffffff', '#353b80'], far: ['#a9dfe6', '#262b66'] },
    lg() {
        const EDGE = -112, hana = stand(0, 0, 0.8, Q.kimono({ cloth: 'b2', obi: 'r', right: 'out' }), Q.hana({ style: 'buns', eyes: 'smile' })) + at(24, -34, P.goldfishBag(), 0, 0.8);
        return middle(stars([[-820, 24], [-640, 40, 2.4], [-480, 20], [-250, 26, 1.2], [260, 22, 2.4], [470, 18], [640, 30, 1.2], [800, 26, 2.4]]), P.firework(-700, 62, 50, 'sr', 'sy'), P.firework(700, 56, 46, 'sb', 'sp'), P.firework(-330, 40, 34, 'sg', 'sy'), P.firework(372, 36, 32, 'so', 'sb'), sunny(moon(704, 52, 22)), sunny(cloud(-690, 40, 110))) +
            groundMiddle(P.hills([[-1300, -120], [-900, -158], [-620, -132], [-280, -150], [60, -134], [420, -154], [720, -136], [980, -162], [1300, -120]], 'hill')) +
            groundMiddle(from(1400, put([[-742, P.torii(), 0, 1.12], [-838, P.tree('green'), 0, 1.1], [-648, P.tree('green'), 0, 0.9], [-690, P.toro()], [-796, P.toro()], [646, P.tree('green'), 0, 0.92], [852, P.tree('green'), 0, 1.1], [736, P.stall({ w: 112, name: 'かき氷', color: 'b', fill: 'sb', lamps: 4 }), 0, 1.1], [816, P.banner('氷', 'b', 60)]])),
                post(-590, EDGE, 122) + post(590, EDGE, 122) + lamps(-590, EDGE - 118, -40, EDGE - 112, 11) + lamps(40, EDGE - 112, 590, EDGE - 118, 11),
                put([[-556, P.banner('まつり', 'r', 82), EDGE], [-474, P.stall({ w: 104, name: 'たこ焼き', color: 'r' }), EDGE, 0.86], [-350, P.stall({ w: 104, name: '金魚すくい', color: 'b', fill: 'sb' }), EDGE, 0.86], [-262, P.banner('夏', 'b', 60), EDGE]]),
                put([[0, P.yagura(), EDGE, 0.73], [-182, hana, EDGE], [-112, Q.rabbit(), EDGE, 0.92], [104, Q.shiba(), EDGE, 0.88], [164, Q.fox({ robe: 'r', glasses: false }), EDGE, 0.86]]),
                put([[238, P.banner('祭', 'y', 60), EDGE], [350, P.stall({ w: 104, name: 'お面', color: 'g', fill: 'sg' }), EDGE, 0.86], [474, P.stall({ w: 104, name: 'わたあめ', color: 'r', fill: 'sp' }), EDGE, 0.86], [548, P.banner('まつり', 'r', 82), EDGE]])) +
            street(8, 'field');
    },
    sm() {
        const G = -26;
        return middle(stars([[-430, 20], [-310, 34, 2.2], [-60, 14, 1.2], [260, 18], [470, 20]])) + groundMiddle(at(0, -140, P.firework(-96, 26, 24, 'sr', 'sy') + P.firework(92, 22, 22, 'sb', 'sp') + from(700, P.firework(-330, 30, 28, 'so', 'sb') + P.firework(330, 28, 28, 'sg', 'sy')) + sunny(moon(92, 24, 13) + cloud(-100, 20, 50) + from(700, cloud(330, 14, 70) + cloud(-330, 12, 64))))) +
            groundMiddle(P.hills([[-560, -50], [-380, -66], [-200, -48], [0, -62], [180, -50], [360, -68], [560, -50]], 'hill')) +
            groundMiddle(at(0, G, lamps(-560, -92, -24, -78, 14, { sag: 7, s: 0.5 }) + lamps(24, -78, 560, -92, 14, { sag: 7, s: 0.5 }) + tiny([[-150, P.stall({ w: 104, name: 'たこ焼き', color: 'r' }), 0, 0.6], [0, P.yagura(), 0, 0.54], [152, P.stall({ w: 104, name: 'お面', color: 'g', fill: 'sg' }), 0, 0.6],
                [-198, P.banner('まつり', 'r', 82), 0, 0.72], [192, P.banner('祭', 'y', 70), 0, 0.72], [-256, P.stall({ w: 104, name: '金魚すくい', color: 'b', fill: 'sb' }), 0, 0.6], [-338, P.torii(), 0, 0.6], [-414, P.tree('green'), 0, 0.62], [-470, P.stall({ w: 104, name: '焼そば', color: 'r', fill: 'so' }), 0, 0.6], [256, P.stall({ w: 104, name: 'わたあめ', color: 'r', fill: 'sp' }), 0, 0.6], [334, P.tree('green'), 0, 0.62], [400, P.stall({ w: 104, name: 'かき氷', color: 'b', fill: 'sb' }), 0, 0.6], [470, P.tree('green'), 0, 0.62]]) +
                tiny([[-84, stand(0, 0, 1, Q.kimono({ cloth: 'b2', obi: 'r', right: 'out' }), Q.hana({ style: 'buns', eyes: 'smile' })) + at(24, -34, P.goldfishBag(), 0, 0.8), 0, 0.66], [-42, Q.rabbit(), 0, 0.68], [48, Q.shiba(), 0, 0.72], [90, Q.fox({ robe: 'r', glasses: false }), 0, 0.7]]))) + ground(rect(-10, G, 4200, 40, 'field'));
    }
};

/* ───── Tạo bộ thẻ: làng tuyết Shirakawa ───── */
const shirakawa = {
    sky: ['#d3e9f7', '#182449'], own: { far: ['#b7d3ee', '#2b3b76'], hill: ['#a8d2c6', '#264a63'], hill2: ['#8fc3b2', '#1f3d55'], cl: ['#ffffff', '#30437c'], ice: ['#a9daf2', '#33589f'] },
    lg() {
        const EDGE = -178, hana = stand(0, 0, 0.84, Q.happi({ right: ['M13 10C22 8 28 0 28 -10', 28, -13] }), Q.hana({ style: 'tails', eyes: 'smile' }));
        const peak = (x, y, w, h) => path(`M${x - w} ${y}L${x} ${y - h}L${x + w} ${y}Z`, 'far', bare) + path(`M${x} ${y - h}L${x + w * 0.42} ${y - h * 0.58}L${x + w * 0.2} ${y - h * 0.66}L${x + w * 0.06} ${y - h * 0.5}L${x - w * 0.12} ${y - h * 0.68}L${x - w * 0.4} ${y - h * 0.6}Z`, 'snow', bare);
        const flakes = (list, r = 2.6) => `<g ${bare}>${list.map(([x, y]) => dot(x, y, r, 'snow')).join('')}</g>`;
        return middle(stars([[-800, 40, 2.4], [-640, 24], [-520, 70, 1.2], [-330, 30, 2.4], [-60, 22], [120, 40, 1.2], [420, 24, 2.4], [600, 60], [760, 30, 2.4]]), moon(-430, 46, 22), cloud(-620, 40, 120), cloud(250, 30, 100), from(1400, cloud(750, 60, 110))) +
            groundMiddle(peak(-700, -120, 260, 150), peak(-420, -120, 220, 120), peak(600, -120, 300, 164), peak(330, -120, 220, 116), peak(850, -120, 200, 110), P.hills([[-1300, -190], [-900, -226], [-560, -196], [-240, -218], [80, -200], [420, -222], [760, -198], [1300, -214]], 'hill'),
                [[-860, 50], [-770, 62], [-680, 48], [-590, 60], [-500, 46], [-120, 0], [420, 44], [500, 56], [590, 46], [680, 60], [770, 50], [860, 62]].map(([x, h], i) => h ? at(x, -184 - (i * 53 % 18), P.cedar(h)) : '').join(''),
                P.hills([[-1300, -80], [-860, -104], [-640, -96], [-420, -176], [-200, -188], [0, -182], [200, -188], [400, -178], [640, -98], [860, -106], [1300, -80]], 'snow'),
                from(1240, put([[-566, P.gassho(), -4, 1.24], [570, P.gassho({ seed: 3 }), -4, 1.24]])),
                from(1400, put([[-768, P.gassho({ w: 130, h: 126, seed: 5 }), -30, 1.04], [772, P.gassho({ w: 130, h: 126, seed: 8 }), -34, 1.04], [-672, P.cedar(120)], [672, P.cedar(112)], [842, P.cedar(130), -6], [-844, P.cedar(136), -4], [-690, P.toro(), 2], [694, P.waterMill(), -2, 1.05]])),
                put([[-446, P.cedar(96), -2], [446, P.cedar(88), -2], [-424, P.toro(), 0, 0.9]]),
                // Trên mép khung chọn: phơi thẻ mới viết lên dây
                put([[-356, P.cedar(82), EDGE + 1], [-318, P.cedar(60), EDGE + 1], [346, P.cedar(86), EDGE + 1], [306, P.cedar(62), EDGE + 1]]),
                line(`M-176 ${EDGE}V${EDGE - 92}M200 ${EDGE}V${EDGE - 92}`, 6) + line(`M-176 ${EDGE}V${EDGE - 92}M200 ${EDGE}V${EDGE - 92}`, 2.4, 'wd3'),
                P.cardLine(-176, 200, EDGE - 86, [['花', 'p2'], ['鳥', 'paper'], ['風', 'b2'], ['月', 'y'], ['雪', 'paper'], ['夢', 'p2']]),
                put([[-228, hana, EDGE], [250, Q.tanuki({ apron: 'a' }), EDGE, 0.92]]), at(-280, EDGE, Q.snowman())) +
            ground(path('M-10 -10H4200V20H-10Z', 'snow')) + middle(flakes([[-820, 90], [-740, 150], [-660, 60], [-590, 130], [-480, 40], [-300, 90], [-250, 26], [-110, 60], [20, 24], [90, 74], [180, 20], [300, 80], [390, 48], [480, 110], [560, 34], [660, 120], [740, 70], [820, 140]]), flakes([[-780, 60], [-560, 90], [-420, 110], [-150, 30], [60, 50], [230, 60], [420, 90], [620, 70], [800, 50]], 1.8));
    },
    sm() {
        const G = -26, flakes = list => `<g ${bare}>${list.map(([x, y, r = 1.8]) => dot(x, y, r, 'snow')).join('')}</g>`;
        const peak = (x, y, w, h) => path(`M${x - w} ${y}L${x} ${y - h}L${x + w} ${y}Z`, 'far', bare) + path(`M${x} ${y - h}L${x + w * 0.42} ${y - h * 0.58}L${x + w * 0.2} ${y - h * 0.66}L${x + w * 0.06} ${y - h * 0.5}L${x - w * 0.12} ${y - h * 0.68}L${x - w * 0.4} ${y - h * 0.6}Z`, 'snow', bare);
        return middle(stars([[-430, 20], [-236, 24, 2.2], [-150, 12], [-24, 16, 1.2], [80, 12, 2.2], [260, 18], [380, 30, 2.2], [470, 20]])) + groundMiddle(at(0, -140, moon(-62, 20, 12) + from(700, cloud(-300, 10, 64) + cloud(320, 8, 64)))) +
            groundMiddle(peak(-250, -30, 150, 86), peak(-60, -30, 130, 78), peak(190, -30, 160, 90), peak(420, -30, 130, 80), P.hills([[-560, -56], [-380, -70], [-180, -54], [20, -66], [220, -52], [400, -68], [560, -54]], 'hill'), P.hills([[-560, -36], [-300, -42], [-60, -34], [200, -42], [420, -34], [560, -40]], 'snow')) +
            groundMiddle(at(0, G, tiny([[-190, P.cedar(110), 0, 0.62], [-126, P.gassho(), 0, 0.62], [-70, P.cedar(96), 0, 0.6], [158, P.gassho({ w: 130, h: 126, seed: 5 }), 0, 0.6], [212, P.cedar(110), 0, 0.62], [-262, P.gassho({ w: 130, h: 126, seed: 8 }), 0, 0.62], [-320, P.cedar(120), 0, 0.62], [-350, P.toro(), 0, 0.7], [-420, P.gassho({ seed: 3 }), 0, 0.62], [-486, P.cedar(110), 0, 0.62], [262, P.waterMill(), 0, 0.7], [300, P.cedar(100), 0, 0.62], [368, P.gassho({ seed: 6 }), 0, 0.62], [434, P.cedar(120), 0, 0.62], [486, P.cedar(90), 0, 0.62]]) +
                post(10, 0, 62) + post(108, 0, 62) + P.cardLine(10, 108, -58, [['花', 'p2'], ['月', 'y'], ['夢', 'b2']]).replaceAll('stroke-width="1"', 'stroke-width=".8"') + tiny([[-30, stand(0, 0, 1, Q.happi({ right: ['M13 10C22 8 28 0 28 -10', 28, -13] }), Q.hana({ style: 'tails', eyes: 'smile' })), 0, 0.68], [58, Q.snowman(), 0, 0.62]]))) + ground(rect(-10, G, 4200, 40, 'snow')) + middle(flakes([[-160, 40], [-110, 16, 2.2], [-20, 30], [40, 14, 2.2], [130, 26], [170, 50], [-240, 30, 2.2], [-380, 50], [-460, 24, 2.2], [250, 40], [340, 20, 2.2], [450, 44]]));
    }
};

/* ───── Trang chủ: công viên ngắm hoa anh đào, không có người ───── */
// Màu chung của hai cảnh vườn. Màu hoa lá đọc theo tên: chữ đầu là loại cây (f anh đào, l phong đỏ, o phong cam, g phong vàng, h rặng cây xa),
// chữ sau là chỗ trên cành (a cánh sáng, b cánh khuất, c kẽ tối, d nhụy), số càng lớn càng gần ánh sáng.
const garden = {
    barkl: ['#8f655a', '#94608a'], twig: ['#6a4440', '#3a2142'], vine: ['#b5707c', '#5a2f63'],
    ha1: ['#f4a9bf', '#6a357f'], hb1: ['#ef9ab3', '#5a2c72'], hc1: ['#eea2b9', '#45235f'], ha2: ['#f9c6d4', '#8e4a92'], hb2: ['#f4afc3', '#74397c'], hc2: ['#ec95b0', '#55296b'], ha3: ['#fde3ea', '#c070b0'], hb3: ['#f9c6d4', '#94508f'], hc3: ['#f0a5bb', '#6a357f'],
    fa1: ['#f7b3c6', '#8e4a8c'], fb1: ['#ee93ae', '#74397c'], fc1: ['#cf6286', '#4a2668'], fd1: ['#b84a6d', '#b867a4'], fa2: ['#fbc8d6', '#c0609e'], fb2: ['#f5a9bf', '#9a4b90'], fc2: ['#dd7b99', '#5f2f7a'], fd2: ['#c9587b', '#f0a0cc'],
    fa3: ['#ffe1e9', '#f08fc0'], fb3: ['#fbc6d4', '#d56aa6'], fc3: ['#e88da8', '#86407f'], fd3: ['#d86a8a', '#ffe9f3'], fa4: ['#ffffff', '#ffd2e6'], fb4: ['#ffe6ed', '#ff9ecb'], fc4: ['#ee9fb6', '#b64f94'], fd4: ['#e0718f', '#ff5f9f'],
    la1: ['#a82c30', '#6b1e3c'], lb1: ['#8f2430', '#57193a'], lc1: ['#64182a', '#2c1236'], la2: ['#c93a34', '#a32a3c'], lb2: ['#ad2e33', '#83213c'], lc2: ['#7a1f2c', '#431638'], la3: ['#e2503f', '#d8433a'], lb3: ['#c93a34', '#b2303c'], lc3: ['#96282f', '#5e1b3a'],
    la4: ['#f0704c', '#f2643c'], lb4: ['#e2503f', '#d8433a'], lc4: ['#b5352f', '#7a2238'], la5: ['#f9a05c', '#ffa43f'], lb5: ['#f07a4c', '#f2703c'], lc5: ['#c94a35', '#9c2f38'],
    oa1: ['#c4552a', '#7a3236'], ob1: ['#ab4426', '#65293a'], oc1: ['#7d2e1f', '#331636'], oa2: ['#dc6a2e', '#b04d32'], ob2: ['#c4552a', '#8f3c36'], oc2: ['#8f3822', '#4c1d38'], oa3: ['#ee8636', '#e47a35'], ob3: ['#dc6a2e', '#c25a34'], oc3: ['#ab4426', '#6c2a38'],
    oa4: ['#f8a245', '#ff9d3c'], ob4: ['#ee8636', '#e88036'], oc4: ['#c4552a', '#8f3c36'], oa5: ['#fdc463', '#ffd063'], ob5: ['#f8a245', '#ffab45'], oc5: ['#dc6a2e', '#b85a32'],
    ga1: ['#c98a2b', '#6e4a38'], gb1: ['#b07325', '#5a3b3a'], gc1: ['#855022', '#2f2038'], ga2: ['#dfa237', '#a67238'], gb2: ['#c98a2b', '#85583a'], gc2: ['#9a6126', '#47303a'], ga3: ['#f0bb47', '#dca040'], gb3: ['#dfa237', '#b97f3c'], gc3: ['#b5762a', '#6b4638'],
    ga4: ['#fbd062', '#ffc94f'], gb4: ['#f0bb47', '#e3a741'], gc4: ['#cf8f2f', '#8c5f38'], ga5: ['#ffe596', '#ffe995'], gb5: ['#fbd062', '#ffd062'], gc5: ['#e2a53b', '#b98a3c'],
    bark: ['#6b4540', '#5c3a5c'], bd: ['#f08dab', '#8e4a8c'], bl: ['#ffffff', '#ffdcea'], ba: ['#ffffff', '#fff6fa'], bf: ['#ee7f9f', '#ff6fa8'], bh: ['#ffd95c', '#ffe071'], bon: ['#ffe9ef', '#ffe2a0'], swan: ['#dfe5fa', '#a9b3e6'],
    cabin: ['#a9ddf5', '#ffe9a6'], glow: ['#ffd95c', '#ffb45e']
};
const hanami = {
    sky: ['#c4e5f7', '#2c1850'], own: { ...garden, cl: ['#ffffff', '#4b3078'], lawn: ['#b9dfa8', '#2f5668'], lawn2: ['#93cb94', '#254659'], sea: ['#a5dcf0', '#2d3b86'], sea2: ['#86cbe8', '#232f72'], sea3: ['#d3eef8', '#4a5cb0'], st: ['#ffffff', '#ffe3f0'], lawnl: ['#b9dfa8', '#477f7c'], lawnh: ['#b9dfa8', '#86b98a'], petal2: ['#fdeaf0', '#e483b4'] },
    lg() {
        const FAR = -122, small = [1, 2, 3].map(k => G.stamp('t' + k, T.far('mini', { w: 92, h: 58, seed: k }))), row = [1, 2].map(k => G.stamp('h' + k, T.haze('mini', 'h', { seed: k }))), willow = G.stamp('w', T.weeping({ w: 480, h: 316 })), lone = G.stamp('p1', T.cherry({ w: 330, h: 286, seed: 5 })), mate = G.stamp('p2', T.cherry({ w: 350, h: 262, seed: 1 }));
        const lawn = 'M-1300 20V-74Q-900 -84 -700 -82Q-520 -86 -420 -64Q-350 -50 -326 -20V20Z', bank = 'M124 20Q146 -52 230 -62Q420 -76 700 -64Q1000 -56 1300 -70V20Z';
        return T.flora('sakura', 'strand', 'mini') + [...small, ...row, willow, lone, mate].map(k => k.def).join('') + right(stars([[-20, 26, 2.4], [-420, 20]]), from(1200, stars([[-470, 60, 1.2]]))) + middle(from(1200, moon(66, 58, 22) + stars([[-30, 24, 2.4], [150, 30], [130, 100, 1.2], [-20, 108]])), stars([[-560, 26], [-440, 44, 1.2], [-330, 22, 2.4], [-180, 36], [-800, 30], [-690, 18, 1.2]]), cloud(-236, 14, 84), from(1296, cloud(142, 26, 64)), from(1560, cloud(740, 22, 96))) +
            sink(270, 106,
            groundMiddle(Array.from({ length: 11 }, (_, i) => row[i % 2].put(-1300 + i * 238, FAR + 2)).join('')),
            groundMiddle([[-590, 0.72], [-520, 0.64, true], [-448, 0.74], [-372, 0.66], [-300, 0.72, true], [-226, 0.64], [-150, 0.74], [-78, 0.68, true]].map(([x, k, m], i) => small[i % 3].put(x, FAR + 2, k, m)).join('')),
            groundMiddle(path(`M-1300 ${FAR + 2}H1300V${FAR + 12}H-1300Z`, 'lawn2'), P.water(FAR + 12, { fill: 'sea', len: 130, amp: 1.6, deep: 200 }), P.ripple(FAR + 26, { len: 90, amp: 1.6, phase: 20, n: 30, color: 'sea3', w: 2.2 }), P.ripple(FAR + 54, { len: 120, amp: 2.4, phase: 60, color: 'sea3', w: 2.6 }), G.festoon(-620, -40, FAR + 4, 31, 7, { pool: FAR + 16 })),
            groundMiddle(path('M-108 20Q-100 -58 -72 -70Q-42 -78 -24 -52Q-12 -30 -10 20Z', 'lawn'), at(-62, -70, P.toro(), 0, 0.72), at(62, -70, G.archBridge({ w: 206, rise: 38 })), at(-246, -64, G.swan(0.86)), at(-158, -86, G.swan(0.58))),
            groundMiddle(path(lawn, 'lawn'), G.pools([[-566, -64, 66], [-398, -53, 62], [-816, -2, 60]]), put([[-566, G.bonbori(56), -66], [-486, G.picnic(), -52, 1.05], [-398, G.bonbori(56), -56]])),
            groundMiddle(path(bank, 'lawn'), G.pools([[672, -12, 62]])),
            groundMiddle(from(1296, willow.put(436, -20))) + groundRight(upto(1296, willow.put(-214, -20))),
            groundMiddle(from(2000, mate.put(-1130, -34, 0.94, true) + lone.put(1140, -34, 0.94, true))),
            groundMiddle(from(1400, T.litter('mini', 772, -8, 124, ['f1', 'f2', 'f3'], { seed: 3, n: 44 }) + T.litter('mini', -790, -10, 130, ['f1', 'f2', 'f3'], { seed: 5, n: 44 }) + mate.put(776, -10) + lone.put(-806, -12) + put([[672, G.bonbori(70), -14], [716, G.bench(), 2], [-674, P.tea(), 4], [-816, G.bonbori(70), -4]]))),
            groundMiddle(G.adrift([[-300, -84], [-210, -60, 4], [-120, -58], [-30, -92], [40, -58, 4], [150, -96], [210, -78, 4], [252, -92]], 'petal2')) + middle(from(1200, G.petals([[16, 60, 6, 20], [128, 84, 6, 60], [-26, 138, 5, -30], [6, 152, 5, 75], [-74, 160, 5, 10]]))));
    },
    sm() {
        const FAR = -112, small = [1, 2, 3].map(k => G.stamp('t' + k, T.far('mini', { w: 84, h: 50, seed: k }))), row = [1, 2].map(k => G.stamp('h' + k, T.haze('mini', 'h', { low: 11, high: 21, seed: k })));
        const lawn = 'M-520 20V-60Q-380 -72 -290 -68Q-196 -64 -160 -46Q-140 -32 -134 20Z';
        return T.flora('sakura', 'strand', 'mini') + [...small, ...row].map(k => k.def).join('') + groundRight(upto(740, stars([[-24, -206, 2.2], [-150, -178, 1.2]]))) + groundMiddle(upto(740, stars([[-170, -184, 1.2], [-122, -160, 2.2], [-96, -190], [6, -152, 1.2]]) + moon(-40, -166, 13))) + middle(from(740, moon(-22, 40, 16) + stars([[-74, 16, 2.2], [40, 26], [-250, 14], [30, 128, 2.2], [-130, 136], [-300, 140, 1.2]]))) +
            sink(270, 130,
            groundMiddle(Array.from({ length: 5 }, (_, i) => row[i % 2].put(-520 + i * 238, FAR + 2)).join('')),
            groundMiddle([[-440, 0.6], [-370, 0.56, true], [-306, 0.62], [-240, 0.56], [-176, 0.6, true], [-116, 0.54], [-58, 0.6], [2, 0.54, true], [60, 0.6]].map(([x, k, m], i) => small[i % 3].put(x, FAR + 2, k, m)).join('')),
            groundMiddle(path(`M-520 ${FAR + 2}H520V${FAR + 10}H-520Z`, 'lawn2'), P.water(FAR + 10, { fill: 'sea', len: 110, amp: 1.5, deep: 200, half: 520 }), P.ripple(FAR + 22, { len: 90, amp: 1.6, phase: 20, n: 12, color: 'sea3', w: 2.2 }), P.ripple(FAR + 46, { len: 110, amp: 2.2, phase: 60, n: 10, color: 'sea3', w: 2.4 }), G.festoon(-464, 96, FAR + 4, 27, 8, { pool: FAR + 14 })),
            groundMiddle(at(-34, -58, G.archBridge({ w: 146, rise: 28 })), at(66, -56, G.swan(0.6))),
            groundMiddle(path(lawn, 'lawn'), G.pools([[-172, -46, 46]]), put([[-172, G.bonbori(52), -46]]), from(600, at(-262, -46, G.picnic()))),
            groundRight(upto(740, path('M-120 20Q-110 -52 -64 -60Q-20 -64 20 -58V20Z', 'lawn') + at(-58, -40, T.weeping({ w: 292, h: 180, seed: 2, ink: 3.6 }), 0, 0.8)), from(740, path('M-316 20Q-290 -54 -190 -62Q-90 -68 20 -60V20Z', 'lawn') + at(-196, -36, T.weeping({ w: 440, h: 290 }), 0, 0.92))));
    }
};

/* ───── Thẻ ghi nhớ: rừng lá phong đỏ ───── */
const momiji = {
    sky: ['#d3ebf7', '#131c42'], own: { ...garden, ha1: ['#e98a72', '#54253f'], hb1: ['#e07a64', '#47203f'], hc1: ['#ee9c86', '#3a1c3e'], ha2: ['#f2a187', '#7a3044'], hb2: ['#e98a72', '#632a44'], hc2: ['#d96f5c', '#47203f'], ha3: ['#fac3a4', '#a8443f'], hb3: ['#f2a187', '#7f3442'], hc3: ['#e98a72', '#54253f'], hillm: ['#facfba', '#1f2d66'], cl: ['#ffffff', '#2c3a78'], glow: ['#ffd95c', '#fff0a0'], moss: ['#c9d69a', '#2c5560'], mossl: ['#c9d69a', '#5b8a62'], mossh: ['#c9d69a', '#b9bd6a'], sea: ['#a5dcf0', '#24407f'], sea2: ['#86cbe8', '#1d3269'], sea3: ['#d3eef8', '#4a6fbd'], st: ['#ffffff', '#fff1c4'] },
    lg() {
        const FAR = -94, small = ['l', 'g', 'o', 'l'].map((tone, k) => G.stamp('t' + k, T.far('minileaf', { w: 96, h: 74, seed: k + 1, tone }))), row = [1, 2].map(k => G.stamp('h' + k, T.haze('minileaf', 'h', { low: 20, high: 34, seed: k })));
        const [red, crimson, amber, behind, dusk] = [{ w: 350, h: 262, seed: 2 }, { w: 340, h: 270, seed: 5 }, { w: 330, h: 250, seed: 7, tone: 'o' }, { w: 310, h: 240, seed: 3, tone: 'o', depth: [0, 0.5, 1] }, { w: 310, h: 244, seed: 4, depth: [0, 0.4, 0.8] }].map((o, k) => G.stamp('p' + k, T.maple(o)));
        const back = [[dusk, -668, -38], [behind, -880, -38], [dusk, -1090, -38, 1], [behind, 672, -38, 1], [dusk, 884, -38, 1], [behind, 1096, -38]], front = [[red, -566, -10], [amber, -772, -4], [crimson, -982, -2], [red, -1196, -4], [crimson, 570, -10, 1], [red, 780, -4, 1], [amber, 990, -2, 1], [crimson, 1200, -4]];
        const wood = list => list.map(([tree, x, y, turned]) => tree.put(x, y, 1, turned)).join('');
        const lights = [-1, 1].map(side => G.hung([[590, -118, 0.62], [668, -112, 0.7, 'lampr'], [800, -116, 0.7], [932, -112, 0.72, 'lampr'], [1076, -116, 0.72], [1218, -112, 0.72, 'lampr']].map(([x, ...rest]) => [side * x, ...rest]))).join('');
        const drift = front.map(([, x, y], n) => T.litter('momiji', x, y + 1, 104, ['l2', 'l3', 'o3', 'l4'], { seed: n + 1 })).join('');
        return T.flora('momiji', 'minileaf') + [...small, ...row, red, crimson, amber, behind, dusk].map(k => k.def).join('') +
            middle(moon(20, 50, 21), stars([[-40, 30, 2.2], [88, 22], [130, 74, 1.2], [-86, 60, 1.2], [230, 24, 2.2], [330, 30], [-150, 22], [-300, 16, 1.2]]), cloud(-66, 72, 60), from(1200, cloud(190, 8, 72))) +
            sink(170, 130,
            groundMiddle(path(`M-1300 ${FAR}V-230Q-900 -240 -560 -186T-250 -154Q-90 -116 0 -118Q110 -116 260 -156T560 -190Q900 -240 1300 -226V${FAR}Z`, 'hillm', bare), Array.from({ length: 11 }, (_, i) => row[i % 2].put(-1300 + i * 238, FAR + 6)).join('')),
            groundMiddle(path(`M-1300 20V${FAR}Q-700 ${FAR - 8} 0 ${FAR + 2}T1300 ${FAR}V20Z`, 'moss'), path(`M-8 ${FAR + 2}Q34 ${FAR + 14} -4 -66Q-92 -46 -150 20H146Q96 -44 46 -64Q72 ${FAR + 14} 26 ${FAR + 2}Z`, 'sea'), line('M2 -72Q24 -68 44 -71M-34 -52Q10 -46 62 -52', 2, 'sea3')),
            groundMiddle([[-372, 0.92], [-300, 0.8, true], [-228, 0.94], [-156, 0.8, true], [-88, 0.72], [84, 0.7], [148, 0.82, true], [222, 0.86], [296, 0.9, true], [370, 0.88]].map(([x, k, m], i) => small[i % 4].put(x, FAR + 5, k, m)).join('')),
            groundMiddle(drift, G.lanes([[-376, -34, 1], [-306, -44, 0.88], [-244, -52, 0.76], [-190, -59, 0.66], [184, -59, 0.66], [238, -52, 0.76], [306, -44, 0.88], [380, -34, 1]]), at(0, -34, G.archBridge({ w: 214, rise: 36 })), at(-134, -36, P.toro(), 0, 0.7), at(134, -36, P.toro(), 0, 0.7)),
            groundMiddle(wood(back), from(1240, at(-446, -20, Q.deer(), 0, 0.9)), wood(front), lights, G.lanes([[-1080, -6, 1.2], [-930, -4, 1.2], [-660, -6, 1.2], [656, -6, 1.2], [936, -4, 1.2], [1084, -6, 1.2]]), from(1480, at(792, 2, P.tea()))),
            groundMiddle(T.leaf(-14, -146, 9, 'la4', 75) + T.leaf(96, -170, 10, 'oa4', -20)));
    },
    sm() {
        const FAR = -88, small = ['l', 'g', 'o', 'l'].map((tone, k) => G.stamp('t' + k, T.far('minileaf', { w: 80, h: 62, seed: k + 1, tone }))), row = [1, 2].map(k => G.stamp('h' + k, T.haze('minileaf', 'h', { low: 14, high: 26, seed: k })));
        const red = G.stamp('p0', T.maple({ w: 280, h: 190, seed: 2, ink: 3.8 })), crimson = G.stamp('p1', T.maple({ w: 280, h: 194, seed: 5, ink: 3.8 })), amber = G.stamp('p2', T.maple({ w: 260, h: 162, seed: 7, tone: 'o', ink: 3.8 }));
        return T.flora('momiji', 'minileaf') + [...small, ...row, red, crimson, amber].map(k => k.def).join('') +
            groundMiddle(from(350, upto(560, moon(40, -172, 12))), from(560, moon(6, -168, 14)), stars([[-96, -142, 1.2], [70, -200, 2.2], [-20, -204], [16, -142, 1.2], [-330, -190], [300, -206]])) +
            sink(170, 130,
            groundMiddle(Array.from({ length: 5 }, (_, i) => row[i % 2].put(-520 + i * 238, FAR + 6)).join('')),
            groundMiddle(path(`M-520 20V${FAR}Q-260 ${FAR - 6} 0 ${FAR + 2}T520 ${FAR}V20Z`, 'moss'), path(`M-8 ${FAR + 2}Q24 ${FAR + 12} -4 -64Q-62 -48 -104 20H100Q66 -46 34 -62Q50 ${FAR + 12} 18 ${FAR + 2}Z`, 'sea'), line('M0 -68Q16 -64 34 -67M-24 -52Q8 -46 44 -52', 1.8, 'sea3')),
            groundMiddle([[-430, 0.86], [-368, 0.8, true], [-306, 0.9], [-244, 0.78, true], [-184, 0.86], [-126, 0.78, true], [-72, 0.68], [78, 0.68, true], [134, 0.8], [192, 0.84, true], [252, 0.8], [312, 0.88, true], [374, 0.82], [434, 0.86, true]].map(([x, k, m], i) => small[i % 4].put(x, FAR + 4, k, m)).join('')),
            groundMiddle(G.lanes([[-300, -36, 0.8], [-236, -42, 0.74], [-176, -46, 0.7], [-126, -52, 0.6], [128, -52, 0.6], [178, -46, 0.7], [238, -42, 0.74], [300, -36, 0.8]]), at(0, -36, G.archBridge({ w: 150, rise: 28 }))),
            ground(T.litter('momiji', 10, -12, 74, ['l2', 'l3', 'o3', 'l4'], { seed: 3, n: 14, size: 0.6 }), from(600, amber.put(128, -26, 0.8)), red.put(6, -10, 0.74, true)) + groundRight(T.litter('momiji', -10, -12, 74, ['l2', 'l3', 'o3', 'l4'], { seed: 5, n: 14, size: 0.6 }), from(600, amber.put(-132, -26, 0.8, true)), crimson.put(-6, -10, 0.74)));
    }
};

export const SCENES = { tokyo, osaka, kyoto, fuji, miyajima, harbour, matsuri, shirakawa, hanami, momiji };
