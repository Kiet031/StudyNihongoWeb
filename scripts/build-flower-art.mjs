// Vẽ các lá bài hoa của trang chủ (index.html) thành tệp SVG tĩnh trong public/Global/flowers/. Tranh đầu trang do scripts/build-city-art.mjs vẽ.
// Hoa lấy từ bộ nét của trang Bài tập mỗi ngày (Global/ornaments.js, DailyUI/daily-art.js), màu lấy từ --h* trong CSS.
// Sửa hoa rồi chạy lại: node scripts/build-flower-art.mjs
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const web = new URL('../public/', import.meta.url);
const read = file => readFile(new URL(file, web), 'utf8');
const window = {};
for (const file of ['Global/ornaments.js', 'DailyUI/daily-art.js']) runInNewContext(await read(file), { window });
const { face } = window.DailyArt;

// Khối màu sáng đứng trước khối màu tối trong cả hai tệp CSS, nên giữ giá trị gặp đầu tiên.
const colors = {};
for (const css of [await read('Global/nihongo.css'), await read('DailyUI/daily.css')]) {
    for (const [, name, value] of css.matchAll(/--([a-z]+\d?): (#[\da-f]{6})\b/g)) colors[name] ??= value;
}
const paint = svg => svg.replace(/var\(--([a-z]+\d?)\)/g, (whole, name) => colors[name] ?? whole);

/* ───── Ghi tệp ───── */
const FLOWERS = ['matsu', 'ume', 'sakura', 'fuji', 'ayame', 'botan', 'hagi', 'susuki', 'kiku', 'momiji'];   // đúng thứ tự CARDS trong daily-art.js
const card = i => paint(face(i).replace(/^<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 96"><clipPath id="c"><rect width="60" height="96" rx="4.6"/></clipPath><g clip-path="url(#c)">').replace(/<\/svg>$/, '</g></svg>\n'));

const folder = new URL('Global/flowers/', web);
await mkdir(folder, { recursive: true });
for (const old of await readdir(folder)) if (old.endsWith('.svg')) await rm(new URL(old, folder));
for (const [i, name] of FLOWERS.entries()) if (name !== 'botan') await writeFile(new URL(`card-${name}.svg`, folder), card(i));   // mẫu đơn là của Cửa hàng GEM, trang chủ không dùng
