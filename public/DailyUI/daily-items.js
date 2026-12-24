// Tranh các món trong cửa hàng GEM, cùng nét mực và bảng màu với daily-art.js. Các món đứng trên thanh đầu trang nằm ở Global/ornaments.js.
// ART: theo id của món ở shop-items.js. ORIGINAL: thứ có sẵn ở từng chỗ, theo id của chỗ.
window.DailyItems = (() => {
    const { ART: ornaments, path, dot, oval, at, line, cord, word, svg, thing, bare } = window.HananoOrnaments;
    const { wrap, sakura, pagoda, BLOOM, BACK } = window.DailyArt;

    // 勾玉: viên ngọc cong thời cổ, làm biểu tượng của GEM.
    const bead = svg('gem-bead', 40, 50, path('M35.5 18.5C35.5 33.5 28 43.5 14.5 46C10.4 46.7 9 42.8 12 41C17.6 37.6 20.6 35.4 21 33A14.5 14.5 0 1 1 35.5 18.5Z', 'hg') + dot(21, 18.5, 4.4, 'hw') + line('M11.6 15.5C12.8 11.6 15.6 9.2 19.4 8.6', 'stroke="var(--hw)" stroke-width="2.6"'), 2.8);

    // 御守: túi gấm đỏ, dây trắng thắt nút
    const omamori = thing(100, 116, cord('M50 30C34 4 14 10 26 22C34 30 50 30 50 30C50 30 66 30 74 22C86 10 66 4 50 30', 'hw') + cord('M46 32L38 46M54 32L62 46', 'hw', 2.6) +
        path('M22 48L35 31H65L78 48V106Q78 112 72 112H28Q22 112 22 106Z', 'hr') +
        [[31, 60, 6.5], [70, 66, 5.5], [30, 86, 5.5], [70, 94, 6.5]].map(([x, y, r], i) => at(x, y, `<g stroke-width="1.2">${sakura(r, 'hy')}</g>`, i * 30)).join('') + line('M23 48H77', 'stroke-width="1.8"') +
        path('M38 52H62V104H38Z', 'hw') + word(50, 74, '御', 19) + word(50, 96, '守', 19) + dot(50, 31, 4.6, 'hw'));

    /* Lá tục ngữ: chữ đầu câu nằm trong vòng tròn ở góc phải, như bộ bài いろはかるた. */
    const fill = color => `<rect width="60" height="96" fill="var(--${color})" stroke="none"/>`;
    const proverb = (letter, body) => wrap(body + dot(43.5, 17, 11.5, 'hw') + word(43.5, 22.6, letter, 16));
    const inu = proverb('い', fill('hy') + path('M-2 78Q30 70 62 78V100H-2Z', 'hg') + at(30, 62, path('M-20 -10C-23 -20 -22 -28 -18 -29C-13 -28 -8 -23 -6 -19Z', 'ho') + path('M20 -10C23 -20 22 -28 18 -29C13 -28 8 -23 6 -19Z', 'ho') + path('M-22 0C-22 -15 -12 -21 0 -21S22 -15 22 0C22 13 12 19 0 19S-22 13 -22 0Z', 'ho') + path('M-20 6C-16 -1 -9 3 -4 -2Q0 -5 4 -2C9 3 16 -1 20 6C18 15 10 19 0 19S-18 15 -20 6Z', 'hw', bare) + dot(-9, -3, 2.4, 'hk', 0) + dot(9, -3, 2.4, 'hk', 0) + oval(0, 4, 3.4, 2.4, 'hk', 0) + line('M0 6V9M0 9Q-4 13 -8 10M0 9Q4 13 8 10') + oval(-14, 6, 3, 2, 'hp', 0) + oval(14, 6, 3, 2, 'hp', 0)) +
        at(13, 25, path('M-3 -19H3V15H-3Z', 'wd'), -40) + line('M23.5 35.5L26.5 31M28.5 37.5L33.5 34.5', 'stroke="var(--hr)" stroke-width="2.2"'));
    // dấu chân mèo dưới kính lúp, cạnh đĩa cá chỉ còn xương
    const paw = [[0, 2, 3], [-4.4, -1.4, 1.6], [-1.6, -4.2, 1.6], [1.6, -4.2, 1.6], [4.4, -1.4, 1.6]].map(([x, y, r]) => dot(x, y, r, 'hk', 0)).join('');
    const ron = proverb('ろ', fill('hb2') + at(9, 23, paw, 24, 0.8) + at(17, 9, paw, 12, 0.8) + cord('M35 57L50 71', 'wd', 4.2) + dot(24, 46, 16.5, 'hw') + at(24, 47.5, paw, 18, 1.75) + line('M13.5 41C15 37 18 34.500 21.500 33.700', 'stroke="var(--hs)" stroke-width="2.4"') +
        oval(27, 85, 23, 7.5, 'hw') + path('M8 85C10 79.5 16 79.5 18 85C16 89 10 89 8 85Z', 'hs') + dot(12, 84, 1.1, 'hk', 0) + line('M18 85H41M23 81V89M28 81V89M33 81.500V88.500M41 85L46 81V89Z', 'stroke-width="1.7"'));
    const dango = proverb('は', fill('hp2') + at(8, 12, sakura(13), 10) + at(6, 44, sakura(8, 'hw'), 40) + at(54, 46, sakura(7), 0) + at(31, 62, cord('M0 -26V32', 'wd3', 2.4) + dot(0, -14, 9.5, 'hp') + dot(0, 3, 9.5, 'hw') + dot(0, 20, 9.5, 'hg')));
    const yama = proverb('ち', fill('hs') + dot(16, 20, 7, 'hy') + path('M-6 84L27 37Q31 33 35 37L68 84Z', 'fj') + path('M20 47L27 37Q31 33 35 37L42 47L37 52L32 46L27 53Z', 'hw') + path('M-2 82H62V100H-2Z', 'hg') + path('M8 88Q13 81 18 88Z', 'wd3') + path('M20 89Q28 76 36 89Z', 'wd3') + path('M37 90Q47 70 57 90Z', 'wd3'));
    // cửa gỗ cài hai then, then nào cũng khóa
    const lock = `<path d="M-6.500 1V-6A6.500 6.500 0 0 1 6.500 -6V1" stroke-width="4.800"/><path d="M-6.500 1V-6A6.500 6.500 0 0 1 6.500 -6V1" stroke="var(--hw)" stroke-width="2"/>${path('M-10 0H10V15H-10Z', 'hy')}${dot(0, 6, 2.3, 'hk', 0)}${line('M0 6V11', 'stroke-width="2"')}`;
    const nen = proverb('ね', fill('wd3') + line('M15 0V96M30 0V96M45 0V96', 'stroke="var(--wd2)" stroke-width="1.600"') + [36, 68].map(y => path(`M-2 ${y}H62V${y + 7}H-2Z`, 'hc') + dot(7, y + 3.5, 1.3, 'hw', 0) + dot(53, y + 3.5, 1.3, 'hw', 0) + at(27, y + 6, lock)).join(''));
    // thỏ ngủ quên, rùa đã tới gần cờ
    const yudan = proverb('ゆ', fill('hw') + path('M-2 44Q18 32 62 50V100H-2Z', 'hg') + path('M-2 66Q28 56 62 68V100H-2Z', 'hg2') + line('M9 41V13', 'stroke-width="2.2"') + path('M9 13L23 18L9 23Z', 'hr') +
        at(26, 39, dot(-10.5, -3.5, 3.2, 'hy') + dot(-11.5, -4, 0.8, 'hk', 0) + path('M-7 1H-3V4H-7ZM4 1H8V4H4Z', 'hy') + path('M-9 1A9.500 9.500 0 0 1 10 1Z', 'wd') + line('M-4 -6L-1.500 1M5 -6L2.500 1', 'stroke-width="1.100"')) +
        path('M20 86C20 74 30 70 40 71C51 72 56 79 55 86Z', 'hw') + dot(55, 81, 3.6, 'hw') + path('M22 73C27 63 36 61 41 64C43 68 34 74 26 76Z', 'hw') + path('M27 71C31 66 35 65 38 66', 'none', 'stroke="var(--hp)" stroke-width="2"') + dot(18, 79, 9, 'hw') + line('M10.500 79Q13 81.500 15.500 79M20 79Q22.500 81.500 25 79M16 83Q18 84.500 20 83', 'stroke-width="1.500"') + line('M29 53H34L29 59H34M40 46H43.500L40 50H43.500', 'stroke-width="1.500" stroke="var(--hw)"'));

    /* Lưng bài: ba họa tiết vải cổ, giữa là hoa của Hanano. Họa tiết cắt bên trong khung để không lem ra mép lá. */
    const back = (color, body) => wrap(fill(color) + `<svg x="2" y="2" width="56" height="92" viewBox="2 2 56 92" style="overflow:hidden">${body}</svg>` + dot(30, 48, 12.5, 'hw') + at(30, 48, `<path transform="translate(-256 -256)" d="${BLOOM}" stroke="var(--hr)" stroke-width="34"/>`, 0, 0.05));
    let waves = '';
    for (let row = 0; row < 16; row++) for (let x = row % 2 ? -13 : 0; x < 75; x += 26) waves += [[13, 'hw'], [9, 'hs'], [4.8, 'hw']].map(([r, color]) => dot(x, 2 + row * 6.5, r, color)).join('');
    const seigaiha = back('hs', `<g stroke="var(--ha)" stroke-width="1.5">${waves}</g>`);
    const S = 18, H = S * Math.sqrt(3) / 2;
    let hemp = '';
    for (let row = 0; row < 7; row++) for (let col = -1; col < 4; col++) {
        const x = col * S + (row % 2) * S / 2, y = row * H, a = [x, y], b = [x + S, y], c = [x + S / 2, y + H], d = [x + S * 1.5, y + H];
        for (const corners of [[a, b, c], [b, d, c]]) {   // mỗi tam giác: ba cạnh, và ba nét từ tâm ra ba góc
            const n = pair => pair.map(v => v.toFixed(1)), middle = [0, 1].map(k => corners.reduce((sum, corner) => sum + corner[k], 0) / 3);
            hemp += `M${corners.map(n).join('L')}Z${corners.map(corner => `M${n(middle)}L${n(corner)}`).join('')}`;
        }
    }
    const asanoha = back('hg2', line(hemp, 'stroke="var(--hw)" stroke-width="1.1"'));
    let arrows = '';
    for (let col = 0; col < 7; col++) for (let row = -1; row < 5; row++) {
        const x = col * 9 - 1.5, y = row * 20 + (col % 2) * 10;
        arrows += path(`M${x} ${y}L${x + 4.5} ${y + 5}L${x + 9} ${y}V${y + 20}L${x + 4.5} ${y + 25}L${x} ${y + 20}Z`, (row + col + 1) % 2 ? 'hr' : 'hw', 'stroke="var(--hr)" stroke-width=".8"') + line(`M${x + 4.5} ${y + 5}V${y + 25}`, 'stroke-width=".7"');
    }
    const yagasuri = back('hw', arrows);

    /* Hiệu ứng bay: mỗi mùa cất trong một lọ nút bần, riêng bong bóng là lọ nước xà phòng cắm ống thổi. */
    const jar = (sky, inside) => thing(92, 116, path('M30 22V28C16 34 10 44 10 56V98Q10 110 22 110H70Q82 110 82 98V56C82 44 76 34 62 28V22Z', sky) + inside +
        line('M18 60C18.5 50 22 44 28 40', 'stroke="var(--hw)" stroke-width="3.4"') + path('M34 5H58L56 18H36Z', 'wd3') + path('M28 16H64Q67 16 67 20.5T64 25H28Q25 25 25 20.5T28 16Z', 'hw'));
    const LEAF = 'M0 4Q-2.2 4.2 -5 4.9Q-4.2 2.2 -5.9 2.5Q-7.1 2.4 -11 0.3Q-7.2 -2 -6 -2.3Q-7.9 -4 -9.3 -9.1Q-4.2 -7.8 -2.5 -5.9Q-2.8 -9.1 0 -14Q2.8 -9.1 2.5 -5.9Q4.2 -7.8 9.3 -9.1Q7.9 -4 6 -2.3Q7.2 -2 11 0.3Q7.1 2.4 5.9 2.5Q4.2 2.2 5 4.9Q2.2 4.2 0 4Z';
    const heap = (color, extra) => path('M10 90Q28 80 46 87T82 85V98Q82 110 70 110H22Q10 110 10 98Z', color, extra);
    const petal = (x, y, turn, color = 'hp') => at(x, y, path('M0 12C-11 5 -10 -9 -2 -13L0 -10L2 -13C10 -9 11 5 0 12Z', color, 'stroke-width="3"'), turn, 0.62);
    const leaf = (x, y, turn, color, s = 0.86) => at(x, y, line('M0 3L1 13', 'stroke-width="2.4"') + path(LEAF, color, 'stroke-width="2"'), turn, s);
    const flake = (x, y, s) => at(x, y, `<g stroke="var(--hw)" stroke-width="2.6">${[0, 60, 120].map(turn => at(0, 0, line('M0 -13V13M-5 -12L0 -7L5 -12M-5 12L0 7L5 12'), turn)).join('')}</g>`, 0, s);
    const lit = (x, y, turn) => [[15, 0.35], [9, 0.75]].map(([r, alpha]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--glow)" fill-opacity="${alpha}" stroke="none"/>`).join('') +
        at(x, y, `<g stroke-width="2">${path('M-5.5 -1C-8 9 -4.5 13.8 0 13.8S8 9 5.5 -1Z', 'glow')}${path('M-1 -6C-8 -9 -13 -3 -13 5C-8 5 -3 1 -1 -3ZM1 -6C8 -9 13 -3 13 5C8 5 3 1 1 -3Z', 'hc')}${path('M-4.2 -4.5C-4.4 -12 4.4 -12 4.2 -4.5Q0 -2.5 -4.2 -4.5Z', 'hr')}</g>`, turn, 0.62);
    const foam = (x, y, r) => dot(x, y, r, 'hs') + line(`M${x - r * 0.6} ${y - r * 0.1}A${r * 0.6} ${r * 0.6} 0 0 1 ${x - r * 0.1} ${y - r * 0.6}`, 'stroke="var(--hw)" stroke-width="2.6"') + line(`M${x + r * 0.62} ${y + r * 0.1}A${r * 0.62} ${r * 0.62} 0 0 1 ${x + r * 0.1} ${y + r * 0.62}`, 'stroke="var(--hp)" stroke-width="2.2"');
    const fubuki = jar('hs', heap('hp2') + petal(26, 96, 70) + petal(46, 98, -30, 'hp2') + petal(66, 95, 100) + petal(30, 72, -40) + petal(60, 66, 35, 'hp2') + petal(46, 46, 80));
    const momiji = jar('hw', heap('ho') + leaf(27, 94, 60, 'hr') + leaf(64, 95, -50, 'hy') + leaf(46, 98, 10, 'hr') + leaf(31, 64, -30, 'ho') + leaf(61, 54, 40, 'hr'));
    const hatsuyuki = jar('hc', heap('hw') + flake(32, 66, 0.8) + flake(61, 60, 1) + flake(45, 41, 0.6));
    const hotaru = jar('ha', heap('hg2') + line('M20 92Q18 78 26 70M30 90Q32 80 27 74M66 90Q70 74 62 66M72 92Q74 82 78 78', 'stroke="var(--hg)" stroke-width="3"') + lit(34, 56, 40) + lit(60, 48, -50) + lit(47, 80, 20));
    const shabondama = thing(92, 116, cord('M40 66L62 20', 'hg', 4) + foam(70, 13, 10.5) + foam(36, 20, 14) + foam(17, 44, 8.5) + foam(72, 40, 7) +
        path('M24 58H64V64C74 68 78 74 78 82V100Q78 110 68 110H20Q10 110 10 100V82C10 74 14 68 24 64Z', 'pk') + path('M21 52H67V61H21Z', 'hw') + path('M18 82H70V101H18Z', 'hw') + word(44, 97, 'しゃぼん', 12.5));

    const ART = { omamori, inu, ron, dango, yama, nen, yudan, seigaiha, asanoha, yagasuri, fubuki, momiji, hatsuyuki, shabondama, hotaru, ...ornaments };
    const bubble = `<svg class="daily-thing" viewBox="0 0 100 96" fill="none" stroke="var(--hk)" stroke-width="2.600" stroke-linejoin="round" aria-hidden="true">${path('M18 22H82Q92 22 92 32V60Q92 70 82 70H40L24 84V70H18Q8 70 8 60V32Q8 22 18 22Z', 'hw')}${word(50, 43, 'いらっ', 16)}${word(50, 62, 'しゃい', 16)}</svg>`;
    const nothing = `<svg class="daily-thing" viewBox="0 0 100 96" fill="none" stroke="var(--dim-ink)" stroke-width="2.600" stroke-dasharray="6 7" aria-hidden="true"><ellipse cx="50" cy="74" rx="38" ry="12"/></svg>`;
    return { ART, ORIGINAL: { reader: bubble, host: ornaments.mike, back: BACK, air: nothing, header: nothing, window: pagoda(), mat: nothing }, bead };
})();
