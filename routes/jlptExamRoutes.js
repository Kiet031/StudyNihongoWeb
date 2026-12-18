const express = require('express');
const busboy = require('busboy');
const { createWriteStream, promises: fs } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const path = require('node:path');
const { ExamError, sourceTypes, uploadLimits } = require('../services/jlptExamMedia');
const { uuidPattern, hashPattern } = require('../services/jlptExamStore');
const { levels } = require('../services/jlptExamPublic');

const MiB = 1024 * 1024;
const MAX_CLIPS = 200;
const clipPart = /^clip-\d{1,5}$/;

async function readUpload(req, work, limits) {
    let parser;
    try {
        parser = busboy({ headers: req.headers, defParamCharset: 'utf8',
            limits: { files: 3 + MAX_CLIPS, fields: 0, parts: 4 + MAX_CLIPS, fileSize: Math.max(limits.source, limits.audio) + 1 } });
    } catch {
        throw new ExamError(400, 'Yêu cầu lưu đề phải chứa dữ liệu và tệp tải lên.');
    }
    const files = Object.create(null);
    const jobs = [];
    let error;
    const rejectForm = () => { error ??= new ExamError(400, 'Tệp tải lên chưa đúng định dạng.'); };
    // A clip is one question's MP3, with the audio limit.
    const limitOf = name => clipPart.test(name) ? limits.audio : limits[name];
    const rejectSize = name => {
        const label = { exam: 'Dữ liệu đề', source: 'Tài liệu nguồn', audio: 'Tệp nghe' }[name] ?? 'Tệp nghe của một câu';
        error ??= new ExamError(413, `${label} vượt giới hạn ${limitOf(name) / MiB} MB của kho đề.`);
    };
    for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit']) parser.on(event, rejectForm);
    parser.on('file', (name, stream, info) => {
        const clip = clipPart.test(name);
        if ((!Object.hasOwn(limits, name) && !clip) || Object.hasOwn(files, name) ||
            (name === 'exam' && info.mimeType !== 'application/json') ||
            (name === 'source' && !sourceTypes.has(info.mimeType)) ||
            ((name === 'audio' || clip) && info.mimeType !== 'audio/mpeg')) {
            rejectForm();
            stream.resume();
            return;
        }
        const stored = path.join(work, name);
        files[name] = { path: stored, filename: (info.filename || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 240) || name,
            mimeType: info.mimeType };
        let length = 0;
        stream.on('data', chunk => {
            length += chunk.length;
            if (length > limitOf(name)) rejectSize(name);
        });
        stream.on('limit', () => rejectSize(name));
        jobs.push(pipeline(stream, createWriteStream(stored)).catch(problem => { error ??= problem; }));
    });
    try {
        await pipeline(req, parser);
    } catch {
        rejectForm();
    } finally {
        await Promise.all(jobs);
    }
    if (error) throw error;
    if (!files.exam) throw new ExamError(400, 'Thiếu dữ liệu câu hỏi của đề.');
    let input;
    try {
        input = JSON.parse(await fs.readFile(files.exam.path, 'utf8'));
    } catch {
        throw new ExamError(400, 'Dữ liệu câu hỏi không phải JSON hợp lệ.');
    }
    return { input, uploads: files };
}

// uploadPool: the sources sent once for scanning (services/jlptUploads); a new exam names its own with input.sourceUpload.
function createJlptExamRouter(store, { sourceMegabytes, audioMegabytes } = uploadLimits(), uploadPool = null) {
    const router = express.Router();
    const limits = { exam: 16 * MiB, source: sourceMegabytes * MiB, audio: audioMegabytes * MiB };
    if (!store) {
        router.use((_req, res) => res.status(503).json({ message: 'Kho đề cần Cloudflare R2 hoặc ổ đĩa lưu trữ lâu dài trên máy chủ.' }));
        return router;
    }
    let saving = 0;
    router.use((_req, res, next) => {
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        next();
    });
    router.get('/', async (req, res) => {
        const offset = Number(req.query.offset ?? 0);
        const level = req.query.level ?? '';
        if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000 ||
            typeof level !== 'string' || (level && !levels.test(level))) throw new ExamError(400, 'Bộ lọc danh sách không hợp lệ.');
        res.json(await store.list(offset, level));
    });
    router.param('id', (_req, _res, next, id) => next(uuidPattern.test(id) ? undefined : new ExamError(404, 'Không tìm thấy đề đã lưu.')));
    router.get('/:id', async (req, res) => res.json(await store.open(req.params.id)));
    router.delete('/:id', async (req, res) => {
        const revision = Number(req.query.revision);
        if (!Number.isSafeInteger(revision) || revision < 1) throw new ExamError(400, 'Phiên bản đề không hợp lệ.');
        res.json({ mediaRemoved: await store.remove(req.params.id, revision) });
    });
    router.get('/:id/media/:digest', async (req, res, next) => {
        const { id, digest } = req.params;
        if (!hashPattern.test(digest)) throw new ExamError(404, 'Không tìm thấy tệp trong đề.');
        const asset = await store.asset(id, digest);
        if (asset.url) return res.redirect(302, asset.url);
        if (asset.mimeType === 'application/pdf') res.attachment(asset.sourceName);
        res.type(asset.mimeType).sendFile(asset.path, { cacheControl: false }, error => { if (error) next(error); });
    });
    router.get('/:id/pages/:page', async (req, res, next) => {
        const page = Number(req.params.page);
        if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new ExamError(404, 'Trang không hợp lệ.');
        const preview = await store.preview(req.params.id, page);
        if (preview.url) return res.redirect(302, preview.url);
        res.type(preview.mimeType);
        if (preview.bytes) res.send(preview.bytes);
        else res.sendFile(preview.path, { cacheControl: false }, error => { if (error) next(error); });
    });
    router.put('/:id', async (req, res) => {
        if (saving >= 2) throw new ExamError(409, 'Máy chủ đang lưu đề khác. Hãy thử lại sau khi lưu xong.');
        saving++;
        let work;
        try {
            await fs.mkdir(store.staging, { recursive: true });
            work = await fs.mkdtemp(path.join(store.staging, 'save-'));
            const { input, uploads } = await readUpload(req, work, limits);
            let pooled;
            if (input.sourceUpload !== undefined && !uploads.source) {
                pooled = uploadPool?.use(input.sourceUpload, String(req.user.id));
                if (!pooled) throw new ExamError(410, 'Tài liệu nguồn đã tải lên không còn trên máy chủ. Hãy tải lại tệp.');
                uploads.source = { path: pooled.path, filename: pooled.filename, mimeType: pooled.mimeType };
            }
            const result = await store.save(req.params.id, input, uploads, req.user.id, work);
            if (pooled) uploadPool.drop(input.sourceUpload);   // the store moved or copied it; the upload is spent
            res.json(result);
        } finally {
            if (work && path.dirname(path.resolve(work)) === path.resolve(store.staging) &&
                path.basename(work).startsWith('save-')) {
                await fs.rm(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
                    .catch(error => console.error('Unable to clean up JLPT upload:', error.code));
            }
            saving--;
        }
    });
    router.use((error, _req, res, next) => {
        if (res.headersSent || res.destroyed) return next(error);
        if (error instanceof ExamError) return res.status(error.status).json({ message: error.message });
        if (error.code === 'ER_NO_SUCH_TABLE') return res.status(503).json({ message: 'Kho đề chưa được tạo trong cơ sở dữ liệu.' });
        if (error.status === 404) return res.status(404).json({ message: 'Tệp lưu của đề không còn trong kho.' });
        console.error('JLPT storage failed:', error.code || error.name);
        return res.status(500).json({ message: 'Kho đề tạm thời chưa xử lý được yêu cầu. Hãy thử lại.' });
    });
    return router;
}

module.exports = { createJlptExamRouter };
