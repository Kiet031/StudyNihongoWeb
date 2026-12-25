// Vẽ các cảnh phố Nhật đầu trang thành tệp SVG tĩnh trong public/Global/cities/ (Global/flowers.css dùng).
// Mỗi cảnh có bản ngày cho giao diện sáng và bản lên đèn cho giao diện tối. Sửa cảnh trong scripts/city-art/ rồi chạy lại: node scripts/build-city-art.mjs
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { paint, setNight } from './city-art/kit.mjs';
import { SCENES } from './city-art/scenes.mjs';

const folder = new URL('../public/Global/cities/', import.meta.url);
// Tranh tự biết dải rộng, cao bao nhiêu: lớp f<px> hiện từ độ rộng đó, lớp u<px> ẩn từ độ rộng đó, lớp s<cao>-<px> lặn xuống khi dải thấp hơn <cao>.
const rule = name => { const [size, drop] = name.slice(1).split('-');
    return name[0] === 's' ? `@media(max-height:${size - 1}px){.${name}{transform:translateY(${drop}px)}}` : `@media(${name[0] === 'f' ? `max-width:${size - 1}px` : `min-width:${size}px`}){.${name}{display:none}}`; };
const style = body => [...new Set(body.match(/(?<=class=")([fu]\d+|s\d+-\d+)/g))].map(rule).join('');

await mkdir(folder, { recursive: true });
for (const old of await readdir(folder)) if (old.endsWith('.svg')) await rm(new URL(old, folder));
for (const [name, { sky, own, ...sizes }] of Object.entries(SCENES)) for (const [size, draw] of Object.entries(sizes)) for (const dark of [false, true]) {
    setNight(dark);
    const body = draw();
    const svg = paint(`<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="var(--k)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><style>${style(body)}</style>${body}</svg>\n`, { ...own, sky });
    await writeFile(new URL(`${name}-${size}-${dark ? 'night' : 'day'}.svg`, folder), svg);
}
