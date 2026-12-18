const express = require('express');
const store = require('../config/jlptStorage');
const { ExamError } = require('../services/jlptExamMedia');
const { uuidPattern, hashPattern } = require('../services/jlptExamStore');
const { levels } = require('../services/jlptExamPublic');
const router = express.Router();

router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (!store) return res.status(503).json({ message: 'Kho đề JLPT chưa khả dụng trên máy chủ này.' });
    next();
});
router.get('/', async (req, res) => {
    const { level = '', year = '', month = '' } = req.query;
    const offset = Number(req.query.offset ?? 0);
    if ([level, year, month].some(value => typeof value !== 'string') ||
        (level && !levels.test(level)) || (year && !/^(19|20|21)\d{2}$/.test(year)) ||
        (month && !/^(0[1-9]|1[0-2])$/.test(month)) || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
        throw new ExamError(400, 'Bộ lọc đề thi không hợp lệ.');
    }
    res.json(await store.listPublic({ level, year, month, offset }));
});
router.param('id', (_req, _res, next, id) => next(uuidPattern.test(id) ? undefined : new ExamError(404, 'Không tìm thấy đề công khai.')));
router.get('/:id', async (req, res) => res.json(await store.openPublic(req.params.id)));
router.post('/:id/grade', async (req, res) => res.json(await store.gradePublic(req.params.id, req.body ?? {})));
router.get('/:id/media/:digest', async (req, res, next) => {
    const { id, digest } = req.params;
    if (!hashPattern.test(digest)) throw new ExamError(404, 'Không tìm thấy hình hoặc âm thanh.');
    const asset = await store.asset(id, digest, true);
    if (asset.url) return res.redirect(302, asset.url);
    res.type(asset.mimeType).sendFile(asset.path, { cacheControl: false }, error => { if (error) next(error); });
});
router.use((error, _req, res, next) => {
    if (res.headersSent || res.destroyed) return next(error);
    if (error instanceof ExamError) return res.status(error.status).json({ message: error.message });
    if (error.status === 404) return res.status(404).json({ message: 'Không tìm thấy hình hoặc âm thanh.' });
    console.error('JLPT public library:', error.code || error.name);
    res.status(503).json({ message: 'Kho đề JLPT tạm thời chưa khả dụng.' });
});

module.exports = router;
