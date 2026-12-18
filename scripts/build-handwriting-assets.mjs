import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) throw new Error('Usage: node scripts/build-handwriting-assets.mjs <extracted KanjiCanvas source>');
const output = fileURLToPath(new URL('../public/handwriting/', import.meta.url));
const upstream = join(source, 'docs', 'resources', 'javascript');
const license = await readFile(join(source, 'LICENSE.TXT'), 'utf8');
const notice = 'Kanji Canvas © 2019–2024 Dominik Klein and © 2020 Seth Clydesdale, MIT.\nhttps://github.com/asdfjkl/kanjicanvas';
const matcher = await readFile(join(upstream, 'kanji-canvas.js'), 'utf8');
const functions = ['euclid', 'extractFeatures', 'endPointDistance', 'initialDistance', 'getLargerAndSize',
    'wholeWholeDistance', 'initStrokeMap', 'getMap', 'completeMap', 'computeDistance', 'computeWholeDistanceWeighted'];
const core = functions.map(name => {
    const range = new RegExp('KanjiCanvas\\.' + name + ' = function[\\s\\S]+?^\\s*};', 'm');
    const found = matcher.match(range);
    if (!found) throw new Error('Missing upstream function ' + name);
    return found[0].replace(/\t/g, '    ').replace(/ *$/gm, '');
});
await writeFile(join(output, 'kanjicanvas-core.mjs'), '// ' + notice.replace('\n', '\n// ') +
    '\n// Matching functions extracted from upstream. See LICENSE-kanjicanvas.txt.\nexport const KanjiCanvas = {};\n\n' +
    core.join('\n\n') + '\n');
await writeFile(join(output, 'LICENSE-kanjicanvas.txt'), notice + '\n\n' + license);

const { strokeFeatures } = await import('../public/handwriting/recognizer.mjs');
const references = await readFile(join(upstream, 'ref-patterns.js'), 'utf8');
const rows = references.slice(references.indexOf('KanjiCanvas.refPatterns = [')).split('\n')
    .map(line => line.trim()).filter(line => line.startsWith('["'))
    .map(line => JSON.parse(line.replace(/,$/, '')));
const patterns = rows.map(([char, count, strokes]) => {
    if (count !== strokes.length) throw new Error('Unexpected stroke count for ' + char);
    return { char, strokes };
});
for (const script of ['hiragana', 'katakana']) {
    const files = (await readdir(join(source, script))).filter(file => /^[\da-f]+\.xml$/i.test(file)).sort();
    for (const file of files) {
        const xml = await readFile(join(source, script, file), 'utf8');
        const char = String.fromCharCode(Number.parseInt(xml.match(/<unicode>([\da-f]+)<\/unicode>/i)[1], 16));
        const strokes = Array.from(xml.matchAll(/<stroke>([\s\S]*?)<\/stroke>/g), match =>
            Array.from(match[1].matchAll(/<point x="(\d+)" y="(\d+)"\s*\/>/g), ([, x, y]) => [Number(x) / 255, Number(y) / 255]));
        const features = strokeFeatures(strokes);
        if (!features.length) throw new Error('Invalid kana pattern for ' + char);
        patterns.push({ char, strokes: features });
    }
}
patterns.push({ char: 'ー', strokes: strokeFeatures([[[0.2, 0.5], [0.8, 0.5]]]) });
if (patterns.length < 2300) throw new Error('Incomplete handwriting reference set');
const count = Buffer.alloc(2);
count.writeUInt16LE(patterns.length);
const chunks = [Buffer.from('NHR1'), count];
for (const { char, strokes } of patterns) {
    const header = Buffer.alloc(3);
    header.writeUInt16LE(char.charCodeAt(0));
    header[2] = strokes.length;
    chunks.push(header);
    for (const points of strokes) {
        const coordinates = points.flatMap(point => point.map(value => Math.round((value + 96) / 2.125)));
        if (points.length < 1 || points.length > 255 || coordinates.some(value => !Number.isInteger(value) || value < 0 || value > 255)) {
            throw new Error('Unsupported stroke data for ' + char);
        }
        chunks.push(Buffer.from([points.length, ...coordinates]));
    }
}
const binary = Buffer.concat(chunks);
await writeFile(join(output, 'patterns-a9214105.bin'), binary);
console.log(JSON.stringify({ patterns: patterns.length, bytes: binary.length }));
