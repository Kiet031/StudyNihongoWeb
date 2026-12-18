const express = require('express');
const { execFile } = require('node:child_process');
const { createReadStream, createWriteStream, existsSync, promises: fs } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createInterface } = require('node:readline');
const { pipeline } = require('node:stream/promises');
const { createHash } = require('node:crypto');
const sharp = require('sharp');
const { createRegionAiReader } = require('../services/jlptRegionAi');
const { uploadLimits } = require('../services/jlptExamMedia');
const { createUploadPool } = require('../services/jlptUploads');

const scanner = path.join(__dirname, '..', 'scripts', 'jlpt', 'scan.py');
const wordReader = path.join(__dirname, '..', 'scripts', 'jlpt', 'read-word.js');
const MAX_PAGES = 12;
const FORMATS = new Map([
    ['application/pdf', 'pdf'], ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']
]);
const PROFILES = new Set(['auto', '2020', '2021', 'workbook']);
const ANSWER_FORMATS = new Map([...FORMATS, ['application/msword', 'doc'],
    ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx']]);

const SECTIONS = new Set(['vocabulary', 'grammar', 'reading', 'listening']);
const REGION_CALLS = 10;
const REGION_WINDOW = 60 * 1000;
const REGION_TIMEOUT = 90 * 1000;
const CAREFUL_TIMEOUT = 240 * 1000;   // a careful rescan reads the region four times
const CHOICE_LAYOUTS = new Set(['row4', 'grid-rows', 'grid-cols', 'col4']);
const AI_IMAGE_TYPES = new Map([['image/png', 'png'], ['image/jpeg', 'jpeg'], ['image/webp', 'webp']]);
const AI_CALLS = 6;   // per admin and minute: each call is a paid request to the model

// page=N&box=left,top,right,bottom[&section=&group=&profile=&layout=&thorough=1] → the region, or null. scan.py checks the box against the
// rendered page size; here it only has to be a sane rectangle.
function parseRegion(query) {
    const page = Number(query.page);
    const box = typeof query.box === 'string' && /^\d{1,5}(?:,\d{1,5}){3}$/.test(query.box) ? query.box.split(',').map(Number) : null;
    const section = query.section || null;
    const group = query.group ? Number(query.group) : null;
    const profile = query.profile || 'auto';
    const layout = query.layout || null;
    const thorough = query.thorough === '1';
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || !box) return null;
    const [left, top, right, bottom] = box;
    if (right > 10000 || bottom > 10000 || right - left < 24 || bottom - top < 24) return null;
    if ((section !== null && (typeof section !== 'string' || !SECTIONS.has(section))) ||
        (group !== null && (!Number.isSafeInteger(group) || group < 1 || group > 100)) ||
        typeof profile !== 'string' || !PROFILES.has(profile) ||
        (layout !== null && (typeof layout !== 'string' || !CHOICE_LAYOUTS.has(layout))) ||
        (query.thorough !== undefined && !['0', '1'].includes(query.thorough))) return null;
    return { page, box, section, group, profile, layout, thorough };
}

const caller = req => String(req.user?.id ?? req.ip);

// The file a scan reads, as req.upload = { path, format, mimeType, bytes, sha256 }: an earlier upload named by ?upload=
// (410 once the pool no longer has it), a saved exam's stored source named by ?exam=, or the request body streamed to
// disk. With `keep` the body goes into its own folder under the pool for the route to add; otherwise into a temporary
// folder removed when the response closes. A missing or unknown file leaves req.upload unset for the route to reject.
function receiveSource(maxMegabytes, { pool, examSource, keep = false }) {
    const maxBytes = maxMegabytes * 1024 * 1024;
    const tooLarge = `Tệp vượt quá giới hạn ${maxMegabytes} MB.`;
    // A folder of this request's own under `parent`, removed when the response closes unless its upload joined the pool.
    async function folderFor(req, res, parent) {
        const folder = await fs.mkdtemp(path.join(parent, 'nihongo-jlpt-upload-'));
        res.once('close', () => {
            if (req.upload?.id) return;
            fs.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
                .catch(error => console.error('Unable to clean up JLPT upload:', error.code));
        });
        return folder;
    }
    return async (req, res, next) => {
        if (req.query.upload !== undefined && !keep) {
            req.upload = pool.use(req.query.upload, caller(req));
            return req.upload ? next() : res.status(410).json({ message: 'Tệp đã tải lên không còn trên máy chủ. Hãy tải lại tệp.' });
        }
        if (req.query.exam !== undefined && !keep) {
            try {
                const stored = examSource && typeof req.query.exam === 'string' ? await examSource(req.query.exam) : null;
                const format = FORMATS.get(stored?.mimeType);
                if (format) {
                    // scan.py reads the format from the extension, and the store names files by digest: a hard link
                    // (the pool sits beside the store) gives it one without copying.
                    await pool.prepare();
                    const file = path.join(await folderFor(req, res, pool.root), `source.${format}`);
                    await fs.link(stored.path, file).catch(() => fs.copyFile(stored.path, file));
                    req.upload = { ...stored, path: file, format };
                }
            } catch (error) {
                if (error.status !== 404) {
                    console.error('Unable to open JLPT exam source:', error.code || error.message);
                    return res.status(500).json({ message: 'Không mở được tài liệu nguồn của đề đã lưu.' });
                }
            }
            return req.upload?.format ? next() : res.status(404).json({ message: 'Không tìm thấy tài liệu nguồn của đề đã lưu.' });
        }
        const mimeType = req.get('Content-Type')?.split(';')[0];
        const format = FORMATS.get(mimeType);
        if (!format || req.query.sample === '1') return next();
        if (Number(req.get('Content-Length')) > maxBytes) return res.status(413).json({ message: tooLarge });
        try {
            if (keep) await pool.prepare();
            const file = path.join(await folderFor(req, res, keep ? pool.root : os.tmpdir()), `source.${format}`);
            const hash = createHash('sha256');
            let bytes = 0;
            await pipeline(req, async function* count(chunks) {
                for await (const chunk of chunks) {
                    bytes += chunk.length;
                    if (bytes > maxBytes) throw Object.assign(new Error('Upload too large'), { status: 413 });
                    hash.update(chunk);
                    yield chunk;
                }
            }, createWriteStream(file));
            req.upload = { path: file, format, mimeType, bytes, sha256: hash.digest('hex') };
            next();
        } catch (error) {
            if (res.headersSent || res.destroyed) return;
            if (error.status === 413) return res.status(413).set('Connection', 'close').json({ message: tooLarge });
            res.status(400).json({ message: 'Tệp tải lên bị gián đoạn. Hãy thử lại.' });
        }
    };
}

function createJlptImportRouter({ python, ocrHome, pythonPath, samplePath, listeningAudioPath, listeningPdfSha256,
    aiReader = createRegionAiReader(), sourceMegabytes = uploadLimits().sourceMegabytes,
    uploadPool = createUploadPool(path.join(os.tmpdir(), `nihongo-jlpt-uploads-${process.pid}`)), examSource } = {}) {
    const router = express.Router();
    const source = receiveSource(sourceMegabytes, { pool: uploadPool, examSource });
    // A bare command name (e.g. 'python') is resolved from PATH, so only check absolute paths.
    const ready = Boolean(python && (!path.isAbsolute(python) || existsSync(python)) &&
        ocrHome && existsSync(path.join(ocrHome, 'src', 'ocr.py')));
    const hasSample = Boolean(ready && samplePath && existsSync(samplePath));
    const hasListeningAudio = Boolean(path.isAbsolute(listeningAudioPath || '') &&
        /\.mp3$/i.test(listeningAudioPath) && /^[a-f0-9]{64}$/i.test(listeningPdfSha256 || '') && existsSync(listeningAudioPath));
    let scanning = false;

    router.get('/status', (_req, res) => {
        res.set('Cache-Control', 'no-store').json({ ready, hasSample, maxPages: MAX_PAGES, maxMegabytes: sourceMegabytes,
            maxAudioMegabytes: uploadLimits().audioMegabytes, ai: Boolean(aiReader) });
    });

    // A second opinion on one question: the cropped region image read by the vision model (see services/jlptRegionAi).
    const aiCalls = new Map();
    router.post('/read-region-ai', express.raw({ type: [...AI_IMAGE_TYPES.keys()], limit: '4mb' }), async (req, res) => {
        if (!aiReader) return res.status(503).json({ message: 'Máy chủ chưa cấu hình khóa AI cho việc đọc đề.' });
        const caller = String(req.user?.id ?? req.ip);
        const now = Date.now();
        const recent = (aiCalls.get(caller) || []).filter(time => now - time < REGION_WINDOW);
        if (recent.length >= AI_CALLS) {
            return res.status(429).json({ message: `Tối đa ${AI_CALLS} lượt đọc bằng AI mỗi phút. Hãy thử lại sau ít giây.` });
        }
        const mimeType = req.get('Content-Type')?.split(';')[0];
        const section = req.query.section || null;
        if (!AI_IMAGE_TYPES.has(mimeType) || !Buffer.isBuffer(req.body) || !req.body.length ||
            (section !== null && (typeof section !== 'string' || !SECTIONS.has(section)))) {
            return res.status(400).json({ message: 'Gửi ảnh PNG, JPG hoặc WebP của vùng cần đọc.' });
        }
        // The bytes must really be that image, of a sensible size, before they go to the model.
        const meta = await sharp(req.body, { limitInputPixels: 16_000_000 }).metadata().catch(() => null);
        if (!meta || meta.format !== AI_IMAGE_TYPES.get(mimeType) || meta.width < 24 || meta.height < 24 ||
            meta.width > 4000 || meta.height > 4000) {
            return res.status(400).json({ message: 'Ảnh vùng chọn không hợp lệ (24–4000 điểm ảnh mỗi chiều).' });
        }
        recent.push(now);
        aiCalls.set(caller, recent);
        try {
            const read = await aiReader({ image: req.body, mimeType, section });
            res.set('Cache-Control', 'no-store').json(read);
        } catch (error) {
            console.error('JLPT AI region read failed:', error.message);
            res.status(502).json({ message: error.message?.startsWith('AI ')
                ? `${error.message} Hãy dùng kết quả OCR hoặc sửa tay.` : 'Chưa đọc được bằng AI lúc này. Hãy thử lại sau.' });
        }
    });

    router.get('/listening-audio', (_req, res, next) => {
        if (!hasListeningAudio) return res.status(404).json({ message: 'Chưa có tệp âm thanh cho đề mẫu.' });
        res.set({ 'Cache-Control': 'private, no-store', 'Content-Type': 'audio/mpeg',
            'X-JLPT-Audio-Name': encodeURIComponent(path.basename(listeningAudioPath)) });
        res.sendFile(listeningAudioPath, { cacheControl: false }, error => { if (error) next(error); });
    });

    router.post('/answer-key', express.raw({ type: [...ANSWER_FORMATS.keys()], limit: '24mb' }), async (req, res) => {
        if (!ready) return res.status(503).json({ message: 'Dịch vụ quét đáp án chưa được cấu hình.' });
        if (scanning) return res.status(409).json({ message: 'Máy đang quét một tài liệu khác.' });
        const format = ANSWER_FORMATS.get(req.get('Content-Type')?.split(';')[0]);
        if (!format || !Buffer.isBuffer(req.body) || !req.body.length) {
            return res.status(400).json({ message: 'Chọn tệp đáp án PDF, JPG, PNG, WebP, DOC hoặc DOCX.' });
        }
        if (format === 'doc' && !req.body.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'))) {
            return res.status(422).json({ message: 'Tệp không phải tài liệu Word .doc hợp lệ.' });
        }
        scanning = true;
        const work = await fs.mkdtemp(path.join(os.tmpdir(), 'nihongo-jlpt-key-')).catch(() => null);
        let child;
        const cancel = () => { if (!res.writableEnded) child?.kill(); };
        res.once('close', cancel);
        const run = (program, args, timeout) => new Promise((resolve, reject) => {
            child = execFile(program, args, {
                timeout, maxBuffer: 1024 * 1024, windowsHide: true,
                env: { ...process.env, PYTHONPATH: pythonPath || '', PYTHONUTF8: '1' }
            }, (error, stdout) => error ? reject(error) : resolve(stdout));
        });
        try {
            if (!work) throw new Error('Unable to create temporary folder');
            let input = path.join(work, `source.${format}`);
            const output = path.join(work, 'answers.json');
            await fs.writeFile(input, req.body);
            if (res.destroyed) return;
            if (format === 'doc') {
                const body = await run(process.execPath, ['--max-old-space-size=128', wordReader, input], 25000);
                input = path.join(work, 'word.txt');
                await fs.writeFile(input, body, 'utf8');
            }
            if (res.destroyed) return;
            await run(python, ['-X', 'utf8', scanner, input, output, ocrHome, 'answer-key'], 5 * 60 * 1000);
            if (res.destroyed) return;
            const result = JSON.parse(await fs.readFile(output, 'utf8'));
            if (result.message) return res.status(422).json({ message: result.message });
            res.set('Cache-Control', 'no-store').json(result);
        } catch (error) {
            if (!res.destroyed) res.status(error.killed ? 504 : 422).json({ message: error.killed
                ? 'Lượt quét đáp án quá thời gian. Thử tải ít trang hơn.'
                : 'Không đọc được tệp đáp án. Hãy kiểm tra định dạng hoặc thử tệp PDF hoặc ảnh rõ hơn.' });
        } finally {
            res.off('close', cancel);
            try {
                if (work) await fs.rm(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
            } catch (error) {
                console.error('Unable to clean up JLPT key folder:', error.code);
            } finally {
                scanning = false;
            }
        }
    });

    // Sends the source once: /scan and /scan-region then name it with ?upload=, and the exam save with sourceUpload.
    router.post('/uploads', receiveSource(sourceMegabytes, { pool: uploadPool, keep: true }), (req, res) => {
        if (!req.upload?.bytes) return res.status(400).json({ message: 'Hãy chọn tệp PDF, JPG, PNG hoặc WebP hợp lệ.' });
        const name = typeof req.query.name === 'string' ? req.query.name.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 240) : '';
        res.status(201).set('Cache-Control', 'no-store')
            .json({ uploadId: uploadPool.add(req.upload, caller(req), name || `source.${req.upload.format}`), bytes: req.upload.bytes });
    });

    router.post('/scan', source, async (req, res) => {
        if (!ready) return res.status(503).json({ message: 'Dịch vụ OCR chưa được cấu hình trên máy chủ này.' });
        if (scanning) return res.status(409).json({ message: 'Máy đang quét một tài liệu khác. Hãy thử lại khi lượt đó hoàn tất.' });

        const isSample = req.query.sample === '1';
        const format = isSample ? 'pdf' : req.upload?.format;
        const scope = req.query.scope ?? 'range';
        const allPages = scope === 'all';
        const from = Number(req.query.from || 1);
        const to = Number(req.query.to || from);
        const profile = req.query.profile || 'auto';
        const answerPage = Number(req.query.answerPage || 0);
        if ((isSample && !hasSample) || (!isSample && (!format || !req.upload?.bytes))) {
            return res.status(400).json({ message: 'Hãy chọn tệp PDF, JPG, PNG hoặc WebP hợp lệ.' });
        }
        const validRange = Number.isSafeInteger(from) && Number.isSafeInteger(to) && from >= 1 && to >= from &&
            to - from < MAX_PAGES && to <= 10000;
        if ((allPages ? format !== 'pdf' || isSample || answerPage : scope !== 'range' || !validRange) ||
            (format !== 'pdf' && (from !== 1 || to !== 1 || answerPage)) ||
            !PROFILES.has(profile) || !Number.isSafeInteger(answerPage) || answerPage < 0 || answerPage > 10000 ||
            (answerPage && (!isSample || answerPage !== 204 || profile !== 'workbook' || to >= answerPage))) {
            return res.status(400).json({ message: 'Kiểm tra lại khoảng trang và bố cục trước khi quét.' });
        }

        scanning = true;
        if (hasListeningAudio && !isSample && format === 'pdf' &&
            req.upload.sha256 === listeningPdfSha256.toLowerCase()) {
            res.set('X-JLPT-Listening-Audio', '1');
        }
        let work;
        let child;
        const cancel = () => { if (!res.writableEnded) child?.kill(); };
        res.once('close', cancel);
        try {
            work = await fs.mkdtemp(path.join(os.tmpdir(), 'nihongo-jlpt-'));
            const input = isSample ? samplePath : req.upload.path;
            if (res.destroyed) return;
            const output = path.join(work, 'scan.json');
            await new Promise((resolve, reject) => {
                child = execFile(python, ['-X', 'utf8', scanner, input, output, ocrHome,
                    allPages ? '1' : String(from), allPages ? 'all' : String(to), profile, String(answerPage)], {
                    timeout: allPages ? 30 * 60 * 1000 : 150000,
                    maxBuffer: 1024 * 1024,
                    windowsHide: true,
                    env: { ...process.env, PYTHONPATH: pythonPath || '', PYTHONUTF8: '1' }
                }, (error) => error ? reject(error) : resolve());
                if (allPages) {
                    const outputLines = createInterface({ input: child.stdout });
                    outputLines.on('line', line => {
                        if (!line.startsWith('JLPT_PROGRESS ') || res.destroyed) return;
                        if (!res.headersSent) res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
                        res.write(`${line.slice('JLPT_PROGRESS '.length)}\n`);
                    });
                }
            });
            if (res.destroyed) return;
            if (allPages && res.headersSent) {
                res.write('{"type":"result"}\n');
                await pipeline(createReadStream(output), res);
                return;
            }
            const result = JSON.parse(await fs.readFile(output, 'utf8'));
            if (result.message) return res.status(422).json({ message: result.message });
            res.set('Cache-Control', 'no-store').json(result);
        } catch (error) {
            if (res.destroyed) return;
            console.error('JLPT scan failed:', error.message);
            const message = error.killed ? 'Lượt quét quá thời gian. Hãy thử dùng một khoảng trang ngắn hơn.' : 'Không thể đọc tài liệu. Hãy kiểm tra tệp và thử lại.';
            if (res.headersSent) res.end(`${JSON.stringify({ type: 'error', message })}\n`);
            else res.status(error.killed ? 504 : 500).json({ message });
        } finally {
            res.off('close', cancel);
            try {
                if (work) await fs.rm(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
            } catch (error) {
                console.error('Unable to clean up JLPT scan folder:', error.code);
            } finally {
                scanning = false;
            }
        }
    });

    // Rescans one box of one page through the same scan.py pipeline. The box is in the page's own pixels (as sourceRegions).
    const regionCalls = new Map();
    router.post('/scan-region', source, async (req, res) => {
        if (!ready) return res.status(503).json({ message: 'Dịch vụ OCR chưa được cấu hình trên máy chủ này.' });
        const now = Date.now();
        const recent = (regionCalls.get(caller(req)) || []).filter(time => now - time < REGION_WINDOW);
        if (recent.length >= REGION_CALLS) {
            return res.status(429).json({ message: `Tối đa ${REGION_CALLS} lượt quét vùng mỗi phút. Hãy thử lại sau ít giây.` });
        }
        const isSample = req.query.sample === '1';
        const format = isSample ? 'pdf' : req.upload?.format;
        const region = parseRegion(req.query);
        if ((isSample && !hasSample) || (!isSample && (!format || !req.upload?.bytes))) {
            return res.status(400).json({ message: 'Hãy gửi tài liệu nguồn PDF, JPG, PNG hoặc WebP của đề.' });
        }
        if (!region || (format !== 'pdf' && region.page !== 1)) {
            return res.status(400).json({ message: 'Vùng chọn không hợp lệ. Kiểm tra trang và tọa độ.' });
        }
        if (scanning) return res.status(409).json({ message: 'Máy đang quét một tài liệu khác. Hãy thử lại khi lượt đó hoàn tất.' });
        recent.push(now);
        regionCalls.set(caller(req), recent);
        scanning = true;
        let work;
        let child;
        const cancel = () => { if (!res.writableEnded) child?.kill(); };
        res.once('close', cancel);
        try {
            work = await fs.mkdtemp(path.join(os.tmpdir(), 'nihongo-jlpt-region-'));
            const input = isSample ? samplePath : req.upload.path;
            if (res.destroyed) return;
            const output = path.join(work, 'scan.json');
            const { page, box, section, group, profile, layout, thorough } = region;
            await new Promise((resolve, reject) => {
                child = execFile(python, ['-X', 'utf8', scanner, input, output, ocrHome, String(page), String(page), profile, '0',
                    JSON.stringify({ page, box, section, group, layout, thorough })], {
                    timeout: thorough ? CAREFUL_TIMEOUT : REGION_TIMEOUT, maxBuffer: 1024 * 1024, windowsHide: true,
                    env: { ...process.env, PYTHONPATH: pythonPath || '', PYTHONUTF8: '1' }
                }, error => error ? reject(error) : resolve());
            });
            if (res.destroyed) return;
            const result = JSON.parse(await fs.readFile(output, 'utf8'));
            if (result.message) return res.status(422).json({ message: result.message });
            const scanned = result.pages.find(item => item.number === page);
            res.set('Cache-Control', 'no-store').json({ page, box, profile: result.profile,
                width: scanned?.width, height: scanned?.height, records: result.records, passages: result.passages });
        } catch (error) {
            if (res.destroyed) return;
            console.error('JLPT region scan failed:', error.message);
            res.status(error.killed ? 504 : 500).json({ message: error.killed
                ? 'Lượt quét vùng quá thời gian. Hãy chọn vùng nhỏ hơn.' : 'Không quét được vùng này. Hãy thử lại.' });
        } finally {
            res.off('close', cancel);
            scanning = false;   // the folder is this call's own, so the next scan need not wait for its removal
            if (work) await fs.rm(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 })
                .catch(error => console.error('Unable to clean up JLPT region folder:', error.code));
        }
    });

    router.use((error, _req, res, next) => {
        if (error.status === 413) return res.status(413).json({ message: 'Tệp vượt quá giới hạn 24 MB.' });
        next(error);
    });
    return router;
}

module.exports = { createJlptImportRouter, parseRegion };
