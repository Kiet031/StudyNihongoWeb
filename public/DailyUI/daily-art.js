// Tranh của trang Bài tập mỗi ngày: mười lá bài hoa (花かるた), căn phòng, phong cảnh và các bạn chơi.
// Vẽ bằng SVG phẳng viền mực như phần còn lại của web; màu lấy từ biến --h* trong daily.css nên tự đổi theo giao diện sáng, tối.
window.DailyArt = (() => {
    const f1 = n => +n.toFixed(2);
    const pol = (r, deg) => [r * Math.sin(deg * Math.PI / 180), -r * Math.cos(deg * Math.PI / 180)];   // 0 độ là hướng lên
    const at = (x, y, body, rot = 0, s = 1) => `<g transform="translate(${f1(x)} ${f1(y)})${rot ? ` rotate(${rot})` : ''}${s !== 1 ? ` scale(${s})` : ''}">${body}</g>`;
    const ring = (n, body, off = 0) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${f1(off + i * 360 / n)})">${body}</g>`).join('');
    const dot = (x, y, r, fill, line = 1) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" fill="var(--${fill})"${line ? '' : ' stroke="none"'}/>`;
    const path = (d, fill = 'none', extra = '') => `<path d="${d}" fill="${fill === 'none' ? 'none' : `var(--${fill})`}" ${extra}/>`;

    // bông cánh tròn nối nhau, cùng kiểu nét với hanamaru của logo
    function scallop(n, r, bulge = 1.12) {
        const p = Array.from({ length: n }, (_, i) => pol(r * 0.8, (i + 0.5) * 360 / n)), chord = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), a = f1(chord / 2 * bulge);
        return `M${p[0].map(f1)}${p.slice(1).concat([p[0]]).map(q => `A${a} ${a} 0 0 1 ${q.map(f1)}`).join('')}Z`;
    }
    const ume = (r, c = 'hp') => `${path(scallop(5, r, 1.25), c)}${ring(5, `<path d="M0 ${f1(-r * 0.2)}V${f1(-r * 0.5)}" stroke-width=".9"/><circle cy="${f1(-r * 0.56)}" r=".9" fill="var(--hk)" stroke="none"/>`, 36)}${dot(0, 0, f1(r * 0.2), 'hy')}`;
    const sakura = (r, c = 'hp2') => `${ring(5, path(`M0 0C${f1(-r * 0.62)} ${f1(-r * 0.3)} ${f1(-r * 0.52)} ${f1(-r * 0.92)} ${f1(-r * 0.2)} ${f1(-r)}L0 ${f1(-r * 0.8)}L${f1(r * 0.2)} ${f1(-r)}C${f1(r * 0.52)} ${f1(-r * 0.92)} ${f1(r * 0.62)} ${f1(-r * 0.3)} 0 0Z`, c))}${ring(5, `<path d="M0 0V${f1(-r * 0.42)}" stroke="var(--hr)" stroke-width=".9"/>`)}${dot(0, 0, f1(r * 0.15), 'hy')}`;
    const kikyo = (r, c = 'hb', c2 = 'hb2') => `${ring(5, path(`M0 ${f1(-r * 0.1)}C${f1(-r * 0.56)} ${f1(-r * 0.34)} ${f1(-r * 0.4)} ${f1(-r * 0.74)} 0 ${f1(-r)}C${f1(r * 0.4)} ${f1(-r * 0.74)} ${f1(r * 0.56)} ${f1(-r * 0.34)} 0 ${f1(-r * 0.1)}Z`, c))}${ring(5, `<path d="M0 ${f1(-r * 0.24)}V${f1(-r * 0.7)}" stroke="var(--${c2})" stroke-width="1.2"/>`)}${path(scallop(5, r * 0.26, 1.2), 'hw')}${dot(0, 0, f1(r * 0.1), 'hy')}`;
    const kiku = (r, c = 'hy', c2 = 'hw', n = 13) => {
        const petal = (a, b, w) => `M${f1(-w * 0.6)} ${f1(-a)}L${f1(-w)} ${f1(-b)}A${f1(w)} ${f1(w)} 0 0 1 ${f1(w)} ${f1(-b)}L${f1(w * 0.6)} ${f1(-a)}Z`;
        return `${ring(n, path(petal(r * 0.2, r * 0.84, r * 0.2), c))}${ring(n, path(petal(r * 0.1, r * 0.5, r * 0.13), c2), 180 / n)}${dot(0, 0, f1(r * 0.17), 'ho')}`;
    };
    const botan = r => `${path(scallop(9, r), 'hp')}${path(scallop(8, r * 0.76), 'hp2')}${path(scallop(7, r * 0.54), 'hp')}${path(scallop(5, r * 0.33), 'hp2')}${ring(5, dot(0, f1(-r * 0.09), 1, 'hy', 0))}${dot(0, 0, f1(r * 0.11), 'hy')}`;
    const leaf = (l, w, c = 'hg') => `${path(`M0 0C${-w} ${f1(-l * 0.3)} ${f1(-w * 0.8)} ${f1(-l * 0.75)} 0 ${-l}C${f1(w * 0.8)} ${f1(-l * 0.75)} ${w} ${f1(-l * 0.3)} 0 0Z`, c)}<path d="M0 0V${f1(-l * 0.72)}" stroke-width=".8"/>`;
    function momiji(r, c = 'ho') {
        const lobes = [[-140, 0.5], [-96, 0.82], [-49, 0.98], [0, 1.1], [49, 0.98], [96, 0.82], [140, 0.5]], p = [];
        lobes.forEach(([a, l], i) => {
            p.push(pol(r * l * 0.62, a - 13), pol(r * l * 0.72, a - 7.5), pol(r * l, a), pol(r * l * 0.72, a + 7.5), pol(r * l * 0.62, a + 13));
            if (i < 6) p.push(pol(r * 0.33, (a + lobes[i + 1][0]) / 2));
        });
        p.push(pol(r * 0.12, 180));
        return `<path d="M0 0L0 ${f1(r * 0.85)}" stroke-width="1.6"/>${path(`M${p.map(q => q.map(f1)).join('L')}Z`, c)}${[-96, -49, 0, 49, 96].map(a => `<path d="M0 0L${pol(r * 0.62, a).map(f1)}" stroke-width=".7"/>`).join('')}`;
    }
    const pine = r => `${path(`M${-r} 0A${r} ${r} 0 0 1 ${r} 0Q0 ${f1(r * 0.3)} ${-r} 0Z`, 'hg')}${[-72, -48, -24, 0, 24, 48, 72].map(a => `<path d="M0 0L${pol(r * 0.86, a).map(f1)}" stroke-width=".9"/>`).join('')}`;
    const iris = (c = 'ha', c2 = 'hb') => `${path('M0 0C-6 -4 -6.5 -13 0 -17C6.5 -13 6 -4 0 0Z', c2)}${at(0, 0, path('M0 0C-4 -4 -4 -11 0 -14C4 -11 4 -4 0 0Z', c2), -34)}${at(0, 0, path('M0 0C-4 -4 -4 -11 0 -14C4 -11 4 -4 0 0Z', c2), 34)}${[-62, 62].map(a => at(0, 0, `${path('M0 0C-6 3 -7.5 12 0 16C7.5 12 6 3 0 0Z', c)}<path d="M0 1.5V8" stroke="var(--hy)" stroke-width="1.8"/>`, -a)).join('')}${path('M0 -1C-7 3 -8 13 0 18C8 13 7 3 0 -1Z', c)}<path d="M0 2V10" stroke="var(--hy)" stroke-width="2.2"/>`;
    const raceme = (rows, r0) => Array.from({ length: rows }, (_, i) => { const k = 1 - i / rows, w = f1(0.6 + k * 4.4), r = f1(1.2 + k * (r0 - 1.2)), y = f1(i * r0 * 1.32); return `<ellipse cx="${-w}" cy="${y}" rx="${r}" ry="${f1(r * 0.9)}" fill="var(--${i % 2 ? 'hb2' : 'hb'})"/><ellipse cx="${w}" cy="${y}" rx="${r}" ry="${f1(r * 0.9)}" fill="var(--${i % 2 ? 'hb' : 'hb2'})"/>`; }).reverse().join('');
    const reeds = (list, base) => list.map(([x, y, a, l]) => `<path d="M${f1(30 + (x - 30) * 0.5)} ${base}Q${f1(x - a * 0.1)} ${f1((y + base) / 2)} ${x} ${y}" stroke="var(--hw)" stroke-width="2"/>` + at(x, y + 1, `${path(`M0 0C-4.4 ${f1(-l * 0.25)} -3.6 ${f1(-l * 0.75)} 0 ${-l}C3.6 ${f1(-l * 0.75)} 4.4 ${f1(-l * 0.25)} 0 0Z`, 'hw')}<path d="M0 -2V${f1(-l * 0.7)}" stroke-width=".8"/>`, a)).join('');
    const goose = 'M-4 -1.6Q-2 -2.4 0 0Q2 -2.4 4 -1.6';
    const fill = c => `<rect width="60" height="96" fill="var(--${c})" stroke="none"/>`;

    const CARDS = [
        /* 松 thông */ () => fill('hw') + `<circle cx="42" cy="20" r="10.5" fill="var(--hy)"/>` +
            `<path d="M31 100C27 82 38 72 30 58C24 47 32 38 25 26" stroke="var(--hk)" stroke-width="4.5"/>` + at(20, 28, pine(14)) + at(43, 49, pine(14)) + at(17, 62, pine(15)) + at(44, 80, pine(16)) + at(12, 92, pine(12)),
        /* 梅 mận */ () => fill('hs') +
            `<path d="M10 100L17 72L9 50L22 30L18 -2M17 72L40 58L52 62M22 30L42 18L48 4" stroke="var(--hk)" stroke-width="3.6"/>` +
            at(19, 66, ume(12)) + at(40, 40, ume(11, 'hw')) + at(20, 26, ume(10.5)) + at(46, 15, ume(9.5)) + at(43, 78, ume(11)) + dot(30, 88, 3.4, 'hp') + dot(9, 44, 2.8, 'hp') + dot(33, 10, 2.8, 'hw'),
        /* 桜 anh đào */ () => fill('hp') +
            at(14, 16, sakura(13), 10) + at(40, 11, sakura(12), -14) + at(30, 33, sakura(14), 24) + at(53, 34, sakura(11), 0) + at(8, 41, sakura(11), 40) + at(48, 54, sakura(9), 15) + at(19, 55, sakura(8.5), -10) +
            `<g><path d="M-2 66Q14 78 30 66Q46 78 62 66V100H-2Z" fill="var(--hw)"/><path d="M4 70L4 100H12V73.4M20 72V100H28V67.4M36 69.4V100H44V72.8M52 72V100H60V67" fill="var(--ha)" stroke="none"/><path d="M-2 66Q14 78 30 66Q46 78 62 66" stroke-width="2.4"/></g>`,
        /* 藤 tử đằng */ () => fill('hw') +
            `<path d="M-2 8C16 2 40 14 62 6" stroke-width="3.2"/>` + at(13, 17, raceme(11, 4.4)) + at(47, 16, raceme(12, 4.4)) + at(30, 20, raceme(15, 4.8)) +
            [[6, 8, -120], [18, 7, 160], [22, 9, 200], [38, 10, 165], [42, 9, 205], [54, 8, 120], [30, 8, 180]].map(([x, y, r]) => at(x, y, leaf(12, 4.6), r)).join(''),
        /* 菖蒲 diên vĩ */ () => fill('hy') +
            [[8, 34], [17, 52], [26, 58], [35, 44], [44, 68], [53, 40]].map(([x, y], i) => path(`M${x - 3} 100Q${x - 2} ${y + 24} ${x + (i % 2 ? 3 : -2)} ${y}Q${x + 3} ${y + 30} ${x + 3.4} 100Z`, i % 2 ? 'hg' : 'hg2')).join('') +
            `<path d="M21 100V34M42 100V58" stroke="var(--hg2)" stroke-width="2.6"/>` + at(21, 29, iris(), -6) + at(42, 56, iris(), 7, 0.94) + at(46, 22, path('M0 6C-4 2 -3 -6 0 -10C3 -6 4 2 0 6Z', 'ha')) + `<path d="M46 28C46 40 44 46 43 56" stroke="var(--hg2)" stroke-width="2"/>`,
        /* 牡丹 mẫu đơn */ () => fill('ha') +
            [[8, 62, -130], [20, 72, 170], [44, 74, 175], [54, 60, 125], [33, 78, 185], [10, 24, -60], [52, 22, 60]].map(([x, y, r]) => at(x, y, leaf(21, 8), r)).join('') + at(30, 42, botan(25)) + at(45, 84, botan(12)) + at(12, 86, path(scallop(5, 7), 'hp')),
        /* 萩 hồ chi */ () => {
            const bough = (p, n) => { const [x0, y0, x1, y1, x2, y2] = p, q = t => [(1 - t) ** 2 * x0 + 2 * t * (1 - t) * x1 + t * t * x2, (1 - t) ** 2 * y0 + 2 * t * (1 - t) * y1 + t * t * y2]; let out = `<path d="M${x0} ${y0}Q${x1} ${y1} ${x2} ${y2}" stroke="var(--hg2)" stroke-width="2.6"/>`;
                for (let i = 0; i < n; i++) { const [x, y] = q(0.3 + i / n * 0.72), d = i % 2 ? 1 : -1; out += at(x, y, at(0, 0, leaf(14, 6.4), -34) + at(0, 0, leaf(14, 6.4, 'hg2'), 34), d > 0 ? 150 : -20) + at(x - d * 3, y + d * 6, path(scallop(5, 5.4, 1.2), i % 3 ? 'hp' : 'hp2') + dot(0, 0, 1.5, 'hr', 0)); } return out; };
            return fill('hb2') + bough([4, 102, 4, 34, 54, 12], 4) + bough([20, 104, 26, 62, 62, 50], 3); },
        /* 芒 cỏ lau */ () => fill('ha') + `<circle cx="36" cy="30" r="17.5" fill="var(--hy)"/>` + `<g stroke="var(--hb2)" stroke-width="1.7">` + at(13, 13, path(goose), -8, 1.2) + at(22, 6.5, path(goose), -4) + `</g>` +
            reeds([[14, 52, -20, 17], [22, 45, 2, 20], [32, 49, 20, 19], [42, 50, 34, 19], [50, 57, 50, 16]], 80) + path('M-2 80Q28 62 62 74V100H-2Z', 'hg2') + path('M-2 90Q30 76 62 86V100H-2Z', 'hg'),
        /* 菊 cúc */ () => fill('hs') + `<path d="M28 100C28 84 34 70 30 48M46 100V80" stroke="var(--hg2)" stroke-width="3"/>` +
            [[27, 78, -62], [31, 66, 58], [28, 88, -110], [46, 94, 60]].map(([x, y, r]) => at(x, y, leaf(19, 8), r)).join('') + at(28, 32, kiku(23)) + at(47, 76, kiku(14, 'hp', 'hw', 11)),
        /* 紅葉 lá phong */ () => fill('hp2') + `<path d="M-2 79Q12 71 26 79T54 79T82 79V100H-2Z" fill="var(--hs)"/><path d="M-6 89Q8 83 20 89T44 89T68 89" stroke-width="1.3"/>` +
            at(24, 27, momiji(20), -14) + at(43, 57, momiji(16, 'hy'), 24) + at(14, 64, momiji(13, 'hr'), -30) + at(50, 17, momiji(11, 'hr'), 40),
    ];
    // 七草: sáu bông quanh một bông, đủ bảy. 満月: trăng tròn và thỏ. 百花: bông cúc đúng 100 cánh (12+16+20+24+28).
    const petalOf = (a, b, w) => `M${f1(-w * 0.55)} ${f1(-a)}L${f1(-w)} ${f1(-b)}A${f1(w)} ${f1(w)} 0 0 1 ${f1(w)} ${f1(-b)}L${f1(w * 0.55)} ${f1(-a)}Z`;
    const SPECIAL = {
        7: /* 七草 */ () => { const round = [sakura(11.5), kiku(10.6), ume(10.8), kiku(10.6, 'hb2', 'hw', 12), sakura(11.5, 'hw'), ume(10.8, 'ho')];
            return fill('hs') + `<g stroke="var(--hg2)" stroke-width="2.6">${[12, 19, 25, 30, 35, 41, 48].map((x, i) => `<path d="M${x} ${40 + Math.abs(3 - i) * 2}Q${f1(30 + (x - 30) * 0.6)} 62 30 74Q${f1(30 - (x - 30) * 0.3)} 84 ${f1(30 - (x - 30) * 0.62)} 100"/>`).join('')}</g>` + at(18, 63, leaf(15, 6), -70) + at(42, 63, leaf(15, 6), 70) +
                round.map((b, i) => { const [x, y] = pol(18.4, i * 60); return at(30 + x, 34 + y, b, i * 60); }).join('') + at(30, 34, botan(11.5)) + path('M20 72L30 75L20 80ZM40 72L30 75L40 80Z', 'hr') + dot(30, 75.5, 3, 'hr'); },
        30: /* 満月 */ () => fill('ha') + `<circle cx="30" cy="35" r="25" fill="var(--hy)"/>` + reeds([[9, 56, -24, 19], [15, 48, -8, 20], [47, 50, 10, 20], [53, 58, 28, 18]], 84) + path('M-2 82Q30 66 62 82V100H-2Z', 'hg2') +
            `<g transform="translate(30 73)" fill="var(--hw)"><path d="M-5 -27C-10 -40 -9 -49 -5.4 -49C-1.6 -49 -1 -40 -1.4 -28ZM2 -28C1.6 -40 3.4 -49 7 -48C10.4 -47 9 -37 5 -26Z"/><path d="M-13 1C-16 -12 -9 -19 0 -19C10 -19 16 -11 13 1Z"/><circle cy="-21" r="9.2"/><circle cx="14" cy="-3" r="3.4"/><path d="M-5.6 -41C-4.6 -38 -4 -34 -3.6 -30M6 -41C5.6 -38 4.6 -34 3.6 -30" stroke="var(--hp)" stroke-width="2.2"/><path d="M-3.6 -22V-20M3.6 -22V-20" stroke-width="2.2"/><path d="M-1.6 -17.6Q0 -16 1.6 -17.6" stroke-width="1.3"/></g>` + path('M-2 92Q30 78 62 92V100H-2Z', 'hg'),
        100: /* 百花 */ () => fill('hr') + [[13, 78, -40], [23, 84, -12], [37, 84, 12], [47, 78, 40]].map(([x, y, r]) => at(x, y + 10, leaf(24, 8), r)).join('') +
            at(30, 40, [[28, 20, 26.4, 2.7, 'hy'], [24, 16, 22, 2.6, 'hw'], [20, 11.4, 17, 2.4, 'hp'], [16, 7.4, 12.2, 2.1, 'hw'], [12, 3.4, 7.6, 1.6, 'hy']].map(([n, a, b, w, c], i) => ring(n, path(petalOf(a, b - w, w), c, 'stroke-width="1"'), i % 2 ? 180 / n : 0)).join('') + dot(0, 0, 3.2, 'ho')),
    };
    const FRAME = '<rect x="1.4" y="1.4" width="57.2" height="93.2" rx="3.4" fill="none" stroke="var(--ha)" stroke-width="4.2"/><rect x=".6" y=".6" width="58.8" height="94.8" rx="4" fill="none" stroke="var(--hk)" stroke-width="1.2"/>';
    const wrap = body => `<svg class="hana-art" viewBox="0 0 60 96" aria-hidden="true"><g fill="none" stroke="var(--hk)" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${body}</g>${FRAME}</svg>`;
    const face = i => wrap(CARDS[i % CARDS.length]());
    const BLOOM = 'M180 124.4A80 80 0 0 1 332 124.4A80 80 0 0 1 408 256A80 80 0 0 1 332 387.6A80 80 0 0 1 180 387.6A80 80 0 0 1 104 256A80 80 0 0 1 180 124.4Z';   // bông hoa của logo Hanano
    const NO = 'M270 190C266 240 244 304 214 310C188 314 174 284 180 252C188 210 226 186 270 186C314 186 340 218 338 256C336 296 308 322 274 332';   // chữ の của logo
    const special = n => wrap(SPECIAL[n]());
    const BACK = wrap(fill('ha') + `<rect x="7" y="7" width="46" height="82" rx="2" stroke="var(--hb)" stroke-width="1.1"/><g stroke="var(--hb)" stroke-width="26" transform="translate(30 48) scale(.098) translate(-256 -256)"><path d="${BLOOM}"/><path d="${NO}" stroke="var(--hb2)"/></g>` + [[30, 17], [30, 79]].map(([x, y]) => at(x, y, `<path d="${scallop(5, 4.6, 1.2)}" stroke="var(--hb)" stroke-width="1.1"/>`)).join(''));

    /* ───── Căn phòng: nhân vật, phong cảnh, đồ vật ───── */
    const svg = (cls, w, h, body, line = 2.2) => `<svg class="${cls}" viewBox="0 0 ${w} ${h}" fill="none" stroke="var(--hk)" stroke-width="${line}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
    const oval = (x, y, rx, ry, c, line = 1) => `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${rx}" ry="${ry}" fill="var(--${c})"${line ? '' : ' stroke="none"'}/>`;
    const flip = (body, w) => body + `<g transform="translate(${w} 0) scale(-1 1)">${body}</g>`;   // vẽ nửa trái, soi gương ra nửa phải

    // Mặt có ba kiểu, CSS bật theo data-mood của phòng: m-calm (đang chơi), m-happy (đúng), m-sorry (trượt).
    function mood(mx, gap, ey, my, { rx = 5, ry = 6.2, nose = 'hp', cheek = 22 } = {}) {
        const two = f => f(mx - gap, -1) + f(mx + gap, 1);
        const eye = x => oval(x, ey, rx, ry, 'hk', 0) + `<circle cx="${f1(x + rx * 0.3)}" cy="${f1(ey - ry * 0.36)}" r="${f1(rx * 0.38)}" fill="#fff" stroke="none"/>`;
        const lips = `<path d="M${mx} ${my - 2}V${my + 1}Q${mx - 5} ${my + 8} ${mx - 11.5} ${my + 3.4}M${mx} ${my + 1}Q${mx + 5} ${my + 8} ${mx + 11.5} ${my + 3.4}"/>`;
        return two(x => oval(x + (x < mx ? -1 : 1) * (cheek - gap * 0.35), my, 6.6, 4.2, 'hp', 0)) +
            `<g class="m-calm"><g class="look">${two(eye)}</g>${lips}</g>` +
            `<g class="m-happy">${two(x => `<path d="M${x - rx - 3} ${ey + 3}Q${x} ${ey - 9} ${x + rx + 3} ${ey + 3}" stroke-width="3.4"/>`)}<path d="M${mx - 10} ${my + 1}Q${mx} ${my + 5} ${mx + 10} ${my + 1}Q${mx + 8} ${my + 16} ${mx} ${my + 16}T${mx - 10} ${my + 1}Z" fill="var(--hr)"/><path d="M${mx - 5} ${my + 13}Q${mx} ${my + 8} ${mx + 5} ${my + 13}Q${mx} ${my + 17} ${mx - 5} ${my + 13}Z" fill="var(--hp)" stroke="none"/></g>` +
            `<g class="m-sorry">${two(eye)}${two((x, s) => `<path d="M${x + s * 8} ${ey - ry - 4}Q${x} ${ey - ry - 7} ${x - s * 7} ${ey - ry - 11}" stroke-width="2.8"/>`)}<path d="M${mx - 8} ${my + 7}Q${mx - 4} ${my + 2} ${mx} ${my + 6}T${mx + 8} ${my + 5}"/><path d="M${mx + gap * 1.72} ${ey - 24}C${mx + gap * 1.72 - 7} ${ey - 13} ${mx + gap * 1.72 + 7} ${ey - 13} ${mx + gap * 1.72} ${ey - 24}Z" fill="var(--hs)"/></g>` +
            `<path d="M${mx - 4.8} ${my - 7.4}Q${mx} ${my - 9.6} ${mx + 4.8} ${my - 7.4}Q${mx + 3.6} ${my - 2.4} ${mx} ${my - 2}Q${mx - 3.6} ${my - 2.4} ${mx - 4.8} ${my - 7.4}Z" fill="var(--${nose})"/>`;
    }

    // Mèo tam thể cầm lá bài đọc: đầu ló sau lá, hai chân vịn mép lá.
    const HEAD = 'M27 68C25 38 49 23 80 23S135 38 133 68C132 94 111 108 80 108S28 94 27 68Z';
    const cat = () => svg('daily-cat', 160, 112,
        path('M33 52C28 35 26 19 29 8C30 4 34 3 37 6C48 13 58 21 64 29Z', 'ho') + path('M127 52C132 35 134 19 131 8C130 4 126 3 123 6C112 13 102 21 96 29Z', 'hc') +
        path('M39 37C36 29 35 21 36 15C43 19 49 25 53 29Z', 'hp', 'stroke="none"') + path('M121 37C124 29 125 21 124 15C117 19 111 25 107 29Z', 'hp', 'stroke="none"') +
        path(HEAD, 'hw') + path('M27 68C25 45 40 29 68 24C71 37 63 50 48 52C37 54 30 60 27 68Z', 'ho', 'stroke="none"') + path('M133 68C135 45 119 28 91 23.6C89 37 98 50 112 52C123 54 130 60 133 68Z', 'hc', 'stroke="none"') + path(HEAD) +
        '<path d="M33 80L10 76M34 87L12 90M127 80L150 76M126 87L148 90" stroke-width="1.6"/>' + mood(80, 22, 70, 86) + at(42, 24, sakura(10.5, 'hp'), -12));
    const paws = () => svg('daily-paws', 160, 34, flip(path('M22 2V17C22 27 28 31 36 31S50 27 50 17V2Z', 'hw') + '<path d="M31.500 20V28M40.500 20V28"/>', 160));

    const cushion = c => path('M12 196C40 184 140 184 168 196C176 202 176 210 168 214C140 224 40 224 12 214C4 210 4 202 12 196Z', c) + '<path d="M20 205C60 199 120 199 160 205" stroke-width="1.6"/>';
    const shiba = () => svg('daily-friend is-shiba', 180, 226, cushion('hb') +
        '<path d="M128 168C156 166 168 142 158 124C151 112 133 116 134 129" stroke-width="25"/><path d="M128 168C156 166 168 142 158 124C151 112 133 116 134 129" stroke="var(--ho)" stroke-width="20.5"/>' +
        path('M60 112C42 132 36 168 40 198H140C144 168 138 132 120 112Z', 'ho') + path('M72 116C64 140 64 172 68 198H112C116 172 116 140 108 116Z', 'hw', 'stroke="none"') +
        oval(46, 194, 17, 11, 'ho') + oval(134, 194, 17, 11, 'ho') + oval(73, 197, 15, 9, 'hw') + oval(107, 197, 15, 9, 'hw') + '<path d="M68 196V203M78 196V203M102 196V203M112 196V203" stroke-width="1.600"/>' +
        `<g class="head">${path('M54 108Q90 134 126 108L130 121Q90 150 50 121Z', 'hr')}${path('M84 134L74 160L90 150L106 160L96 134Z', 'hr')}${[[64, 121], [78, 128], [102, 128], [116, 121]].map(([x, y]) => dot(x, y, 2.4, 'hw', 0)).join('')}` +
        path('M41 58C35 38 34 20 41 12C44 8 49 9 52 12C62 21 70 27 76 32Z', 'ho') + path('M139 58C145 38 146 20 139 12C136 8 131 9 128 12C118 21 110 27 104 32Z', 'ho') + path('M46 45C43 35 43 26 46 21C52 26 58 31 62 34Z', 'hp', 'stroke="none"') + path('M134 45C137 35 137 26 134 21C128 26 122 31 118 34Z', 'hp', 'stroke="none"') +
        path('M35 74C35 44 58 29 90 29S145 44 145 74C145 103 122 118 90 118S35 103 35 74Z', 'ho') + path('M37 87C46 74 62 80 73 71C81 63 99 63 107 71C118 80 134 74 143 87C138 108 117 117 90 117S42 108 37 87Z', 'hw', 'stroke="none"') + path('M35 74C35 44 58 29 90 29S145 44 145 74C145 103 122 118 90 118S35 103 35 74Z') +
        oval(67, 54, 5.6, 3.6, 'hw', 0) + oval(113, 54, 5.6, 3.6, 'hw', 0) + mood(90, 23, 71, 88, { rx: 4.8, ry: 5.6, nose: 'hk', cheek: 25 }) + '</g>');

    // Thỏ mặc áo happi, tay cầm quạt in chữ の của logo.
    const uchiwa = `<path d="M0 18V40" stroke-width="5"/><path d="M0 18V40" stroke="var(--wd)" stroke-width="2"/><circle r="22" fill="var(--hy)"/><path d="${NO}" transform="scale(.088) translate(-262 -252)" stroke="var(--hr)" stroke-width="44"/>`;
    const rabbit = () => svg('daily-friend is-rabbit', 180, 226, cushion('hp') +
        path('M58 132C40 148 34 176 38 200H142C146 176 140 148 122 132Z', 'ha') + path('M76 132L90 168L104 132Z', 'hw') + '<path d="M72 134L90 180V200M108 134L90 180" stroke="var(--hw)" stroke-width="5"/>' + '<path d="M58 132C40 148 34 176 38 200H142C146 176 140 148 122 132"/>' +
        path('M36 178H144V190H37Z', 'hy') + oval(66, 199, 17, 9.5, 'hw') + oval(114, 199, 17, 9.5, 'hw') +
        `<g class="fan">${at(156, 122, uchiwa, 16)}${path('M126 144C138 142 148 148 152 156C154 164 144 170 136 166C126 162 122 150 126 144Z', 'ha')}${oval(149, 160, 8.5, 7.5, 'hw')}</g>` +
        `<g class="head">${path('M66 78C50 56 43 26 53 10C58 3 68 4 72 12C80 30 81 56 80 76Z', 'hw')}${path('M100 78C100 54 106 27 121 15C129 9 139 14 138 24C136 46 122 68 109 82Z', 'hw')}${path('M67 66C57 48 54 28 58 17C61 13 65 15 67 19C72 34 73 50 72 66Z', 'hp', 'stroke="none"')}${path('M106 66C108 48 114 32 124 23C129 20 132 23 131 28C128 43 118 58 110 70Z', 'hp', 'stroke="none"')}` +
        path('M37 106C37 80 59 67 90 67S143 80 143 106C143 131 121 143 90 143S37 131 37 106Z', 'hw') + mood(90, 22, 102, 119, { rx: 4.8, ry: 6, cheek: 24 }) + '</g>');

    // Búp bê daruma: lúc đầu có một mắt, xong bài mới vẽ mắt còn lại.
    const daruma = () => svg('daily-daruma', 120, 118, path('M60 5C96 5 114 33 114 65C114 97 93 113 60 113S6 97 6 65C6 33 24 5 60 5Z', 'hr') + path('M60 27C86 23 101 37 99 57C97 75 82 80 60 80S23 75 21 57C19 37 34 23 60 27Z', 'hw') +
        '<path d="M28 45C34 33 47 34 53 42M92 45C86 33 73 34 67 42" stroke-width="5"/>' + dot(42, 56, 10.5, 'hw') + dot(78, 56, 10.5, 'hw') + `<circle class="eye-two" cx="42" cy="56" r="5.600" fill="var(--hk)" stroke="none"/><circle cx="78" cy="56" r="5.600" fill="var(--hk)" stroke="none"/>` +
        '<path d="M56 62Q60 66 64 62M50 72Q60 68 70 72" /><path d="M36 73Q44 66 50 70M84 73Q76 66 70 70" stroke-width="3.400"/>' + '<path d="M16 88C26 82 32 92 24 97M104 88C94 82 88 92 96 97M20 104C30 100 36 104 38 111M100 104C90 100 84 104 82 111" stroke="var(--hy)" stroke-width="3"/>' + '<text x="60" y="105" text-anchor="middle" fill="var(--hy)" stroke="none" font-size="21" font-weight="800">福</text>');

    // Đèn lồng đếm số câu đúng liền nhau.
    const lamp = () => svg('daily-lamp', 44, 62, '<path class="cord" d="M22 -136V10"/><path class="body" d="M13 14C1 20 1 45 13 51H31C43 45 43 20 31 14Z"/><path class="rib" d="M6 23Q22 27 38 23M4.500 32.500Q22 36.500 39.500 32.500M6 42Q22 46 38 42" stroke-width="1.300"/><rect class="cap" x="11.500" y="9.500" width="21" height="5.500" rx="1.500"/><rect class="cap" x="11.500" y="50" width="21" height="5.500" rx="1.500"/>');

    // Quả cầu giấy kusudama: hai nửa treo chung một điểm, xong bài thì bung ra.
    const BALL = 'M80 22A46 46 0 0 0 80 114Z';
    const half = side => `<g class="half ${side}">${path(BALL, 'hy')}<path d="M80 22C58 40 58 96 80 114M36 58Q56 66 80 66M38 84Q58 92 80 92" stroke="var(--ho)" stroke-width="1.800"/>${at(56, 74, sakura(12, 'hp'))}${at(66, 42, ume(8, 'hw'))}${path(BALL)}</g>`;
    const kusudama = () => svg('daily-ball', 160, 150, `<path d="M80 -50V22" stroke-width="2.6"/><g class="ribbons">${['hp', 'hw', 'hs', 'hr', 'hy'].map((c, i) => `<path d="M${68 + i * 6} 26C${60 + i * 10} 56 ${74 + i * 3} 84 ${62 + i * 9} ${128 + (i % 2) * 16}" stroke-width="7"/><path d="M${68 + i * 6} 26C${60 + i * 10} 56 ${74 + i * 3} 84 ${62 + i * 9} ${128 + (i % 2) * 16}" stroke="var(--${c})" stroke-width="3.600"/>`).join('')}</g>${half('left')}<g transform="translate(160 0) scale(-1 1)">${half('right')}</g><circle cx="80" cy="22" r="5" fill="var(--hr)"/>`);

    /* phong cảnh sau hiên: mỗi thứ một hình riêng để CSS đặt chỗ theo màn hình */
    const fuji = () => svg('daily-fuji', 900, 360, path('M0 360C160 300 290 140 380 6C398 -2 414 8 430 2C446 -4 462 8 482 2C496 6 508 4 520 8C608 144 740 300 900 360Z', 'fj') + path('M380 6C398 -2 414 8 430 2C446 -4 462 8 482 2C496 6 508 4 520 8C545 48 566 78 588 106L566 96L540 142L510 104L478 162L448 108L416 156L390 102L360 132L338 90L312 106C336 76 358 40 380 6Z', 'sn'), 3.4);
    const roof = (y, w, c) => path(`M${70 - w} ${y}Q${70 - w * 0.6} ${y - 5} ${70 - w * 0.5} ${y - 17}H${70 + w * 0.5}Q${70 + w * 0.6} ${y - 5} ${70 + w} ${y}Q70 ${y + 7} ${70 - w} ${y}Z`, 'hc') + path(`M${70 - w * 0.46} ${y + 3}H${70 + w * 0.46}V${y + 25}H${70 - w * 0.46}Z`, c) + `<path d="M${70 - w * 0.16} ${y + 4}V${y + 25}M${70 + w * 0.16} ${y + 4}V${y + 25}"/>`;
    const pagoda = () => svg('daily-pagoda', 140, 290, '<path d="M70 62V8M62 22H78M63 32H77M64 42H76" stroke-width="3"/>' + dot(70, 7, 4, 'hy') + [[76, 40], [118, 46], [160, 52], [202, 58], [244, 64]].reverse().map(([y, w]) => roof(y, w, 'hr')).join('') + path('M22 269H118V292H22Z', 'hb2'), 2.6);
    // mây dải kiểu tranh cuộn (すやり霞)
    const cloud = (cls, d) => svg(`daily-cloud ${cls}`, 420, 120, path(d, 'cl'), 2.6);
    const CLOUD_A = 'M70 14H300A17 17 0 0 1 300 48H262A9 9 0 0 0 262 66H372A17 17 0 0 1 372 100H120A17 17 0 0 1 120 66H146A9 9 0 0 0 146 48H70A17 17 0 0 1 70 14Z', CLOUD_B = 'M170 16H330A16 16 0 0 1 330 48H300A8 8 0 0 0 300 64H352A16 16 0 0 1 352 96H70A16 16 0 0 1 70 64H176A8 8 0 0 0 176 48H170A16 16 0 0 1 170 16Z';
    // rặng anh đào chạy hết chiều ngang, sát mép hiên
    const grove = () => { const tint = ['hp', 'hp2', 'pk', 'hp', 'hp2']; let out = path('M0 200V92C120 60 240 78 340 96S560 60 700 82S960 108 1100 78S1380 60 1500 88S1700 96 1800 70V200Z', 'h1') + path('M0 200V128C160 104 300 130 420 134S700 104 860 126S1160 146 1320 122S1640 112 1800 132V200Z', 'h2');
        for (let i = 0; i < 24; i++) { const x = 10 + i * 78 + (i * 37) % 30, r = 34 + (i * 29) % 24, y = 160 - (i * 17) % 22; out += `<path d="M${x} 210V${y}" stroke-width="7"/>` + at(x, y, path(scallop(9, r, 1.2), tint[i % 5]), (i * 23) % 40) + at(x - r * 0.3, y - r * 0.2, path(`M${-r * 0.3} 0Q0 ${-r * 0.5} ${r * 0.36} ${-r * 0.1}`)) ; }
        return `<svg class="daily-grove" viewBox="0 0 1800 200" preserveAspectRatio="xMidYMax slice" fill="none" stroke="var(--hk)" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${out}</svg>`; };
    // cành anh đào mười nụ: mỗi câu đúng nở một bông
    const BUD = [[52, 60], [96, 40], [118, 92], [160, 66], [196, 112], [214, 60], [252, 92], [286, 130], [300, 78], [338, 112]];
    const branch = () => svg('daily-branch', 380, 190, '<path d="M-10 22C60 30 110 62 170 78S290 92 344 128" stroke-width="9"/><path d="M-10 22C60 30 110 62 170 78S290 92 344 128" stroke="var(--wd2)" stroke-width="5"/><path d="M60 42C76 36 86 34 98 40M96 56C104 70 110 80 118 92M172 78C184 88 190 98 196 112M200 82C206 74 210 66 214 60M262 92C274 104 280 116 286 130M282 98C290 90 296 84 300 78" stroke-width="3.600"/>' +
        [[30, 32, 13], [140, 100, 11], [74, 74, 12], [236, 118, 12], [178, 48, 10], [322, 146, 10]].map(([x, y, r], i) => at(x, y, sakura(r, ['hp', 'hp2', 'hw'][i % 3]), i * 31)).join('') +
        BUD.map(([x, y], i) => `<g transform="translate(${x} ${y})"><g class="bud">${path('M0 6C-6 3 -6 -5 0 -9C6 -5 6 3 0 6Z', 'hr')}</g><g class="bloom">${sakura(17, i % 3 ? 'hp' : 'hp2')}</g></g>`).join(''));
    const vase = () => svg('daily-vase', 110, 190, '<path d="M56 126C54 96 40 78 30 48M58 126C62 90 76 66 78 22M56 126C60 104 74 96 88 88" stroke-width="4"/>' + at(34, 74, leaf(22, 8), -70) + at(70, 66, leaf(20, 8, 'hg2'), 64) + at(50, 100, leaf(20, 8), -50) + at(30, 44, kiku(19)) + at(78, 24, kiku(17, 'hp', 'hw', 12)) + at(90, 84, ume(13, 'hw')) + path('M40 124H72C70 134 84 142 84 160C84 178 72 186 56 186S28 178 28 160C28 142 42 134 40 124Z', 'ha') + '<path d="M30 154Q43 146 56 154T82 154M31 166Q43 158 56 166T81 166" stroke="var(--hb)"/>');
    const ball = (c1, c2) => `<g>${`<circle r="30" fill="var(--${c1})"/>`}${ring(6, path('M0 0C-9 -8 -8 -22 0 -29C8 -22 9 -8 0 0Z', c2))}${ring(6, '<path d="M0 -8V-22" stroke="var(--hr)" stroke-width="1.600"/>')}${ring(6, path('M-5 -29.500Q0 -20 5 -29.500', 'hw'), 30)}${dot(0, 0, 5, 'hy')}<circle r="30"/></g>`;
    const toys = () => svg('daily-toys', 190, 110, at(44, 74, ball('hs', 'hw'), 14) + at(104, 80, ball('hy', 'hp'), -20, 0.84) + `<g transform="translate(152 78) rotate(9)">${path('M-20 -30H20V30H-20Z', 'hw')}<rect x="-15" y="-25" width="30" height="50" rx="2" fill="var(--ha)"/><g transform="scale(.05) translate(-256 -256)" stroke="var(--hb2)" stroke-width="30"><path d="${BLOOM}"/></g></g>`);
    // khay trà và que dango ba màu
    const snack = () => svg('daily-snack', 210, 120, path('M10 92C10 80 200 80 200 92V100C200 112 10 112 10 100Z', 'wd') + '<path d="M14 95C40 104 170 104 196 95" stroke-width="1.600"/>' +
        path('M30 60C22 60 14 52 16 46C24 44 32 48 34 54Z', 'ha') + '<path d="M50 34C52 14 84 14 86 34" stroke-width="5.500"/><path d="M50 34C52 14 84 14 86 34" stroke="var(--wd)" stroke-width="2"/>' + path('M30 62C30 42 46 34 68 34S106 42 106 62C106 82 92 90 68 90S30 82 30 62Z', 'ha') + path('M54 35C54 28 82 28 82 35Z', 'hb') + dot(68, 28, 3.4, 'hy') + `<g transform="translate(68 64) scale(.075) translate(-256 -256)" stroke="var(--hb2)" stroke-width="30"><path d="${BLOOM}"/></g>` +
        path('M118 62H150C150 80 146 90 134 90S118 80 118 62Z', 'hw') + '<path d="M119 70H149" stroke="var(--hb)" stroke-width="3"/>' + `<g transform="translate(176 88) rotate(12)"><path d="M0 8V-66" stroke-width="4.600"/><path d="M0 8V-66" stroke="var(--wd)" stroke-width="1.800"/>${dot(0, -52, 11, 'hp')}${dot(0, -31, 11, 'hw')}${dot(0, -10, 11, 'hg')}</g>`);

    // Bóng trúc in lên cửa giấy, và mấy miếng giấy hình hoa vá chỗ rách như ở nhà Nhật.
    const shade = () => {
        const stalk = (x, lean) => `<path d="M${x} 640C${x + lean} 420 ${x + lean * 1.6} 200 ${x + lean * 2.4} -20" stroke="var(--shade)" stroke-width="13"/>`;
        const spray = (x, y, s) => [-58, -22, 16, 52, 88].map((a, i) => at(x, y, `<path d="M0 0C-9 -20 -7 -48 0 -66C7 -48 9 -20 0 0Z" fill="var(--shade)" stroke="none"/>`, s * a + 90 * s, 0.8 + (i % 3) * 0.16)).join('');
        return svg('daily-shade', 200, 620, stalk(40, 14) + stalk(118, -10) + spray(62, 196, 1) + spray(56, 372, 1) + spray(104, 96, -1) + spray(112, 300, -1) + spray(70, 500, 1) + at(52, 470, sakura(17, 'hp2'), 20) + at(146, 214, sakura(15, 'hp'), -14) + at(150, 548, sakura(13, 'hp2'), 40), 1.8);
    };
    // Hoa rụng trên chiếu: mỗi câu đúng thêm một nhóm, nên càng về cuối bài phòng càng nhiều hoa.
    const fallen = () => Array.from({ length: 40 }, (_, i) => `<i class="daily-petal" data-group="${i % 10}" style="left:${(i * 61.8 + 7) % 98}%;top:${(i * 37.3 + 11) % 94}%;rotate:${i * 137 % 360}deg"></i>`).join('');

    // Cả căn phòng, xếp từ xa tới gần: phong cảnh ngoài hiên, chiếu, cửa giấy, hốc tường, các bạn chơi.
    const room = () => `<div class="daily-wall"><i class="daily-sun"></i>${cloud('is-a', CLOUD_A)}${cloud('is-b', CLOUD_B)}${fuji()}${pagoda()}${grove()}</div><div class="daily-floor">${fallen()}</div>${branch()}<div class="daily-shoji">${shade()}</div><div class="daily-alcove">${daruma()}${vase()}</div>${shiba()}${rabbit()}${snack()}${toys()}`;
    return { BACK, BLOOM, CARDS, face, special, sakura, ume, kiku, kikyo, momiji, cat, paws, daruma, lamp, kusudama, room };
})();
