// Nhân vật của tranh phố Nhật: bé Hana (nhân vật riêng của Hanano, tóc chàm cài bông hoa của logo) và các bạn thú.
// Gốc tọa độ là cằm: đầu ở phía trên (y âm), chân chạm đất ở y = FOOT.
import { at, bare, both, cord, dot, line, mid, oval, path, rect, thin, words } from './kit.mjs';

export const FOOT = 62;

/* ───── Đầu ───── */
const BLOOM = 'M180 124.4A80 80 0 0 1 332 124.4A80 80 0 0 1 408 256A80 80 0 0 1 332 387.6A80 80 0 0 1 180 387.6A80 80 0 0 1 104 256A80 80 0 0 1 180 124.4Z';   // bông hoa của logo
export const bloom = (x, y, s = 1, color = 'r', core = 'y') => at(x, y, `<path transform="scale(.05) translate(-256 -256)" d="${BLOOM}" fill="var(--${color})" stroke-width="34"/>${dot(0, 0, 2.6, core, bare)}`, 0, s);

const iris = (x, y, color) => oval(x, y, 4.9, 7.2, 'k', bare) + path(`M${x - 3.7} ${y + 1.2}Q${x} ${y - 1.4} ${x + 3.7} ${y + 1.2}Q${x + 3.2} ${y + 5.8} ${x} ${y + 5.8}T${x - 3.7} ${y + 1.2}Z`, color, bare) +
    `<g fill="#fff" ${bare}>${`<circle cx="${x - 1.5}" cy="${y - 2.8}" r="2"/><circle cx="${x + 1.9}" cy="${y + 2.7}" r="1"/>`}</g>`;
const EYES = {
    open: (gap, y, color) => iris(-gap, y, color) + iris(gap, y, color) + line(`M${-gap - 7} ${y - 2.4}Q${-gap - 2} ${y - 11.4} ${-gap + 5} ${y - 4.4}M${gap + 7} ${y - 2.4}Q${gap + 2} ${y - 11.4} ${gap - 5} ${y - 4.4}`, 2.2),
    smile: (gap, y) => line(`M${-gap - 5.6} ${y + 2}Q${-gap} ${y - 7} ${-gap + 5.6} ${y + 2}M${gap - 5.6} ${y + 2}Q${gap} ${y - 7} ${gap + 5.6} ${y + 2}`, 2.6),
    wink: (gap, y, color) => iris(-gap, y, color) + line(`M${-gap - 7} ${y - 2.4}Q${-gap - 2} ${y - 11.4} ${-gap + 5} ${y - 4.4}`, 2.2) + line(`M${gap - 5.6} ${y + 2}Q${gap} ${y - 6} ${gap + 5.6} ${y + 2}`, 2.6)
};
const MOUTHS = {
    smile: line('M-4.4 -8.6Q0 -4.4 4.4 -8.6', 1.8),
    laugh: path('M-5.6 -10Q0 -8 5.6 -10Q5 -2.8 0 -2.8T-5.6 -10Z', 'mouth', mid),
    small: path('M-2.6 -8.2Q0 -10 2.6 -8.2Q2.2 -4.8 0 -4.8T-2.6 -8.2Z', 'mouth', mid)
};
// back: tóc sau; front: thứ đội lên đầu, vẽ sau cùng.
export function hana({ eyes = 'open', mouth = 'laugh', hair = 'hair', color = 'iris', style = 'bob', front = '', behind = '', pin = true } = {}) {
    const tail = style === 'buns' ? both(dot(24, -56, 10.5, hair) + line('M20 -60Q26 -62 29 -56', 1.3)) : style === 'tails' ? both(path('M25 -34C40 -38 46 -22 42 -4C40 4 35 6 33 0C35 -10 32 -20 24 -24Z', hair) + dot(26, -31, 3.4, 'r', mid)) : '';
    return behind + tail + path('M-31 -26C-33 -52 -18 -65 0 -65S33 -52 31 -26C31 -14 31 -4 27 3C20 9 12 5 0 5S-20 9 -27 3C-31 -4 -31 -14 -31 -26Z', hair) +
        path('M-24.500 -30C-26 -12 -15 0 0 0S26 -12 24.500 -30C22 -48 -22 -48 -24.500 -30Z', 'skin') +
        both(oval(17.5, -10, 4.6, 2.8, 'cheek', bare)) + EYES[eyes](11.5, -17, color) + MOUTHS[mouth] +
        path('M-27 -8C-34 -40 -22 -63 0 -63S34 -40 27 -8C24 -14 23.500 -24 22.500 -35.500C19 -32.500 14 -31 7.500 -31C10 -33.500 11 -36 11 -38.500C5 -33.500 -4 -30.500 -13.500 -30.500C-11.500 -33 -10.500 -35.500 -10.500 -38C-14.500 -34.500 -18.500 -33 -22.500 -32.500C-23 -23 -24 -14 -27 -8Z', hair) +
        line('M-17 -49Q-5 -55.500 7 -54', 3, 'shine') + (pin ? bloom(19.5, -47, 0.6) : '') + front;
}

/* ───── Tay, chân ───── */
const arm = (d, color, x, y, w = 7.5) => cord(d, color, w) + dot(x, y, 4.3, 'skin', mid);
const legs = (shoe = 'wd4', sock = 'w') => both(rect(3, 42, 7.5, 14, 'skin', 0, mid) + rect(3, 49, 7.5, 9, sock, 0, mid) + path('M2 62V58.500Q3 55.500 7 55.500Q12.500 56 13 62Z', shoe, mid));

/* ───── Trang phục ───── */
// Đồng phục thủy thủ
export const uniform = ({ left = ['M-13 10C-20 14 -23 22 -21 30', -21, 32], right = ['M13 10C20 14 23 22 21 30', 21, 32], over = '', skirt = 'a', scarf = 'r', shoe } = {}) => legs(shoe) +
    path('M-13 27L-19.500 46Q0 51 19.500 46L13 27Z', skirt) + line('M-7 30L-9.500 47M0 30V48.500M7 30L9.500 47', 1.3) +
    arm(left[0], 'w', left[1], left[2]) + arm(right[0], 'w', right[1], right[2]) +
    path('M-12.500 5C-16 13 -15.500 22 -14 29Q0 32 14 29C15.500 22 16 13 12.500 5Z', 'w') + path('M-13.500 4L-12 13L0 19L12 13L13.500 4Q0 10 -13.500 4Z', skirt, mid) + line('M-10.500 11.500L0 16.500L10.500 11.500', 1.1, 'w') +
    path('M0 17L-7.500 22L-5 27L0 21L5 27L7.500 22Z', scarf, mid) + dot(0, 18.5, 2.4, scarf, mid) + over;
// Kimono, yukata: tay áo rộng, thắt lưng obi
export const kimono = ({ cloth = 'p', obi = 'y', trim = 'w', dots = 'w', left = 'down', right = 'down', over = '', print } = {}) => {
    const sleeve = side => ({
        down: path('M12 7C20 10 25 20 26 34L15 37C14 28 13 20 11 16Z', cloth) + dot(20, 37, 4, 'skin', mid),
        up: path('M11 8C19 6 26 1 31 -5L38 6C32 16 23 22 13 21Z', cloth) + dot(33, -5, 4.2, 'skin', mid),
        out: path('M11 8C20 9 28 11 34 13L33 27C25 27 17 25 12 21Z', cloth) + dot(36, 15, 4.2, 'skin', mid)
    }[side]);
    return both(path('M2 62Q3 57 7 57T12 62Z', 'r', mid)) + `<g transform="scale(-1 1)">${sleeve(left)}</g>` + sleeve(right) +
        path('M-13 5C-17 20 -17 42 -14 58Q0 61 14 58C17 42 17 20 13 5Z', cloth) + (print ?? [[-9, 44], [2, 51], [9, 43], [-6, 13.5], [-2, 38.5]].map(([x, y]) => dot(x, y, 1.9, dots, bare)).join('')) +
        line('M3 33L6 59', 1.4) + path('M-7 4L1 17L9 4L5.500 3.500L1 10L-3.500 3.500Z', trim, mid) + rect(-16, 20, 32, 13, obi, 1.5) + rect(-16.5, 25, 33, 3.4, 'r', 0, 'stroke-width="1.2"') + over;
};

// Áo khoác, ba lô: đi du lịch
export const traveler = ({ coat = 'y', bag = 'r', left, right, over = '' } = {}) => rect(-19, 6, 38, 28, bag, 7) + legs('wd4', 'w') + path('M-13 28L-15 46H-1.500L0 34L1.500 46H15L13 28Z', 'c2') + arm(left?.[0] ?? 'M-13 10C-20 14 -23 22 -21 30', coat, left?.[1] ?? -21, left?.[2] ?? 32) + arm(right?.[0] ?? 'M13 10C20 14 23 22 21 30', coat, right?.[1] ?? 21, right?.[2] ?? 32) +
    path('M-12.500 5C-16 13 -16.500 24 -15.500 33Q0 36 15.500 33C16.500 24 16 13 12.500 5Z', coat) + line('M0 7V34', 1.4) + both(line('M8 6L10 30', 3.6, bag) + line('M6.200 6L8.200 31M9.800 6L11.800 30', 1)) + path('M-8 4Q0 11 8 4L6 1H-6Z', 'w', mid) + over;
// Áo happi của thợ và người đi hội
export const happi = ({ cloth = 'a', trim = 'w', word = '工', left = ['M-13 10C-20 14 -23 20 -20 27', -20, 29], right = ['M13 10C20 14 23 20 20 27', 20, 29], over = '' } = {}) => legs('w', 'w') + path('M-12 34L-13.500 47H-1.500L0 38L1.500 47H13.500L12 34Z', 'c2') + arm(left[0], cloth, left[1], left[2], 9) + arm(right[0], cloth, right[1], right[2], 9) +
    path('M-12.500 5C-16 13 -18 28 -17.500 39H17.500C18 28 16 13 12.500 5Z', cloth) + path('M-7.500 4L-4 39H4L7.500 4L4 3L0 9L-4 3Z', trim, mid) + line('M0 9V39', 1.3) + both(line('M8.500 34.500H16.500', 2.2, 'r')) + rect(-17, 24, 34, 5, 'r', 0, mid) + words(word, -10.7, 16, 8, { font: 'k', color: trim }) + over;

/* ───── Đồ cầm tay ───── */
// Ô giấy 和傘
export const wagasa = (x, y, s = 1, turn = 0, color = 'r') => at(x, y, line('M0 -20V44', 5.6) + line('M0 -20V44', 2.2, 'wd3') + path('M-40 -4Q-34 -30 0 -35Q34 -30 40 -4Q31 -9 20 -3Q10 -8 0 -2Q-10 -8 -20 -3Q-31 -9 -40 -4Z', color) +
    path('M-30.500 -18Q-15 -21.500 0 -21.500T30.500 -18L34.500 -12.500Q16 -15.500 0 -15.500T-34.500 -12.500Z', 'w', thin) + line('M0 -35Q-15 -26 -20 -3M0 -35V-2M0 -35Q15 -26 20 -3', 1.3) + rect(-3, -39, 6, 5, 'k', 1, bare), turn, s);
// Báo: khổ báo mở rộng che nửa người
export const newspaper = (w = 46) => path(`M${-w / 2} 6L0 10L${w / 2} 6V38L0 42L${-w / 2} 38Z`, 'paper') + line('M0 10V42', 1.4) + words('新聞', -w / 4, 13.4, 8.6) + line(`M${-w / 2 + 4} 21L-4 23.500M${-w / 2 + 4} 26L-4 28.500M${-w / 2 + 4} 31L-4 33.500M4 34L${w / 2 - 4} 31.500`, 1.3) + path(`M4 14.500L${w / 2 - 4} 12V27L4 29.500Z`, 's', thin) + both(dot(w / 2 + 0.5, 24, 4.3, 'skin', mid));
export const headphones = (color = 'r') => line('M-31 -24C-34 -76 34 -76 31 -24', 8.400) + line('M-31 -24C-34 -76 34 -76 31 -24', 4.400, color) + both(rect(26, -34, 11, 21, color, 5) + rect(24.5, -31, 5, 15, 'k', 2, bare));
export const note = (x, y, s = 1, color = 'r', two = false) => at(x, y, two ? path('M-9 8V-12L11 -17V3', 'none', 'stroke-width="6"') + path('M-9 8V-12L11 -17V3', 'none', `stroke="var(--${color})" stroke-width="2.6"`) + line('M-9 -8L11 -13', 3, color) + oval(-12.5, 9, 5.4, 4.2, color, mid) + oval(7.5, 4, 5.4, 4.2, color, mid) : line('M3 8V-13Q12 -10 10 0', 5.6) + line('M3 8V-13Q12 -10 10 0', 2.2, color) + oval(-1, 9, 5.4, 4.2, color, mid), 0, s);
export const headband = text => path('M-28.500 -36Q0 -47 28.500 -36L28 -27Q0 -38 -28 -27Z', 'w', mid) + words(text, 0, -36.6, 9.5, { font: 'k', color: 'r' }) + path('M28 -34L41 -39L38 -31L43 -24L28 -28Z', 'w', mid);
export const beret = (color = 'r') => path('M-31 -46C-34 -64 -12 -72 6 -71C28 -70 38 -58 32 -48Q0 -58 -31 -46Z', color) + line('M4 -71V-76', 3.4);
export const nonLa = (y = 0) => path(`M-30 ${y - 52}Q-14 ${y - 64} 0 ${y - 82}Q14 ${y - 64} 30 ${y - 52}Q0 ${y - 44} -30 ${y - 52}Z`, 'straw') + line(`M-21 ${y - 57.5}Q0 ${y - 52} 21 ${y - 57.5}M-13 ${y - 64.5}Q0 ${y - 61} 13 ${y - 64.5}M0 ${y - 82}V${y - 49}`, 1.1);   // nón lá Việt Nam
export const bubble = (x, y, w, h, text, { tail = 1, size = 11, font = 'r', fill = 'sw' } = {}) => at(x, y, path(`M${-w / 2 + 8} ${-h / 2}H${w / 2 - 8}Q${w / 2} ${-h / 2} ${w / 2} ${-h / 2 + 8}V${h / 2 - 8}Q${w / 2} ${h / 2} ${w / 2 - 8} ${h / 2}H${tail > 0 ? w * 0.28 : -w * 0.06}L${tail * w * 0.22} ${h / 2 + 10}L${tail > 0 ? w * 0.06 : -w * 0.28} ${h / 2}H${-w / 2 + 8}Q${-w / 2} ${h / 2} ${-w / 2} ${h / 2 - 8}V${-h / 2 + 8}Q${-w / 2} ${-h / 2} ${-w / 2 + 8} ${-h / 2}Z`, fill) + words(text, 0, 0.4, size, { font }));

/* ───── Các bạn thú: chân ở y = 0 ───── */
const face = { happy: (gap, y) => line(`M${-gap - 4.500} ${y + 1.500}Q${-gap} ${y - 5} ${4.500 - gap} ${y + 1.500}M${gap - 4.500} ${y + 1.500}Q${gap} ${y - 5} ${gap + 4.500} ${y + 1.500}`, 2.200),
    round: (gap, y) => both(oval(gap, y, 3, 4, 'k', bare)) + [-1, 1].map(side => `<circle cx="${side * gap + 1}" cy="${y - 1.500}" r="1.200" fill="#fff" ${bare}/>`).join('') };
const grin = (y, w = 5) => line(`M0 ${y - 2.500}V${y - 0.500}`, 1.400) + path(`M${-w} ${y - 0.800}Q0 ${y + 1.400} ${w} ${y - 0.800}Q${w * 0.8} ${y + 6} 0 ${y + 6}T${-w} ${y - 0.800}Z`, 'mouth', thin);
const blush = (gap, y) => both(oval(gap, y, 3.400, 2.200, 'cheek', bare));
// Cáo thầy giáo: kính tròn, áo haori, que chỉ
export function fox({ glasses = true, eyes = 'round', robe = 'a', hold = '', hat = '' } = {}) {
    return path('M16 -8C36 -6 44 -24 34 -40C30 -46 24 -43 25 -36C26 -26 20 -20 12 -18Z', 'o') + path('M34 -40C30 -46 24 -43 25 -36Q25 -32 24 -29Q28 -32 31 -28Q34 -32 37.500 -30Q36.500 -36 34 -40Z', 'w', mid) +
        path('M-15 0C-20 -14 -16 -28 -9 -32H9C16 -28 20 -14 15 0Q0 3 -15 0Z', robe) + path('M-7 -32L0 -16L7 -32Z', 'w', mid) + line('M-9 -32L0 -14V0M9 -32L0 -14', 1.500) + both(oval(6.500, 0, 6.500, 3, 'wd4', mid)) + hold +
        both(path('M12 -58C17 -68 20 -76 18 -80C11 -78 4 -73 2 -68Z', 'o') + path('M18 -80C19.200 -77 19 -73.500 18 -70Q14.500 -74 10.500 -76Q14 -78.800 18 -80Z', 'c', bare)) +
        path('M-25 -52C-22 -63 -12 -69 0 -69S22 -63 25 -52C21 -43 12 -34 0 -34S-21 -43 -25 -52Z', 'o') + path('M-25 -52C-17 -54 -9 -52 -5 -46Q0 -50 5 -46C9 -52 17 -54 25 -52C21 -43 12 -34 0 -34S-21 -43 -25 -52Z', 'w', bare) + path('M-25 -52C-22 -63 -12 -69 0 -69S22 -63 25 -52C21 -43 12 -34 0 -34S-21 -43 -25 -52Z') +
        blush(16, -47) + face[eyes](10, -53) + (glasses ? both(dot(10, -53, 7.600, 'none', mid)) + line('M-2.400 -53H2.400M-17.600 -54L-23 -56M17.600 -54L23 -56', 1.600) : '') + path('M-3 -46Q0 -47.500 3 -46Q2 -43 0 -43T-3 -46Z', 'k', bare) + line('M0 -43V-41.500M0 -41.500Q-2.500 -38.500 -5 -40.500M0 -41.500Q2.500 -38.500 5 -40.500', 1.500) + hat;
}
// Lửng chó đội lá
export function tanuki({ phones = false, apron = '', eyes = 'happy' } = {}) {
    return path('M16 -6C28 -4 34 -16 28 -26C22 -30 16 -24 16 -18Z', 'wd3') + path('M29 -24C32 -18 31 -11 26 -7L21 -13Q25 -17 24 -25Q27 -26 29 -24Z', 'c', bare) + path('M-18 0C-24 -12 -20 -26 -10 -30H10C20 -26 24 -12 18 0Q0 3 -18 0Z', 'wd3') + oval(0, -11, 13, 11, 'w', mid) + apron + both(path('M15 -25C21 -22 21 -12 15 -11C11 -11 10 -14 11 -16C13 -18 13 -21 13 -24Z', 'wd3', mid) + oval(9, 0, 7, 3, 'c', mid)) +
        both(dot(15, -62, 5.500, 'wd3') + dot(15, -62, 2.600, 'c', bare)) + path('M-23 -46C-22 -58 -12 -65 0 -65S22 -58 23 -46C22 -36 12 -32 0 -32S-22 -36 -23 -46Z', 'wd3') + both(path('M5 -50C9 -55 17 -53 20 -45C19 -41 13 -40 9 -43C6 -45 4 -47 5 -50Z', 'c', bare)) + oval(0, -41, 8.500, 6.500, 'w', bare) +
        (eyes === 'happy' ? line('M-15 -46Q-11.500 -51 -8 -46M15 -46Q11.500 -51 8 -46', 2.200, 'w') : '') + path('M-3 -44.500Q0 -46 3 -44.500Q2 -41.500 0 -41.500T-3 -44.500Z', 'k', bare) + line('M0 -41.500V-40M0 -40Q-2.500 -37 -5 -39M0 -40Q2.500 -37 5 -39', 1.500) + blush(17.500, -39.500) + path('M0 -64C-7 -65 -9 -70 -7 -73C-2 -73 1 -69 0 -64ZM0 -64C0 -70 4 -74 9 -73C10 -69 6 -64 0 -64Z', 'g', thin) +
        (phones ? line('M-23 -46C-26 -78 26 -78 23 -46', 7) + line('M-23 -46C-26 -78 26 -78 23 -46', 3.400, 'r') + both(rect(19.500, -54, 9, 16, 'r', 4)) : '');
}
// Mèo tam thể của Hanano
export function cat({ eyes = 'happy', body = true, hold = '', scarf = 'r', hat = '' } = {}) {
    const head = 'M-22 -45C-23 -57 -13 -64 0 -64S23 -57 22 -45C21.500 -35 12 -30 0 -30S-21.500 -35 -22 -45Z';
    return (body ? line('M14 -6C28 -4 32 -16 27 -28', 8.400) + line('M14 -6C28 -4 32 -16 27 -28', 4.600, 'c') + path('M-14 0C-18 -14 -14 -28 -8 -32H8C14 -28 18 -14 14 0Q0 3 -14 0Z', 'w') + path('M8 -32C14 -28 17.500 -16 15 -3C9 -8 6 -20 8 -32Z', 'o', bare) + path('M-14 0C-18 -14 -14 -28 -8 -32H8C14 -28 18 -14 14 0Q0 3 -14 0Z') + both(oval(6, 0, 6, 3, 'w', mid)) : '') + hold +
        path('M-20 -52C-22 -60 -22 -68 -20 -72C-14 -70 -8 -66 -5 -62Z', 'o') + path('M20 -52C22 -60 22 -68 20 -72C14 -70 8 -66 5 -62Z', 'c') + path('M-17.500 -58C-18.500 -62 -18.500 -65 -18 -67Q-14 -65 -11 -62ZM17.500 -58C18.500 -62 18.500 -65 18 -67Q14 -65 11 -62Z', 'p', bare) + path(head, 'w') + path('M-22 -45C-22.500 -56 -15 -62.500 -4 -63.800C-3 -58 -6 -52.500 -13 -51.500C-18 -51 -21 -48.500 -22 -45Z', 'o', bare) + path('M22 -45C22.500 -56 15 -62.500 5 -63.700C4 -58 7 -52.500 13 -51.500C18 -51 21 -48.500 22 -45Z', 'c', bare) + path(head) +
        line('M-19 -41L-28 -43M-18.500 -38L-27 -37M19 -41L28 -43M18.500 -38L27 -37', 1.200) + blush(14.500, -39.500) + face[eyes](9, -45) + path('M-2 -41.500Q0 -42.500 2 -41.500Q1.500 -39.500 0 -39.500T-2 -41.500Z', 'p', thin) + grin(-36.500, 4) + (scarf ? path('M-12 -31Q0 -25 12 -31L12 -26.500Q0 -20.500 -12 -26.500Z', scarf, mid) + dot(0, -23.500, 2.800, 'y', mid) : '') + hat;
}
// Chó shiba
export function shiba({ eyes = 'happy', band = '', scarf = 'r' } = {}) {
    const head = 'M-24 -46C-24 -59 -13 -66 0 -66S24 -59 24 -46C24 -34 13 -28 0 -28S-24 -34 -24 -46Z';
    return line('M14 -12C28 -12 32 -24 26 -31C21 -35 15 -31 17 -26', 10.400) + line('M14 -12C28 -12 32 -24 26 -31C21 -35 15 -31 17 -26', 6.600, 'o') + path('M-15 0C-19 -14 -15 -27 -9 -31H9C15 -27 19 -14 15 0Q0 3 -15 0Z', 'o') + path('M-7 -29C-10 -18 -10 -8 -8 1H8C10 -8 10 -18 7 -29Z', 'w', bare) + both(oval(7, 0, 6.500, 3.200, 'w', mid)) +
        both(path('M20 -52C23 -61 23 -69 20 -73C13 -71 8 -67 6 -63Z', 'o') + path('M18 -57C19.500 -62 19.500 -65.500 18.500 -68Q14 -66 11.500 -62.500Z', 'p', bare)) + path(head, 'o') + path('M-23 -41C-19 -46 -12 -44 -7 -48C-4 -51 4 -51 7 -48C12 -44 19 -46 23 -41C21 -32 12 -28 0 -28S-21 -32 -23 -41Z', 'w', bare) + path(head) + both(oval(9, -55.500, 2.400, 1.600, 'w', bare)) + blush(16, -39.500) + face[eyes](10, -47) + path('M-3 -42Q0 -43.500 3 -42Q2 -39 0 -39T-3 -42Z', 'k', bare) + grin(-36.500, 4.600) +
        (scarf ? path('M-13 -30Q0 -23 13 -30L14 -25Q0 -18 -14 -25Z', scarf, mid) + path('M-3 -22L-7 -11L0 -15L7 -11L3 -22Z', scarf, mid) : '') + (band ? path('M-23 -53Q0 -63 23 -53L23.500 -47.500Q0 -57 -23.500 -47.500Z', 'w', mid) + words(band, 0, -55.200, 6.600, { font: 'k', color: 'r' }) : '');
}
// Hươu Miyajima
export function deer({ eyes = 'round', spots = 'w', tag = '' } = {}) {
    return both(path('M5 -4H11V-22H4Z', 'wd', mid) + rect(5, -4, 6, 4, 'wd4', 1, mid)) + path('M-16 -14C-18 -26 -12 -36 0 -36S18 -26 16 -14Q0 -8 -16 -14Z', 'o') + path('M-7 -34C-10 -26 -9 -18 -7 -12Q0 -10 7 -12C9 -18 10 -26 7 -34Z', 'paper', bare) + `<g ${bare}>${both(dot(12.500, -26, 1.700, spots) + dot(13, -19, 1.700, spots))}</g>` +
        both(path('M15 -58C22 -64 29 -63 32 -58C28 -52 21 -51 16 -53Z', 'o') + path('M19 -57.500C23 -60 26 -60 28.500 -58C25.500 -55 22 -54.500 19 -55.500Z', 'p', bare)) + line('M-8 -66C-10 -72 -14 -76 -18 -79M-11 -72L-17 -71M8 -66C10 -72 14 -76 18 -79M11 -72L17 -71', 5) + line('M-8 -66C-10 -72 -14 -76 -18 -79M-11 -72L-17 -71M8 -66C10 -72 14 -76 18 -79M11 -72L17 -71', 1.800, 'wd3') +
        path('M-19 -52C-19 -63 -10 -68 0 -68S19 -63 19 -52C19 -44 13 -34 0 -34S-19 -44 -19 -52Z', 'o') + oval(0, -42, 10, 7.600, 'paper', bare) + `<g ${bare}>${dot(-4, -62, 1.500, spots)}${dot(4, -62, 1.500, spots)}${dot(0, -58.500, 1.500, spots)}</g>` + face[eyes](11, -51) + blush(14, -45) + path('M-3.500 -45Q0 -47 3.500 -45Q2.500 -41.500 0 -41.500T-3.500 -45Z', 'k', bare) + line('M0 -41.500V-40M0 -40Q-2 -37.500 -4 -39M0 -40Q2 -37.500 4 -39', 1.400) + (tag ? line('M-11 -36Q0 -28 11 -36', 3, 'r') + dot(0, -30, 3, 'y', mid) : '');
}
// Thỏ mặc áo happi, cầm quạt
export function rabbit({ eyes = 'happy', robe = 'r', fan = true } = {}) {
    return path('M-14 0C-18 -14 -14 -28 -8 -32H8C14 -28 18 -14 14 0Q0 3 -14 0Z', robe) + path('M-6 -32L0 -17L6 -32Z', 'w', mid) + line('M-8 -32L0 -14V0M8 -32L0 -14', 3.400) + line('M-8 -32L0 -14V0M8 -32L0 -14', 1.200, 'w') + rect(-15.500, -12, 31, 5, 'y', 0, mid) + both(oval(6, 0, 6, 3, 'w', mid)) + (fan ? line('M20 -22L24 -34', 4) + line('M20 -22L24 -34', 1.600, 'wd3') + dot(26.500, -41, 9.500, 'y') + words('祭', 26.500, -41, 11, { font: 'k', color: 'r' }) + dot(19.500, -21, 3.600, 'w', mid) : '') +
        path('M-10 -58C-16 -68 -17 -84 -12 -89C-6 -91 -3 -78 -3 -61Z', 'w') + path('M10 -58C12 -70 18 -84 23 -84C28 -81 22 -66 14 -56Z', 'w') + path('M-10 -64C-13 -72 -13.500 -82 -11 -85C-8 -85 -6 -75 -6 -64ZM12 -62C14 -71 19 -79 21.500 -80C23 -78 18 -66 14 -59Z', 'p', bare) + path('M-22 -46C-22 -57 -12 -63 0 -63S22 -57 22 -46C22 -35 12 -30 0 -30S-22 -35 -22 -46Z', 'w') + blush(14, -40) + face[eyes](9, -46) + path('M-2 -42Q0 -43 2 -42Q1.500 -40 0 -40T-2 -42Z', 'p', thin) + grin(-37, 4);
}

// Người tuyết đội mũ len
export const snowman = () => dot(0, -14, 15, 'snow') + dot(0, -37, 11.5, 'snow') + dot(-4, -39, 1.5, 'k', bare) + dot(4, -39, 1.5, 'k', bare) + path('M0 -36.500L9 -34.500L0 -33.500Z', 'o', thin) + path('M-11 -29Q0 -24 11 -29L11.500 -25Q0 -19 -11.500 -25Z', 'r', mid) + path('M-10.500 -42C-10 -53 10 -53 10.500 -42Q0 -46 -10.500 -42Z', 'b', mid) + dot(0, -52, 3.2, 'w', mid) + dot(0, -16, 1.4, 'k', bare) + dot(0, -10, 1.4, 'k', bare);
