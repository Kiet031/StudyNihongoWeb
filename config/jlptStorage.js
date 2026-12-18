const os = require('node:os');
const path = require('node:path');
const { createExamStore } = require('../services/jlptExamStore');
const { diskStorage, r2Settings, r2Storage } = require('../services/jlptMediaStorage');

const root = path.resolve(process.env.JLPT_STORAGE_DIR || path.join(__dirname, '../data/jlpt'));
const relative = path.relative(path.join(__dirname, '../public'), root);
const privateStorage = path.isAbsolute(relative) || relative.split(path.sep)[0] === '..';
// Vercel only lets a function write to its temporary folder.
const staging = process.env.VERCEL ? path.join(os.tmpdir(), 'nihongo-jlpt') : path.join(root, '.staging');

function mediaStorage() {
    if (!process.env.VERCEL && !privateStorage) return null;   // staging would be served from public/
    let r2;
    try {
        r2 = r2Settings();
    } catch (error) {
        console.error('Kho đề JLPT tắt:', error.message);   // the rest of the site still runs
        return null;
    }
    if (r2) return r2Storage({ ...r2, cache: path.join(staging, 'cache') });
    return process.env.VERCEL ? null : diskStorage(root);
}

const storage = mediaStorage();
module.exports = storage && createExamStore({
    db: require('./db'),
    storage,
    staging,
    python: process.env.JLPT_OCR_PYTHON,
    pythonPath: process.env.JLPT_OCR_PYTHONPATH,
    ffmpeg: process.env.JLPT_FFMPEG,
    samplePath: process.env.JLPT_OCR_SAMPLE
});
