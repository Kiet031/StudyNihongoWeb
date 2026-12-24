// Hiệu ứng bay trên mọi trang, mua bằng GEM (chỗ "air" ở DailyUI/shop-items.js). global-utils.js chỉ tải file này khi người học đang
// dùng một hiệu ứng và không tắt nó ở Cài đặt.
// Tất cả vẽ trên một canvas phủ màn hình (.hanano-air ở nihongo.css), nằm dưới thanh đầu trang và hộp thoại, không nhận cú bấm nào:
// file này chỉ nghe chuột và ngón tay trên window, và luôn nhường những thứ bấm được của trang.
// Thêm hiệu ứng: thêm món ở shop-items.js, tranh cùng id ở daily-items.js và cách bay cùng id trong KINDS.
(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
    canvas.className = 'hanano-air';
    canvas.setAttribute('aria-hidden', 'true');
    const TAU = Math.PI * 2;
    const random = (from, to) => from + Math.random() * (to - from);
    // Tiến dần tới đích, màn 60 hay 120 hình mỗi giây cũng nhanh như nhau.
    const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
    const easeTurn = (from, to, rate, dt) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * (1 - Math.exp(-rate * dt));

    let kind = null;       // hiệu ứng đang bay, một mục của KINDS
    let width, height, ratio, tiles;
    let colors = {};       // các màu --h* đã đọc từ CSS
    let pieces = [];       // các mảnh đang bay
    let hold = [];         // các mảnh đang nằm trong tay, mảnh đầu là mảnh được bấm vào
    let gusts = [];        // các cơn gió do rê chuột hoặc vuốt nhanh
    let wisps = [];        // nét gió, bị cuốn theo cơn gió như các mảnh và để lại vệt
    let drops = [];        // giọt nước bắn ra khi bong bóng vỡ
    let time = 0, dawn = 0, last = 0, frameId = 0, ears = null;
    // Tay người học: chuột hoặc ngón tay. long: đã giữ bao lâu. lift: ngón tay che mất mảnh, nên mảnh nằm cao hơn ngón tay chừng này.
    const hand = { x: -999, y: -999, vx: 0, vy: 0, was: 0, at: 0, long: 0, lift: 0, down: false, mouse: false };

    /* ───── Tranh: vẽ sẵn mỗi hình một lần vào ô 30 × 30 có gốc ở giữa, mỗi khung hình chỉ việc dán ───── */
    const ink = name => colors[name] ??= getComputedStyle(canvas).getPropertyValue(`--${name}`);
    function tile(draw, size = kind.tile) {
        const sheet = document.createElement('canvas'), c = sheet.getContext('2d');
        sheet.width = sheet.height = Math.ceil(size * ratio);
        c.setTransform(sheet.width / 30, 0, 0, sheet.width / 30, sheet.width / 2, sheet.width / 2);
        c.lineJoin = c.lineCap = 'round';
        draw(c);
        return sheet;
    }
    function shape(c, d, fill, stroke = 'hk', line = 1.5) {
        const path = new Path2D(d);
        if (fill) { c.fillStyle = ink(fill); c.fill(path); }
        if (stroke) { c.strokeStyle = ink(stroke); c.lineWidth = line; c.stroke(path); }
    }
    function paste(sheet, x, y, size, turn = 0, flat = 1, alpha = 1) {
        const cos = Math.cos(turn) * ratio, sin = Math.sin(turn) * ratio;
        pen.globalAlpha = alpha * dawn;
        pen.setTransform(cos, sin, -sin * flat, cos * flat, x * ratio, y * ratio);
        pen.drawImage(sheet, -size / 2, -size / 2, size, size);
    }
    const PETAL = 'M0 12C-11 5 -10 -9 -2 -13L0 -10L2 -13C10 -9 11 5 0 12Z';
    // Lá phong: bảy thùy nhọn xòe từ cuống; mỗi thùy là [hướng, dài].
    const LOBES = [[-2.35, 7], [-1.6, 11], [-0.8, 13], [0, 14], [0.8, 13], [1.6, 11], [2.35, 7]];
    const spot = (angle, far) => `${(Math.sin(angle) * far).toFixed(1)} ${(-Math.cos(angle) * far).toFixed(1)}`;
    const LEAF = `M0 4${LOBES.map(([a, far], i) => `Q${spot(a - 0.3, far * 0.68)} ${spot(a, far)}Q${spot(a + 0.3, far * 0.68)} ${i < 6 ? spot((a + LOBES[i + 1][0]) / 2, 6.4) : '0 4'}`).join('')}Z`;
    const VEINS = LOBES.map(([a, far]) => `M0 2L${spot(a, far * 0.6)}`).join('');
    function maple(c, color) {
        for (const [paint, line] of [['hk', 3.4], [color, 1.3]]) shape(c, 'M0 3L1 13', '', paint, line);
        shape(c, LEAF, color, 'hk', 1.3);
        c.globalAlpha = 0.5;
        shape(c, VEINS, '', 'hk', 0.9);
    }
    // Bông tuyết sáu cánh. twigs: các cặp nhánh trên mỗi cánh, [cách tâm, dài].
    function crystal(c, twigs) {
        const arm = `M0 0V-13.5${twigs.map(([far, long]) => `M${-long * 0.86} ${-far - long / 2}L0 ${-far}L${long * 0.86} ${-far - long / 2}`).join('')}`;
        for (const [color, line] of [['hb', 3.6], ['hw', 1.5]]) for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); shape(c, arm, '', color, line); }
    }
    function firefly(c, tail) {   // nhìn từ trên: cánh cứng đang mở, ngực đỏ, đuôi tròn
        shape(c, 'M-5.5 -1C-8 9 -4.5 13.8 0 13.8S8 9 5.5 -1Z', tail);
        shape(c, 'M-1 -6C-8 -9 -13 -3 -13 5C-8 5 -3 1 -1 -3ZM1 -6C8 -9 13 -3 13 5C8 5 3 1 1 -3Z', 'hc');
        shape(c, 'M-4.2 -4.5C-4.4 -12 4.4 -12 4.2 -4.5Q0 -2.5 -4.2 -4.5Z', 'hr');
    }
    const arc = (c, r, from, to, color, line) => { c.beginPath(); c.arc(0, 0, r, from, to); c.strokeStyle = ink(color); c.lineWidth = line; c.stroke(); };

    /* ───── Mỗi hiệu ứng một cách bay và một cách phản ứng ─────
       many: nhiều hay ít mảnh. size: cỡ nhỏ nhất, lớn nhất. tile: cỡ tranh vẽ sẵn. drag: càng lớn thì gió vừa ngừng là đứng lại ngay.
       fly: vận tốc riêng (wx, wy) khi lặng gió. grab, held, free: vừa bấm vào, đang giữ, vừa buông. */
    const follow = (p, dt) => { p.x = ease(p.x, hand.x, 16, dt); p.y = ease(p.y, hand.y - hand.lift, 16, dt); };
    const KINDS = {
        // Cánh hoa nhẹ, vừa rơi vừa lật. Giữ một cánh thì bốn cánh gần nhất bay lại ghép thành bông hoa.
        fubuki: {
            many: 1, size: [18, 30], tile: 40, drag: 2.2,
            tiles: () => ['hp', 'hp2', 'pk'].map(color => tile(c => shape(c, PETAL, color))),
            fly(p, dt) {
                p.wx = Math.sin(p.age * 1.2) * 34;
                p.wy = 46 * p.depth;
                p.turn += Math.cos(p.age * 1.2) * 0.9 * dt;
                p.flat = Math.max(0.25, Math.abs(Math.cos(p.age * 1.7)));
            },
            grab: p => pieces.filter(other => other !== p).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)).slice(0, 4),
            held(p, dt, i) {
                const angle = hand.long * 0.5 + i * TAU / 5, rate = 5 + hand.long * 9;
                p.x = ease(p.x, hand.x + Math.sin(angle) * p.size * 0.42, rate, dt);
                p.y = ease(p.y, hand.y - hand.lift - Math.cos(angle) * p.size * 0.42, rate, dt);
                p.turn = easeTurn(p.turn, angle, 9, dt);
                p.flat = ease(p.flat, 1, 9, dt);
                p.size = ease(p.size, 38, 7, dt);
            },
            free(p, i) {
                const angle = hand.long * 0.5 + i * TAU / 5;
                p.vx += Math.sin(angle) * 170;
                p.vy -= Math.cos(angle) * 170;
                p.age = 0;
            }
        },
        // Lá chao như chiếc nôi: ra tới mép thì khựng lại, giữa nhịp thì lao xuống. Giữ một lá thì lá lủng lẳng và đỏ dần.
        momiji: {
            many: 0.7, size: [24, 36], tile: 44, drag: 1.6,
            tiles: () => ['hr', 'ho', 'hy'].map(color => tile(c => maple(c, color))),
            fly(p, dt) {
                const swing = Math.sin(p.age * 1.7);
                p.wx = Math.cos(p.age * 1.7) * 64;
                p.wy = (66 - 38 * swing * swing) * p.depth;
                p.turn = easeTurn(p.turn, -swing * 0.9, 3 / (1 + Math.abs(p.spin)), dt);
                p.flat = 0.86 + 0.14 * Math.cos(p.age * 2.3);
            },
            grab(p) { p.lean = Math.PI - p.turn; p.swing = 0; },
            held(p, dt) {
                // Con lắc: cuống nằm trong tay, tay kéo đi đâu thì lá văng về phía ngược lại.
                p.swing += (-60 * Math.sin(p.lean) - 2.4 * p.swing) * dt + (hand.vx - hand.was) * 0.012;
                p.lean += p.swing * dt;
                p.size = ease(p.size, 46, 8, dt);
                p.flat = ease(p.flat, 1, 8, dt);
                p.turn = Math.PI + p.lean;
                p.x = hand.x - Math.sin(p.lean) * p.size * 0.48;
                p.y = hand.y - hand.lift + Math.cos(p.lean) * p.size * 0.48;
                p.ripe = Math.min(1, (p.ripe ?? 0) + dt * 0.5);
            },
            free(p) { p.spin = 15 * (hand.vx < 0 ? -1 : 1); }
        },
        // Tuyết rơi thẳng, thật chậm. Giữ một bông thì bông tuyết nở to, giữ lâu thì tan thành giọt nước.
        hatsuyuki: {
            many: 1.6, size: [9, 23], tile: 26, drag: 3.2,
            tiles: () => [[[6, 6]], [[4.5, 4], [9, 4]], [[8, 5]]].map(twigs => tile(c => crystal(c, twigs))),
            fly(p, dt) {
                p.wx = Math.sin(p.age * 0.7) * 14;
                p.wy = p.wet ? 1100 : (18 + p.home * 1.2) * p.depth;
                p.turn += 0.3 * dt;
                p.melt = Math.max(0, (p.melt ?? 0) - dt);   // buông khi tuyết mới tan dở thì đông lại
            },
            // Nhánh nằm ngẫu nhiên nên mỗi lần giữ là một bông khác, như tuyết thật.
            grab(p) { const twigs = [[random(3, 5), random(2, 4)], [random(6, 7.5), random(3.5, 6)], [random(9, 10.5), random(1.5, 4)]].slice(Math.random() * 2); p.tile = tile(c => crystal(c, twigs), 72); },
            held(p, dt) {
                follow(p, dt);
                p.turn += 0.5 * dt;
                p.melt = Math.max(0, (hand.long - 2.4) / 1.1);
                p.size = ease(p.size, p.melt ? 26 : 70, 5, dt);
                if (p.melt > 1) { p.wet = true; letGo(); }
            },
            draw(p) {
                const melt = p.wet ? 1 : p.melt ?? 0;
                if (melt < 1) paste(p.tile, p.x, p.y, p.size, p.turn, 1, 1 - melt);
                if (melt) paste(tiles.water ??= tile(c => shape(c, 'M0 -12C5 -4 8 0 8 5A8 8 0 0 1 -8 5C-8 0 -5 -4 0 -12Z', 'hs'), 26), p.x, p.y, 22, 0, 1, melt);
            }
        },
        // Đom đóm bay la đà, mỗi con nháy một nhịp. Giữ chuột ở đâu thì cả đàn bay lại đó và nháy cùng nhau; gió mạnh thì tắt đèn chạy.
        hotaru: {
            many: 0.5, size: [20, 27], tile: 28, drag: 2.4, roams: true, lure: true,
            tiles: () => ['hy', 'glow'].map(color => tile(c => firefly(c, color))),
            fly(p, dt) {
                p.way ??= random(0, TAU);
                p.fright = Math.max(0, (p.fright ?? 0) - dt);
                if (Math.abs(p.spin) > 2) p.fright = 1.8;
                p.spin = 0;
                if (hand.down) {
                    const angle = pieces.indexOf(p) / pieces.length * TAU + time * 0.8, far = 34 + p.depth * 34;
                    const dx = hand.x + Math.cos(angle) * far - p.x, dy = hand.y - hand.lift + Math.sin(angle) * far * 0.8 - p.y;
                    p.wx = dx * 2.6; p.wy = dy * 2.6;
                    p.way = Math.atan2(dy, dx);
                } else {
                    p.way += Math.sin(p.age * 0.9) * 1.7 * dt;
                    // Gần mép màn hình thì quay vào.
                    if (p.x < 30 || p.x > width - 30 || p.y < 90 || p.y > height - 60) p.way = easeTurn(p.way, Math.atan2(height / 2 - p.y, width / 2 - p.x), 2.5, dt);
                    const speed = p.fright ? 170 : 30 * p.depth;
                    p.wx = Math.cos(p.way) * speed; p.wy = Math.sin(p.way) * speed;
                }
                p.turn = easeTurn(p.turn, p.way + TAU / 4, 5, dt);
                const pulse = Math.max(0, Math.sin(hand.down ? time * 2.2 : p.age * 1.5));
                p.glow = ease(p.glow ?? 0, p.fright ? 0 : pulse, 7, dt);
            },
            draw(p) {
                pen.setTransform(ratio, 0, 0, ratio, p.x * ratio, p.y * ratio);
                pen.fillStyle = ink('glow');
                for (const [r, share] of [[1.3, 0.55], [0.8, 1]]) { pen.globalAlpha = ink('halo') * share * p.glow * dawn; pen.beginPath(); pen.arc(0, 0, p.size * r, 0, TAU); pen.fill(); }
                paste(tiles[0], p.x, p.y, p.size, p.turn);
                paste(tiles[1], p.x, p.y, p.size, p.turn, 1, p.glow);
            }
        },
        // Bong bóng bay lên. Giữ một quả thì quả đó phồng dần rồi vỡ, bấm một cái cũng vỡ.
        shabondama: {
            many: 0.6, size: [18, 46], tile: 60, drag: 1.3, rises: true,
            tiles: () => [tile(c => {
                c.beginPath(); c.arc(0, 0, 13.6, 0, TAU); c.globalAlpha = 0.22; c.fillStyle = ink('hs'); c.fill(); c.globalAlpha = 1;
                arc(c, 13.6, 0, TAU, 'hb', 1); arc(c, 10.8, 3.4, 4.5, 'hw', 2.2); arc(c, 10.8, 0.3, 1.3, 'hp', 1.8); arc(c, 10.8, 1.5, 1.9, 'hy', 1.8);
            })],
            fly(p) {
                p.wx = Math.sin(p.age * 0.9) * 20;
                p.wy = -(58 - Math.min(p.home, 46) * 0.7) * p.depth;
                p.turn = 0;
                p.flat = 1 + Math.sin(p.age * 6) * Math.min(0.12, 0.02 + Math.hypot(p.vx, p.vy) / 4000);
            },
            held(p, dt) {
                follow(p, dt);
                p.flat = 1 + Math.sin(time * 14) * 0.03;
                p.size += 22 * dt;
                p.home = p.size;
                if (p.size > 88) { pop(p); letGo(); }
            },
            free(p) { if (hand.long < 0.2) pop(p); }
        }
    };
    function pop(p) {
        p.gone = true;
        for (let i = 0; i < 9; i++) { const angle = i / 9 * TAU, speed = random(60, 130) + p.size; drops.push({ x: p.x + Math.cos(angle) * p.size / 2, y: p.y + Math.sin(angle) * p.size / 2, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40, age: 0, size: random(2, 4) }); }
    }

    /* ───── Mảnh mới: lúc đầu rải khắp màn hình, về sau bay vào từ mép ───── */
    function born(scattered) {
        const home = random(...kind.size), size = home;
        let across = random(-1, 1);
        if (width > 1000) across = Math.sign(across) * Math.abs(across) ** 0.6;   // màn rộng thì thưa ở giữa, nơi có chữ
        return {
            home, size, depth: random(0.75, 1.25), x: (across + 1) / 2 * width,
            y: scattered ? random(0, height) : kind.rises ? height + size : -size - random(0, height * 0.15),
            vx: 0, vy: 0, wx: 0, wy: 0, turn: random(0, TAU), spin: 0, flat: 1, age: random(0, 60), tile: tiles[Math.floor(Math.random() * tiles.length)]
        };
    }
    const outside = ({ x, y, size, gone }) => gone || (!kind.roams && (x < -80 || x > width + 80 || (kind.rises ? y < -size : y > height + size)));

    /* ───── Gió: rê chuột hoặc vuốt nhanh thì tạo một cơn xoáy đi tiếp theo đà tay, cuốn các mảnh gần đó ───── */
    const WINDY = 1000, STRONG = 2800, REACH = 200;   // tay nhanh từ chừng này px mỗi giây thì có gió, nhanh hơn STRONG cũng chỉ mạnh vậy; tầm cuốn
    function blow(x, y, vx, vy) {
        const speed = Math.hypot(vx, vy), push = 0.36 * Math.min(1, STRONG / speed), newest = gusts.at(-1);
        const wind = { x, y, vx: vx * push, vy: vy * push, power: speed * push, age: 0 };
        // Một lần vuốt là một cơn gió, chỉ tính là cơn mới khi tay đã ngừng một nhịp hoặc quay đầu.
        if (newest && newest.age < 0.1 && newest.vx * vx + newest.vy * vy > 0) Object.assign(newest, wind);
        else {
            gusts.push({ ...wind, whirl: vx < 0 ? 1 : -1 });
            if (gusts.length > 5) gusts.shift();
        }
        if (wisps.length < 9 && speed > WINDY * 1.5) wisps.push({ x: x + random(-46, 46), y: y + random(-46, 46), vx: vx * push, vy: vy * push, spin: 0, age: 0, trail: [] });
    }
    function carry(p, dt) {
        for (const wind of gusts) {
            const dx = p.x - wind.x, dy = p.y - wind.y, far = Math.hypot(dx, dy) || 1;
            if (far > REACH) continue;
            const near = 1 - far / REACH, pull = Math.min(1, near * 1.6) * Math.min(1, dt * 15);
            const round = wind.power * 0.8 * Math.min(1, far / 60) * wind.whirl, inward = wind.power * 0.35 * Math.min(1, far / 80);
            p.vx += (wind.vx - dy / far * round - dx / far * inward - p.vx) * pull;
            p.vy += (wind.vy + dx / far * round - dy / far * inward - p.vy) * pull;
            p.spin = Math.max(-14, Math.min(14, p.spin + wind.whirl * near * wind.power * dt * 0.08));
        }
    }

    /* ───── Mỗi khung hình ───── */
    function step(dt) {
        time += dt;
        dawn = Math.min(1, dawn + dt * 1.6);
        const breeze = Math.sin(time * 0.23) * 16 + Math.sin(time * 0.61) * 9;
        // Cơn gió dừng lại trước, phần xoáy còn quay thêm một lúc.
        gusts = gusts.filter(wind => (wind.age += dt) < 1.6);
        for (const wind of gusts) {
            wind.x += wind.vx * dt; wind.y += wind.vy * dt;
            wind.vx = ease(wind.vx, 0, 2.4, dt); wind.vy = ease(wind.vy, 0, 2.4, dt);
            wind.power = ease(wind.power, 0, 1.3, dt);
        }
        wisps = wisps.filter(wisp => (wisp.age += dt) < 1.1);
        for (const wisp of wisps) {
            carry(wisp, dt);
            wisp.x += wisp.vx * dt; wisp.y += wisp.vy * dt;
            wisp.trail.push(wisp.x, wisp.y);
            if (wisp.trail.length > 36) wisp.trail.splice(0, 2);
        }
        hand.long += dt;
        hold.forEach((p, i) => kind.held?.(p, dt, i));
        hand.was = hand.vx;
        hand.vx = ease(hand.vx, 0, 9, dt); hand.vy = ease(hand.vy, 0, 9, dt);
        pieces.forEach((p, i) => {
            if (outside(p)) { pieces[i] = born(); return; }
            if (hold.includes(p)) return;
            p.age += dt;
            kind.fly(p, dt);
            p.vx = ease(p.vx, p.wx + breeze, kind.drag, dt);
            p.vy = ease(p.vy, p.wy, kind.drag, dt);
            carry(p, dt);
            p.x += p.vx * dt; p.y += p.vy * dt;
            p.turn += p.spin * dt;
            p.spin = ease(p.spin, 0, 1.1, dt);
            const over = hand.mouse && Math.hypot(p.x - hand.x, p.y - hand.y) < p.size / 2 + 4;   // chuột đi qua thì mảnh nhích to lên, mời giữ
            p.size = ease(p.size, over ? p.home * 1.3 : p.home, over ? 14 : 4, dt);
        });
        drops = drops.filter(drop => (drop.age += dt) < 0.45);
        for (const drop of drops) { drop.vy += 420 * dt; drop.x += drop.vx * dt; drop.y += drop.vy * dt; }
    }
    function draw() {
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.clearRect(0, 0, canvas.width, canvas.height);
        const show = p => {
            if (kind.draw) return kind.draw(p);
            paste(p.tile, p.x, p.y, p.size, p.turn, p.flat);
            if (p.ripe) paste(tiles[0], p.x, p.y, p.size, p.turn, p.flat, p.ripe);
        };
        pieces.forEach(p => { if (!hold.includes(p)) show(p); });
        hold.forEach(show);
        pen.setTransform(ratio, 0, 0, ratio, 0, 0);
        if (hold.length > 1) {   // nhụy của bông hoa vừa ghép
            pen.globalAlpha = Math.min(1, hand.long * 2);
            pen.fillStyle = ink('hy'); pen.strokeStyle = ink('hk'); pen.lineWidth = 1.4;
            pen.beginPath(); pen.arc(hand.x, hand.y - hand.lift, 4.5, 0, TAU); pen.fill(); pen.stroke();
        }
        pen.strokeStyle = ink('hb');
        pen.lineCap = 'round';
        pen.lineWidth = 1.6;
        for (const { age, trail } of wisps) {
            pen.globalAlpha = 0.7 * (1 - age / 1.1);
            pen.beginPath();
            for (let i = 0; i < trail.length; i += 2) pen.lineTo(trail[i], trail[i + 1]);
            pen.stroke();
        }
        for (const { x, y, age, size } of drops) { pen.globalAlpha = 1 - age / 0.45; pen.lineWidth = 1.4; pen.beginPath(); pen.arc(x, y, size, 0, TAU); pen.stroke(); }
        // Trình phát YouTube: không được vẽ gì lên trên.
        pen.setTransform(ratio, 0, 0, ratio, 0, 0);
        for (const player of document.getElementsByTagName('iframe')) { const box = player.getBoundingClientRect(); pen.clearRect(box.left, box.top, box.width, box.height); }
    }

    /* ───── Máy chạy không kịp thì vẽ ít mảnh hơn, cuối cùng còn 30 hình mỗi giây; mức đã giảm giữ tới khi đóng tab ───── */
    const LEVEL_KEY = 'hanano.air.level', LEVELS = [{ share: 1, sharp: 2 }, { share: 0.6, sharp: 1.5 }, { share: 0.35, sharp: 1 }];   // sharp: nhiều nhất mấy điểm ảnh trên một px
    let level = 0, seen = 0, slow = 0;
    try { level = Number(sessionStorage.getItem(LEVEL_KEY) ?? (navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4 ? 1 : 0)); } catch { /* bộ nhớ bị chặn: mỗi trang đo lại */ }
    function judge(gap) {
        if (level > 1 || dawn < 1) return;
        slow += gap > 27;
        if (++seen < 120) return;
        if (slow > 24) {   // cứ năm khung hình thì hơn một khung bị trễ
            level++;
            try { sessionStorage.setItem(LEVEL_KEY, level); } catch { /* như trên */ }
            fit();
        }
        seen = slow = 0;
    }
    function frame(now) {
        frameId = requestAnimationFrame(frame);
        const gap = now - last;
        if (gap < (level > 1 ? 30 : 10)) return;   // màn 120 hình mỗi giây cũng chỉ vẽ 60
        last = now;
        judge(gap);
        step(Math.min(gap, 50) / 1000);
        draw();
    }
    function fit() {
        width = canvas.clientWidth; height = canvas.clientHeight;
        const { share, sharp } = LEVELS[level];
        ratio = Math.min(devicePixelRatio, sharp);
        canvas.width = width * ratio; canvas.height = height * ratio;
        paint();
        const count = Math.max(6, Math.round(Math.max(12, Math.min(34, width * height / 26000)) * kind.many * share));
        while (pieces.length < count) pieces.push(born(true));
        pieces.length = count;
        hold = hold.filter(p => pieces.includes(p));
    }
    function paint() {
        colors = {};
        const before = tiles;
        tiles = kind.tiles();
        pieces.forEach(p => { p.tile = tiles[Math.max(0, before.indexOf(p.tile))]; });
    }

    /* ───── Chuột và ngón tay ───── */
    function feel(x, y, at) {
        const gap = at - hand.at, dx = x - hand.x, dy = y - hand.y;
        if (gap < 4) return;   // pointermove và touchmove cùng báo một cử động
        Object.assign(hand, { x, y, at });
        if (gap > 250) return;
        const vx = dx / gap * 1000, vy = dy / gap * 1000;
        hand.vx = (hand.vx + vx) / 2; hand.vy = (hand.vy + vy) / 2;
        if (Math.hypot(vx, vy) > WINDY) blow(x, y, vx, vy);
    }
    const TAKEN = 'a, button, input, select, textarea, label, summary, dialog, canvas, video, audio, [contenteditable="true"], [draggable="true"]';
    // Chỉ bắt khi bấm đúng vào một mảnh ở chỗ trống hoặc trên chữ thường: thứ bấm, kéo được của trang luôn nhận cú bấm trước.
    function grab(event) {
        const { target, clientX: x, clientY: y } = event;
        Object.assign(hand, { x, y, at: event.timeStamp, vx: 0, vy: 0, was: 0, long: 0 });
        if (event.button || !event.isPrimary || event.defaultPrevented || !target.closest?.('.main-content') || target.closest(TAKEN) || /(pointer|grab|grabbing|move|resize|crosshair)$/.test(getComputedStyle(target).cursor)) return;
        const finger = event.pointerType === 'touch';
        hand.lift = finger ? 46 : 0;
        if (kind.lure) {
            const text = document.createRange();
            text.selectNodeContents(target);
            // Bấm trên chữ là để bôi đen. Đoạn chữ ngắn vẫn là khối rộng hết hàng, nên hỏi từng dòng chữ nằm ở đâu.
            hand.down = ![...text.getClientRects()].some(line => x > line.left - 12 && x < line.right + 12 && y > line.top - 6 && y < line.bottom + 6);
            return;
        }
        let near = null, best = finger ? 24 : 5;
        for (const p of pieces) { const far = Math.hypot(p.x - x, p.y - y) - p.size / 2; if (far < best) { near = p; best = far; } }
        if (near) hold = [near, ...kind.grab?.(near) ?? []];
    }
    function letGo() {
        hand.down = false;
        const released = hold;
        hold = [];
        released.forEach((p, i) => {
            p.vx = hand.vx * 0.7; p.vy = hand.vy * 0.7;
            if (hand.long < 0.2) p.vy -= 190;   // chạm nhẹ thì nảy lên
            kind.free?.(p, i);
        });
    }
    function listen() {
        ears = new AbortController();
        const on = (type, run, options) => window.addEventListener(type, run, { passive: true, signal: ears.signal, ...options });
        on('pointermove', event => { hand.mouse = event.pointerType === 'mouse'; feel(event.clientX, event.clientY, event.timeStamp); });
        // Vuốt để cuộn trang thì trình duyệt ngừng gửi pointermove, touchmove vẫn tới.
        const touch = event => feel(event.changedTouches[0].clientX, event.changedTouches[0].clientY, event.timeStamp);
        on('touchend', touch);
        // Ngón tay đã giữ yên một mảnh rồi mới kéo thì mảnh đi theo, trang đứng lại; vuốt ngay thì trang vẫn cuộn.
        on('touchmove', event => { touch(event); if (hold.length && hand.long > 0.2 && event.cancelable) event.preventDefault(); }, { passive: false });
        on('pointerdown', grab);
        for (const type of ['pointerup', 'pointercancel', 'blur']) on(type, letGo);
        // Đang giữ một mảnh hay đang gọi đom đóm thì không bôi đen chữ, không kéo ảnh, không mở menu.
        for (const type of ['selectstart', 'dragstart', 'contextmenu']) on(type, event => { if (hold.length || hand.down) event.preventDefault(); }, { passive: false });
        on('nihongo-theme', paint);
        // Cửa hàng thổi một cơn ngang màn hình để khoe món đang xem.
        on('hanano-gust', () => { for (const y of [0.3, 0.55, 0.8]) blow(-40, height * y, 2600, -300); });
    }

    /* ───── Bật, đổi, tắt theo món đang dùng và công tắc ở Cài đặt ───── */
    const watch = new ResizeObserver(fit);
    function run() {
        const next = !calm.matches && window.hananoAir.on() && KINDS[window.hananoDecor.get().air] || null;
        if (next === kind) return;
        cancelAnimationFrame(frameId);
        watch.disconnect();
        ears?.abort();
        kind = next;
        pieces = []; hold = []; gusts = []; wisps = []; drops = [];
        hand.down = false;
        if (!kind) return canvas.remove();
        document.body.append(canvas);
        dawn = 0; tiles = [];
        listen();
        watch.observe(canvas);   // gọi fit ngay lần đầu, rồi mỗi khi màn hình đổi cỡ
        fit();
        frameId = requestAnimationFrame(frame);
    }
    window.addEventListener('hanano-decor', run);
    calm.addEventListener('change', run);
    run();
})();
