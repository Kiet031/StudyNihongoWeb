// Tranh các món người học bày được trên thanh đầu trang của mọi trang. global-utils.js chỉ tải file này khi có món để bày.
// Trang Bài tập mỗi ngày và cửa hàng dùng lại các tranh đó và bộ nét vẽ chung ở đây (DailyUI/daily-art.js, daily-items.js).
// Màu lấy từ biến --h* trong nihongo.css nên tự đổi theo giao diện sáng, tối.
window.HananoOrnaments = (() => {
    const f1 = n => +n.toFixed(2);
    const at = (x, y, body, rot = 0, s = 1) => `<g transform="translate(${f1(x)} ${f1(y)})${rot ? ` rotate(${rot})` : ''}${s !== 1 ? ` scale(${s})` : ''}">${body}</g>`;
    const dot = (x, y, r, fill, line = 1) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" fill="var(--${fill})"${line ? '' : ' stroke="none"'}/>`;
    const oval = (x, y, rx, ry, c, line = 1) => `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${rx}" ry="${ry}" fill="var(--${c})"${line ? '' : ' stroke="none"'}/>`;
    const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill === 'none' ? 'none' : `var(--${fill})`}" ${extra}/>`;
    const line = (d, extra = '') => `<path d="${d}" ${extra}/>`;
    const cord = (d, color, w = 3) => line(d, `stroke-width="${w + 3.4}"`) + line(d, `stroke="var(--${color})" stroke-width="${w}"`);   // dây có viền mực
    const word = (x, y, text, size) => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="#1f2a44" stroke="none" style="font-family:var(--ds-font-mincho);font-weight:800">${text}</text>`;
    const svg = (cls, w, h, body, line = 2.2) => `<svg class="${cls}" viewBox="0 0 ${w} ${h}" fill="none" stroke="var(--hk)" stroke-width="${line}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
    const thing = (w, h, body) => svg('daily-thing', w, h, body);
    const bare = 'stroke="none"';
    const part = (name, body) => `<g class="p-${name}">${body}</g>`;   // phần cử động riêng được (daily-hosts.js)

    // 招き猫: mèo sứ trắng, chân giơ lên mời khách, ôm đồng tiền chữ 福
    const maneki = thing(124, 132, path('M27 126C15 104 24 76 42 70H80C98 76 107 104 95 126Q61 134 27 126Z', 'hw') +
        part('arm', path('M84 82C98 76 96 58 93 47C91 38 97 31 105 33C115 36 116 50 113 66C110 84 101 96 88 98Z', 'hw') + line('M99 34.5V41M106 34V40.5', 'stroke-width="1.8"')) +
        path('M32 28C28 14 29 5 34 3C42 5 50 11 54 17Z', 'hw') + path('M90 28C94 14 93 5 88 3C80 5 72 11 68 17Z', 'hw') + path('M36.5 21C35 15 35.5 11 37 9.5C41 11 45 14 47.5 17Z', 'hr', bare) + path('M85.5 21C87 15 86.5 11 85 9.5C81 11 77 14 74.5 17Z', 'hr', bare) +
        path('M24 47C22 25 40 14 61 14S100 25 98 47C97 65 82 75 61 75S25 65 24 47Z', 'hw') +
        oval(38, 55, 6, 4, 'hp', 0) + oval(84, 55, 6, 4, 'hp', 0) + line('M38 45Q45 36 52 45M70 45Q77 36 84 45', 'stroke-width="3"') + path('M57 50Q61 47.6 65 50Q63.5 54 61 54Q58.5 54 57 50Z', 'hr') + line('M61 54V57M61 57Q56 62 51 58M61 57Q66 62 71 58') +
        line('M29 52L15 49M30 58L17 60M93 52L107 49M92 58L104 60', 'stroke-width="1.6"') +
        cord('M38 72Q61 86 84 72', 'hr', 5) + oval(45, 102, 16, 19.5, 'hy') + `<g stroke-width="1.4">${oval(45, 102, 12, 15, 'hy')}</g>` + word(45, 108.5, '福', 18) + dot(61, 81, 6.4, 'hy') + line('M56 81H66M61 82V86', 'stroke-width="1.6"') +
        path('M61 99C69 94 79 98 79 106C79 113 68 116 60 112Z', 'hw') + oval(38, 126, 14, 6, 'hw') + oval(84, 126, 14, 6, 'hw'));

    // 風鈴: chuông thủy tinh vẽ cá vàng, dải giấy bay theo gió
    const goldfish = `<g stroke-width="1.4">${path('M0 0C6 -6 15 -5 18 0C15 5 6 6 0 0Z', 'hr')}${path('M1 0L-8 -6L-5 0L-8 6Z', 'hr')}</g>${dot(13.5, -1, 1.1, 'hk', 0)}`;
    const furin = thing(84, 136, line('M42 0V16') + path('M12 56C6 30 22 15 42 15S78 30 72 56C62 63 22 63 12 56Z', 'hs') + oval(42, 56, 30, 6.4, 'hw') + at(26, 38, goldfish, -10) + at(60, 47, goldfish, 188, 0.7) + line('M20 34C22 27 27 23 32 21.5', 'stroke="var(--hw)" stroke-width="3.4"') +
        line('M42 16V88') + dot(42, 68, 5, 'hy') + `<g transform="rotate(4 42 88)">${path('M31 88H53V132H31Z', 'hp2')}${word(42, 116, '夏', 17)}</g>`);

    // 鯉のぼり: cá bố và cá con trên một cây sào
    const carp = (body, scale) => path('M4 10C28 -2 68 2 92 16L118 5L111 23L119 41L92 32C68 45 28 45 4 35Z', body) + [40, 56, 72].map(x => [0, 1, 2].map(i => line(`M${x + (i % 2 ? 7 : 0)} ${8 + i * 9}q-7 4.5 0 9`, `stroke="var(--${scale})" stroke-width="2"`)).join('')).join('') + line('M32 3Q22 22 32 42') + oval(4, 22.5, 4.6, 12.8, 'hw') + dot(20, 17, 6.6, 'hw') + dot(21, 17, 2.9, 'hk', 0);
    const koinobori = thing(150, 136, line('M14 136V12', 'stroke-width="7"') + line('M14 136V12', 'stroke="var(--wd3)" stroke-width="3.2"') + line('M3 12H25M14 1V23M6.2 4.2L21.8 19.8M6.2 19.8L21.8 4.2', 'stroke-width="2"') + dot(14, 12, 4.6, 'hy') + at(20, 26, carp('ha', 'hb')) + at(20, 80, carp('hr', 'hy'), 0, 0.84));

    // Nét mặt cười, má hồng và mũi, dùng chung với các bạn trong phòng (daily-art.js).
    const cheeks = (mx, gap, y) => oval(mx - gap, y, 6.6, 4.2, 'hp', 0) + oval(mx + gap, y, 6.6, 4.2, 'hp', 0);
    const arcs = (mx, gap, ey, rx = 5, color = 'hk') => [mx - gap, mx + gap].map(x => `<path d="M${x - rx - 3} ${ey + 3}Q${x} ${ey - 9} ${x + rx + 3} ${ey + 3}"${color === 'hk' ? '' : ` stroke="var(--${color})"`} stroke-width="3.4"/>`).join('');
    const laugh = (mx, my) => `<path d="M${mx - 10} ${my + 1}Q${mx} ${my + 5} ${mx + 10} ${my + 1}Q${mx + 8} ${my + 16} ${mx} ${my + 16}T${mx - 10} ${my + 1}Z" fill="var(--hr)"/><path d="M${mx - 5} ${my + 13}Q${mx} ${my + 8} ${mx + 5} ${my + 13}Q${mx} ${my + 17} ${mx - 5} ${my + 13}Z" fill="var(--hp)" stroke="none"/>`;
    const grin = (mx, gap, ey, my, rx) => arcs(mx, gap, ey, rx) + laugh(mx, my);
    const snout = (mx, my, nose) => `<path d="M${mx - 4.8} ${my - 7.4}Q${mx} ${my - 9.6} ${mx + 4.8} ${my - 7.4}Q${mx + 3.6} ${my - 2.4} ${mx} ${my - 2}Q${mx - 3.6} ${my - 2.4} ${mx - 4.8} ${my - 7.4}Z" fill="var(--${nose})"/>`;
    const ring = (n, body, off = 0) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${f1(off + i * 360 / n)})">${body}</g>`).join('');
    const sakura = (r, c = 'hp2') => `${ring(5, path(`M0 0C${f1(-r * 0.62)} ${f1(-r * 0.3)} ${f1(-r * 0.52)} ${f1(-r * 0.92)} ${f1(-r * 0.2)} ${f1(-r)}L0 ${f1(-r * 0.8)}L${f1(r * 0.2)} ${f1(-r)}C${f1(r * 0.52)} ${f1(-r * 0.92)} ${f1(r * 0.62)} ${f1(-r * 0.3)} 0 0Z`, c))}${ring(5, `<path d="M0 0V${f1(-r * 0.42)}" stroke="var(--hr)" stroke-width=".9"/>`)}${dot(0, 0, f1(r * 0.15), 'hy')}`;

    // 三毛猫: đúng bạn mèo đọc bài trong phòng, ló đầu sau nét kẻ của thanh đầu trang như đang ló sau cửa sổ
    const HEAD = 'M27 68C25 38 49 23 80 23S135 38 133 68C132 94 111 108 80 108S28 94 27 68Z';
    const catHead = path('M33 52C28 35 26 19 29 8C30 4 34 3 37 6C48 13 58 21 64 29Z', 'ho') + path('M127 52C132 35 134 19 131 8C130 4 126 3 123 6C112 13 102 21 96 29Z', 'hc') +
        path('M39 37C36 29 35 21 36 15C43 19 49 25 53 29Z', 'hp', bare) + path('M121 37C124 29 125 21 124 15C117 19 111 25 107 29Z', 'hp', bare) +
        path(HEAD, 'hw') + path('M27 68C25 45 40 29 68 24C71 37 63 50 48 52C37 54 30 60 27 68Z', 'ho', bare) + path('M133 68C135 45 119 28 91 23.6C89 37 98 50 112 52C123 54 130 60 133 68Z', 'hc', bare) + path(HEAD) +
        '<path d="M33 80L10 76M34 87L12 90M127 80L150 76M126 87L148 90" stroke-width="1.6"/>';
    const catBloom = at(42, 24, sakura(10.5, 'hp'), -12);
    const catPaw = path('M-14 24V13C-14 4 -8 0 0 0S14 4 14 13V24Z', 'hw') + line('M-4.5 14V21M4.5 14V21');
    const mike = thing(146, 114, at(-7, 0, catHead + cheeks(80, 35, 86) + grin(80, 22, 70, 86) + snout(80, 86, 'hp') + catBloom + at(42, 91, catPaw) + at(118, 91, catPaw)));

    // Các bạn vừa đứng trên thanh đầu trang, vừa làm quản trò ở Bài tập mỗi ngày. HEADS: đầu của từng bạn, face là nét mặt đặt vào.
    const HEADS = {
        suzume: face => path('M8 62C8 26 28 8 57 8S106 28 106 62C106 88 86 100 57 100S8 88 8 62Z', 'hw') + path('M10 48C15 20 33 8 57 8S99 20 104 48C92 40 80 37 70 41Q57 47 44 41C34 37 22 40 10 48Z', 'wd3') +
            part('wing', path('M106 58C92 52 82 62 82 74C83 84 90 90 97 88C104 80 107 70 106 58Z', 'wd3') + line('M88 70Q93 75 99 72', 'stroke-width="1.8"')) + part('wing', path('M8 58C22 52 32 62 32 74C31 84 24 90 17 88C10 80 7 70 8 58Z', 'wd3') + line('M26 70Q21 75 15 72', 'stroke-width="1.8"')) +
            path('M8 62C8 26 28 8 57 8S106 28 106 62C106 88 86 100 57 100S8 88 8 62Z') + oval(33, 59, 6, 4.6, 'hc', 0) + oval(81, 59, 6, 4.6, 'hc', 0) + path('M50 64Q57 69 64 64Q63 74 57 76Q51 74 50 64Z', 'hc', bare) + face + line('M36 24Q40 20 45 21M69 21Q74 20 78 24', 'stroke-width="1.8"'),
        tanuki: face => dot(30, 25, 11, 'wd3') + dot(94, 25, 11, 'wd3') + dot(30, 25, 5.5, 'hc', 0) + dot(94, 25, 5.5, 'hc', 0) +
            path('M16 54C17 32 36 18 62 18S107 32 108 54C106 72 86 80 62 80S18 72 16 54Z', 'wd3') + path('M52 46C44 36 28 40 22 56C24 64 36 66 44 60C49 57 53 53 52 46ZM72 46C80 36 96 40 102 56C100 64 88 66 80 60C75 57 71 53 72 46Z', 'hc', bare) +
            oval(62, 62, 17, 13, 'hw', 0) + path('M16 54C17 32 36 18 62 18S107 32 108 54C106 72 86 80 62 80S18 72 16 54Z') + face + path('M56 54Q62 50.5 68 54Q66 60 62 60Q58 60 56 54Z', 'hk') +
            at(62, 19, part('leaf', path('M0 0C-14 -2 -18 -12 -14 -17C-4 -17 2 -10 0 0Z', 'hg') + path('M0 0C-1 -11 7 -18 17 -16C20 -10 12 0 0 0Z', 'hg') + line('M0 0Q-5 -8 -10 -13M0 0Q6 -8 12 -12', 'stroke-width="1.5"'))),
        kitsune: face => part('ear', path('M22 40C15 24 14 10 18 3C31 7 43 15 49 25Z', 'ho') + path('M18 3C15.5 8 15.5 15 17 22Q24 14 33 10.5Q26 5.5 18 3Z', 'hc')) + part('ear', path('M98 40C105 24 106 10 102 3C89 7 77 15 71 25Z', 'ho') + path('M102 3C104.5 8 104.5 15 103 22Q96 14 87 10.5Q94 5.5 102 3Z', 'hc')) +
            path('M14 48C18 30 36 20 60 20S102 30 106 48C98 62 84 78 60 78S22 62 14 48Z', 'ho') + path('M14 48C28 44 42 48 50 58Q60 50 70 58C78 48 92 44 106 48C98 62 84 78 60 78S22 62 14 48Z', 'hw', bare) + path('M14 48C18 30 36 20 60 20S102 30 106 48C98 62 84 78 60 78S22 62 14 48Z') +
            oval(33, 58, 5.5, 3.6, 'hp', 0) + oval(87, 58, 5.5, 3.6, 'hp', 0) + face + path('M54 59Q60 56 66 59Q64 65 60 65Q56 65 54 59Z', 'hk') + path('M60 24Q55 30 60 37Q65 30 60 24Z', 'hr', bare),
        akabeko: face => path('M20 26C10 20 9 9 15 4C18 12 24 16 32 18ZM60 26C70 20 71 9 65 4C62 12 56 16 48 18Z', 'hy') + path('M14 34C4 28 2 36 6 42C10 46 16 44 18 41ZM66 34C76 28 78 36 74 42C70 46 64 44 62 41Z', 'hr') +
            path('M12 42C12 24 24 15 40 15S68 24 68 42C70 66 60 84 40 84S10 66 12 42Z', 'hr') + path('M40 17C34 24 33 32 40 38C47 32 46 24 40 17Z', 'hw') + path('M14 66C20 58 30 56 40 56S60 58 66 66C62 78 54 84 40 84S18 78 14 66Z', 'hp2') + dot(33, 64, 1.9, 'hk', 0) + dot(47, 64, 1.9, 'hk', 0) + face,
        kappa: face => path('M20 48C22 32 38 24 62 24S102 32 104 48C104 68 88 78 62 78S20 68 20 48Z', 'hg') + path('M22 40C30 28 44 24 62 24S94 28 102 40L92 38L88 44L78 36L70 41L62 35L54 41L46 36L36 44L32 38Z', 'hc') +
            oval(62, 23, 27, 8.5, 'hw') + part('water', oval(62, 21.5, 20, 5, 'hs')) + oval(31, 61, 5.5, 3.6, 'hp', 0) + oval(93, 61, 5.5, 3.6, 'hp', 0) + face,
        teru: face => dot(52, 46, 31, 'hw') + path('M47 17Q52 11 57 17L56 22H48Z', 'hw') + oval(30, 55, 5.4, 3.6, 'hp', 0) + oval(74, 55, 5.4, 3.6, 'hp', 0) + face,
        ninja: face => part('tail', path('M100 34C110 26 116 30 122 22C124 34 114 40 102 40Z', 'hr') + path('M100 36C112 38 114 46 122 46C116 54 106 48 99 42Z', 'hr')) +
            path('M16 50C16 26 36 14 62 14S108 26 108 50C108 72 88 82 62 82S16 72 16 50Z', 'ha') + path('M25 53C25 45 42 42 62 42S99 45 99 53C99 63 82 67 62 67S25 63 25 53Z', 'hp2') + face +
            path('M17 41C20 28 40 24 62 24S104 28 107 41C92 34 78 33 62 33S32 34 17 41Z', 'hr') + path('M42 22Q62 18 82 22L81 35Q62 31.500 43 35Z', 'hs') + dot(47, 27, 1.2, 'hk', 0) + dot(77, 27, 1.2, 'hk', 0) + at(62, 27, `<g stroke-width="1.2">${ring(5, dot(0, -2.9, 2.4, 'hp'))}${dot(0, 0, 1.4, 'hy', 0)}</g>`),
        yuki: face => dot(60, 54, 29, 'hw') + path('M34 67C42 79 78 79 86 67C82 78 72 83 60 83S38 78 34 67Z', 'hs', bare) + dot(60, 54, 29, 'none') + cheeks(60, 18, 60) + face + path('M57 56L76 60L57 63Q54 59 57 56Z', 'ho') +
            part('hat', at(66, 28, path('M-19 0L-14 -23H14L19 0Z', 'hb') + line('M-17.5 -7Q0 -3 17.5 -7', 'stroke="var(--hy)" stroke-width="4"') + oval(0, 0, 23, 5.4, 'hb'), 11))
    };

    // 福良雀: chim sẻ phồng lông tròn như cục bông
    const suzume = thing(116, 108, path('M88 78L113 88L108 98L84 94Z', 'wd3') + cord('M46 97V104M41 104H51M70 97V104M65 104H75', 'ho', 2) + HEADS.suzume(dot(43, 49, 4.3, 'hk', 0) + dot(71, 49, 4.3, 'hk', 0) + dot(44.5, 47.4, 1.4, 'hw', 0) + dot(72.5, 47.4, 1.4, 'hw', 0) + path('M49 53Q57 48 65 53Q61 61 57 62Q53 61 49 53Z', 'hy') + line('M50 54Q57 57 64 54', 'stroke-width="1.8"')));

    // 狸: đội lá để biến hình, vỗ bụng tròn
    const tanuki = thing(124, 132, path('M92 122C116 126 124 104 114 88C106 78 94 84 92 96Z', 'wd3') + path('M116 92C121 101 119 113 111 119L102 108Q110 101 108 88Q113 88 116 92Z', 'hc', bare) + path('M92 122C116 126 124 104 114 88C106 78 94 84 92 96Z') +
        path('M24 126C12 100 22 74 44 70H80C102 74 112 100 100 126Q62 134 24 126Z', 'wd3') + oval(62, 101, 28, 25, 'hw') + line('M62 108L59 111M62 108L65 111M62 108V104', 'stroke-width="1.8"') +
        path('M25 82C16 88 17 104 28 106C38 108 44 103 42 97C38 95 36 90 36 84Z', 'wd3') + path('M99 82C108 88 107 104 96 106C86 108 80 103 82 97C86 95 88 90 88 84Z', 'wd3') +
        oval(38, 126, 14, 6, 'hc') + oval(86, 126, 14, 6, 'hc') + HEADS.tanuki(line('M33 53Q39 43 45 53M79 53Q85 43 91 53', 'stroke="var(--hw)" stroke-width="3.4"') + line('M62 60V63M62 63Q57 69 51 65M62 63Q67 69 73 65')));

    // 狐: sứ giả của đền Inari, yếm đỏ và chùm lúa
    const kitsune = thing(128, 132, path('M80 124C118 128 134 92 114 60C108 50 98 54 98 66C99 84 92 96 78 100Z', 'ho') + path('M114 60C108 50 98 54 98 66Q98 72 97 77Q104 72 109 78Q114 72 120 76Q119 68 114 60Z', 'hw') +
        path('M30 126C22 104 30 80 44 70H76C90 80 98 104 90 126Q60 134 30 126Z', 'ho') + path('M46 74C40 92 42 112 48 128H72C78 112 80 92 74 74Z', 'hw', bare) + line('M46 128V112M74 128V112') + oval(40, 126, 12, 6, 'hc') + oval(80, 126, 12, 6, 'hc') +
        path('M34 72Q60 86 86 72C90 88 78 102 60 102S30 88 34 72Z', 'hr') + dot(60, 84, 5.5, 'hy') + line('M56 84H64M60 84.5V88', 'stroke-width="1.5"') + HEADS.kitsune(line('M32 47Q40 39 48 48M88 47Q80 39 72 48', 'stroke-width="3.4"') + line('M60 65V67M60 67Q55 73 50 69M60 67Q65 73 70 69')));

    // 赤べこ: bò đỏ Aizu, đầu treo nên gật gù
    const akabeko = thing(140, 118, cord('M124 46C134 50 135 64 130 74', 'hr', 2.4) + path('M126 72L135 72L133 86L127 85Z', 'hc') +
        path('M46 86H64V112Q55 117 46 112ZM102 86H120V112Q111 117 102 112Z', 'hr') + path('M38 60C38 40 54 34 82 34S128 42 128 66C128 90 112 98 84 98S38 86 38 60Z', 'hr') + path('M64 90H80V113Q72 117 64 113ZM88 90H104V113Q96 117 88 113Z', 'hr') +
        [[112, 60, 10], [92, 78, 7.5]].map(([x, y, r]) => dot(x, y, r, 'hk') + `<circle cx="${x}" cy="${y}" r="${r}" stroke="var(--hw)" stroke-width="2.6"/>`).join('') + path('M74 34H106C108 48 100 56 90 56S72 48 74 34Z', 'hy') + line('M75 42Q90 49 106 42', 'stroke="var(--hr)" stroke-width="2.4"') +
        part('head', HEADS.akabeko(dot(26, 45, 6.5, 'hw') + dot(54, 45, 6.5, 'hw') + dot(27.5, 46, 3, 'hk', 0) + dot(52.5, 46, 3, 'hk', 0) + line('M30 72Q40 79 50 72'))));

    // 河童: đĩa nước trên đầu, mai rùa sau lưng, tay cầm dưa chuột
    const cucumber = path('M-6 -26C-6 -32 6 -32 6 -26V18C6 24 -6 24 -6 18Z', 'hg2') + line('M-1.5 -20V-14M2 -6V0M-1.5 8V13', 'stroke="var(--hy)" stroke-width="2"');
    const kappa = thing(132, 120, at(0, -12, path('M20 104C14 82 28 68 62 68S110 82 104 104C100 124 88 128 62 128S24 124 20 104Z', 'hg2') + path('M34 126C26 106 32 82 46 74H78C92 82 98 106 90 126Q62 134 34 126Z', 'hg') + path('M48 78H76C84 92 84 110 78 124Q62 128 46 124C40 110 40 92 48 78Z', 'hy') + line('M43 98Q62 104 81 98M62 80V126', 'stroke-width="1.6"') +
        oval(42, 126, 14, 6, 'hg') + oval(82, 126, 14, 6, 'hg') + at(110, 80, cucumber, 14) + path('M82 82C92 80 108 78 116 84C120 92 112 98 104 97C94 98 82 94 82 82Z', 'hg') + path('M42 84C34 80 24 86 24 94C26 102 36 102 40 96Z', 'hg') +
        HEADS.kappa(dot(42, 52, 5, 'hk', 0) + dot(82, 52, 5, 'hk', 0) + dot(43.7, 50, 1.7, 'hw', 0) + dot(83.7, 50, 1.7, 'hw', 0) + path('M46 60Q62 50 78 60Q76 71 62 72Q48 71 46 60Z', 'hy') + line('M47 61Q55 66 62 62Q69 66 77 61') + dot(58, 57.5, 0.9, 'hk', 0) + dot(66, 57.5, 0.9, 'hk', 0))));

    // てるてる坊主: búp bê vải treo ở hiên để cầu trời nắng
    const teru = thing(104, 134, line('M52 0V14') + path('M36 74C31 92 20 106 9 117C13 126 22 119 29 125C36 131 43 123 52 128C61 123 68 131 75 125C82 119 91 126 95 117C84 106 73 92 68 74Z', 'hw') + line('M43 90C41 102 37 112 32 119M61 90C63 102 67 112 72 119M52 94V121', 'stroke-width="1.6"') +
        cord('M35 74Q52 83 69 74', 'hr', 5) + path('M52 79C42 72 36 82 42 87C46 89 50 85 52 79C54 85 58 89 62 87C68 82 62 72 52 79Z', 'hr') + HEADS.teru(arcs(52, 13, 47, 3) + laugh(52, 50)));

    // 忍者: hai tay bắt ấn, khăn quàng bay
    const ninja = thing(130, 132, path('M40 124C32 104 38 86 48 78H76C86 86 92 104 84 124Q62 131 40 124Z', 'ha') + path('M50 78L62 98L74 78Z', 'hw') + path('M39 108Q62 116 85 108L86 117Q62 125 38 117Z', 'hr') + oval(48, 126, 12, 5.6, 'hc') + oval(76, 126, 12, 5.6, 'hc') +
        path('M42 84C32 88 30 100 40 104C48 106 56 103 58 97L50 90ZM82 84C92 88 94 100 84 104C76 106 68 103 66 97L74 90Z', 'ha') + path('M55 104C52 98 55 92 59 92L59 84C59 80 65 80 65 84L65 92C69 92 72 98 69 104Q62 107 55 104Z', 'hp2') + line('M62 82V103M56 98H68', 'stroke-width="1.4"') +
        path('M32 72Q62 90 92 72L95 82Q62 100 29 82Z', 'hr') + HEADS.ninja(arcs(62, 19, 54, 3)));

    // 雪だるま: người tuyết kiểu Nhật chỉ có hai quả cầu tuyết
    const yuki = thing(124, 134, line('M28 96L10 82M12 92L9 82L2 84M92 96L110 82M108 92L111 82L118 84', 'stroke-width="5"') + line('M28 96L10 82M12 92L9 82L2 84M92 96L110 82M108 92L111 82L118 84', 'stroke="var(--wd3)" stroke-width="2"') +
        dot(60, 100, 32, 'hw') + path('M32 114C42 128 78 128 88 114C82 126 72 132 60 132S38 126 32 114Z', 'hs', bare) + dot(60, 100, 32, 'none') + dot(60, 100, 2.6, 'hk') + dot(60, 113, 2.6, 'hk') +
        path('M72 82C80 90 80 102 76 110L64 106C68 98 66 90 62 84Z', 'hr') + path('M34 74Q60 92 86 74L89 83Q60 101 31 83Z', 'hr') + HEADS.yuki(dot(49, 50, 3.6, 'hk', 0) + dot(71, 50, 3.6, 'hk', 0) + line('M48 66Q60 76 72 66', 'stroke-width="2.6"')));

    return {
        ART: { maneki, furin, koinobori, mike, suzume, tanuki, kitsune, akabeko, kappa, teru, ninja, yuki },
        HEADS,
        f1, at, dot, oval, path, line, cord, word, svg, thing, bare, part, ring, sakura, arcs, laugh, grin, cheeks, snout, catHead, catBloom
    };
})();
