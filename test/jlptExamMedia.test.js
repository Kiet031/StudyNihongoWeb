const assert = require('node:assert/strict');
const { promises: fs } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const sharp = require('sharp');
const { mediaTools, hashFile } = require('../services/jlptExamMedia');

async function withMedia(callback) {
    const root = path.resolve(os.tmpdir());
    const folder = await fs.mkdtemp(path.join(root, 'jlpt-media-test-'));
    try {
        await callback(folder);
    } finally {
        if (path.dirname(folder) === root && path.basename(folder).startsWith('jlpt-media-test-')) {
            await fs.rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        }
    }
}

test('exam storage compresses images and preserves their proportions and original bytes', () => withMedia(async folder => {
    const input = path.join(folder, 'source.png');
    const output = path.join(folder, 'stored.webp');
    await sharp({ create: { width: 1800, height: 900, channels: 3, background: 'white' } })
        .png({ compressionLevel: 0 }).toFile(input);
    const original = await hashFile(input);
    const result = await mediaTools().image(input, output, 'image/png', false);
    const info = await sharp(await fs.readFile(result.path)).metadata();
    assert.equal(result.mimeType, 'image/webp');
    assert.equal(info.width, 1400);
    assert.equal(info.height, 700);
    assert.ok(result.bytes < result.originalBytes);
    assert.equal(await hashFile(input), original);
}));

test('an image with a mismatched declared format is rejected before storage', () => withMedia(async folder => {
    const input = path.join(folder, 'source.png');
    await sharp({ create: { width: 32, height: 16, channels: 3, background: 'white' } }).png().toFile(input);
    await assert.rejects(mediaTools().image(input, path.join(folder, 'stored.webp'), 'image/jpeg', false), { status: 422 });
}));

// Needs FFmpeg (JLPT_FFMPEG or `ffmpeg` on PATH); skipped without it.
test('a listening file longer than the configured minutes is refused before converting', async t => {
    const ffmpeg = process.env.JLPT_FFMPEG || 'ffmpeg';
    await withMedia(async folder => {
        const make = async (seconds, name) => {
            const file = path.join(folder, name);
            await require('node:util').promisify(require('node:child_process').execFile)(ffmpeg, ['-nostdin', '-loglevel', 'error',
                '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-c:a', 'libmp3lame', '-b:a', '32k', file]);
            return { path: file, mimeType: 'audio/mpeg' };
        };
        let short;
        try {
            short = await make(20, 'short.mp3');
        } catch {
            return t.skip('FFmpeg is not available');
        }
        const tools = mediaTools({ ffmpeg, audioMinutes: 1 });
        await assert.rejects(tools.audio(await make(75, 'long.mp3'), path.join(folder, 'long.m4a')),
            { status: 413, message: /2 phút, vượt giới hạn 1 phút/ });
        const stored = await tools.audio(short, path.join(folder, 'short.m4a'));
        assert.ok(stored.bytes > 0, 'a file within the limit is converted (or kept when that is smaller)');
    });
});
