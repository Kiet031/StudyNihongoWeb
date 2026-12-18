const { execFile } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createReadStream, promises: fs } = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const sharp = require('sharp');

const run = promisify(execFile);
const pdfWorker = path.join(__dirname, '../scripts/jlpt/storage_pdf.py');
const imageTypes = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const sourceTypes = new Set(['application/pdf', ...Object.values(imageTypes)]);

// Upload ceilings from .env. Stored size does not follow them: audio is re-encoded (about 12 MB per hour) and PDF
// images are downsampled. stagingMegabytes caps the sources kept between scans (services/jlptUploads).
function uploadLimits(env = process.env) {
    const read = (value, fallback, max) => {
        const number = Number(value);
        return value && Number.isSafeInteger(number) && number >= 1 && number <= max ? number : fallback;
    };
    return { sourceMegabytes: read(env.JLPT_MAX_SOURCE_MB, 50, 1024), audioMegabytes: read(env.JLPT_MAX_AUDIO_MB, 300, 2048),
        audioMinutes: read(env.JLPT_MAX_AUDIO_MINUTES, 180, 600), stagingMegabytes: read(env.JLPT_UPLOAD_STAGING_MB, 2048, 65536) };
}

class ExamError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function mediaTools({ python, pythonPath, ffmpeg = 'ffmpeg', audioMinutes = uploadLimits().audioMinutes } = {}) {
    function requirePdf() {
        if (!python) throw new ExamError(503, 'Máy chủ chưa cấu hình bộ xử lý PDF.');
    }

    async function pdf(args, maxBuffer = 512 * 1024) {
        requirePdf();
        return run(python, ['-X', 'utf8', pdfWorker, ...args], {
            env: { ...process.env, PYTHONPATH: pythonPath || '', PYTHONUTF8: '1' },
            encoding: 'buffer', windowsHide: true, maxBuffer, timeout: 120000
        });
    }

    async function choose(input, output, mimeType, outputType) {
        const [original, compressed] = await Promise.all([fs.stat(input), fs.stat(output)]);
        return compressed.size > 0 && compressed.size < original.size
            ? { path: output, mimeType: outputType, bytes: compressed.size, originalBytes: original.size }
            : { path: input, mimeType, bytes: original.size, originalBytes: original.size };
    }

    async function image(input, output, mimeType, original) {
        try {
            const encoder = sharp(await fs.readFile(input), { limitInputPixels: 24_000_000, failOn: 'warning' });
            const metadata = await encoder.metadata();
            if (imageTypes[metadata.format] !== mimeType || (metadata.pages ?? 1) !== 1) throw new Error();
            await encoder.rotate().resize({
                width: original ? 2700 : 1400, height: original ? 2700 : 1600,
                fit: 'inside', withoutEnlargement: true
            }).webp({ quality: original ? 87 : 89, smartSubsample: true }).toFile(output);
            return await choose(input, output, mimeType, 'image/webp');
        } catch {
            throw new ExamError(422, 'Có ảnh JPG, PNG hoặc WebP không đọc được trong đề.');
        }
    }

    async function source(file, output, pages) {
        if (file.mimeType !== 'application/pdf') {
            if (pages !== 1) throw new ExamError(422, 'Số trang của ảnh nguồn không khớp kết quả quét.');
            return image(file.path, output, file.mimeType, true);
        }
        try {
            await pdf(['compress', file.path, output, String(pages)]);
            return await choose(file.path, output, file.mimeType, file.mimeType);
        } catch (error) {
            if (error instanceof ExamError) throw error;
            throw new ExamError(422, 'Không xử lý được PDF nguồn. Kiểm tra tệp và số trang của lượt quét.');
        }
    }

    // The length FFmpeg reads from the MP3 header (estimated from the bitrate when the file has none), in seconds.
    async function duration(file) {
        try {
            await run(ffmpeg, ['-nostdin', '-hide_banner', '-f', 'mp3', '-i', file],
                { windowsHide: true, timeout: 30000, maxBuffer: 256 * 1024 });
        } catch (error) {
            if (error.code === 'ENOENT') throw error;
            const time = /Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(String(error.stderr));
            if (time) return Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]);
        }
        return null;   // FFmpeg without an output always exits with an error; no duration means the conversion decides
    }

    async function audio(file, output) {
        try {
            const seconds = await duration(file.path);
            if (seconds > audioMinutes * 60) {
                throw new ExamError(413, `Bản nghe dài ${Math.ceil(seconds / 60)} phút, vượt giới hạn ${audioMinutes} phút.`);
            }
            // One thread keeps the site responsive; converting takes well under a second per minute of audio.
            await run(ffmpeg, [
                '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-threads', '1', '-f', 'mp3', '-i', file.path,
                '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-c:a', 'aac', '-ac', '1',
                '-b:a', '40k', '-movflags', '+faststart', output
            ], { windowsHide: true, timeout: 120000 + Math.ceil(seconds ?? 300) * 200, maxBuffer: 256 * 1024 });
            const media = await choose(file.path, output, 'audio/mpeg', 'audio/mp4');
            if (!(await fs.stat(output)).size) throw new Error('Empty audio stream');
            return media;
        } catch (error) {
            if (error instanceof ExamError) throw error;
            if (error.code === 'ENOENT') throw new ExamError(503, 'Máy chủ chưa cấu hình FFmpeg để nén âm thanh.');
            throw new ExamError(422, 'Không đọc hoặc nén được bản nghe MP3.');
        }
    }

    return {
        image, source, audio, requirePdf,
        async render(file, page) {
            return (await pdf(['render', file, String(page)], 8 * 1024 * 1024)).stdout;
        }
    };
}

async function hashFile(file) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

module.exports = { ExamError, sourceTypes, mediaTools, hashFile, uploadLimits };
