const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { test } = require('node:test');
const { join } = require('node:path');

const samples = {
    日: [[[0.25, 0.2], [0.25, 0.81]], [[0.25, 0.2], [0.77, 0.2], [0.76, 0.8]],
        [[0.25, 0.49], [0.75, 0.5]], [[0.25, 0.8], [0.76, 0.79]]],
    本: [[[0.19, 0.35], [0.82, 0.34]], [[0.51, 0.13], [0.51, 0.89]],
        [[0.5, 0.37], [0.36, 0.59], [0.18, 0.73]], [[0.52, 0.37], [0.68, 0.57], [0.85, 0.71]],
        [[0.33, 0.68], [0.68, 0.68]]],
    木: [[[0.18, 0.34], [0.8, 0.33]], [[0.5, 0.12], [0.49, 0.9]],
        [[0.49, 0.35], [0.39, 0.55], [0.16, 0.75]], [[0.5, 0.36], [0.66, 0.58], [0.86, 0.73]]],
    山: [[[0.5, 0.13], [0.49, 0.77]], [[0.21, 0.37], [0.21, 0.79], [0.78, 0.78]],
        [[0.79, 0.35], [0.78, 0.83]]],
    人: [[[0.56, 0.12], [0.49, 0.46], [0.38, 0.65], [0.2, 0.83]],
        [[0.51, 0.35], [0.65, 0.62], [0.86, 0.82]]],
    し: [[[0.38, 0.13], [0.34, 0.47], [0.36, 0.73], [0.44, 0.83], [0.56, 0.84], [0.69, 0.78], [0.79, 0.67]]],
    く: [[[0.68, 0.16], [0.51, 0.33], [0.36, 0.47], [0.37, 0.51], [0.54, 0.65], [0.72, 0.85]]],
    つ: [[[0.14, 0.45], [0.4, 0.35], [0.63, 0.33], [0.77, 0.39], [0.8, 0.49], [0.74, 0.61], [0.59, 0.71]]],
    カ: [[[0.19, 0.37], [0.76, 0.34], [0.73, 0.65], [0.65, 0.82], [0.58, 0.75]],
        [[0.48, 0.14], [0.43, 0.47], [0.33, 0.66], [0.19, 0.79]]],
    シ: [[[0.22, 0.23], [0.39, 0.31]], [[0.17, 0.44], [0.35, 0.5]],
        [[0.24, 0.79], [0.46, 0.71], [0.68, 0.56], [0.83, 0.35]]],
    ー: [[[0.18, 0.5], [0.84, 0.5]]]
};

const model = (async () => {
    const { createRecognizer, readPatterns, scriptOf } = await import('../public/handwriting/recognizer.mjs');
    const bytes = await readFile(join(__dirname, '../public/handwriting/patterns-a9214105.bin'));
    const patterns = readPatterns(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    return { recognize: createRecognizer(patterns), patterns, scriptOf };
})();

test('handwriting data covers kanji and both kana syllabaries', async () => {
    const { patterns } = await model;
    const characters = new Set(patterns.map(pattern => pattern.char));
    assert.ok(patterns.filter(pattern => pattern.script === 'kanji').length >= 2100);
    for (const char of 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン') {
        assert.ok(characters.has(char), char);
    }
});

test('freehand geometry yields candidates across all three scripts', async () => {
    const { recognize, scriptOf } = await model;
    for (const [char, strokes] of Object.entries(samples)) {
        const candidates = recognize(strokes);
        assert.ok(candidates.includes(char), `${char}: ${candidates.join(' ')}`);
        const filtered = recognize(strokes, scriptOf(char));
        assert.ok(filtered.includes(char), `${char}: ${filtered.join(' ')}`);
        assert.ok(filtered.every(value => scriptOf(value) === scriptOf(char)));
    }
});

test('ranking tolerates order changes and a joined stroke, and ignores a solitary tap', async () => {
    const { recognize } = await model;
    assert.ok(recognize([samples.木[1], samples.木[0], samples.木[3], samples.木[2]]).includes('木'));
    const joinedDay = [samples.日[0], samples.日[1], [...samples.日[2], ...samples.日[3]]];
    assert.ok(recognize(joinedDay).includes('日'));
    assert.deepEqual(recognize([]), []);
    assert.deepEqual(recognize([[[0.5, 0.5]]]), []);
    assert.deepEqual(recognize([[[Infinity, 0.5], [0.5, 0.5]]]), []);
});
