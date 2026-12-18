// Recompute underlines of saved JLPT exams with the current scanner.
//   node scripts/jlpt/recompute.js            dry run: report what would change, write nothing
//   node scripts/jlpt/recompute.js --write    apply (asks nothing: run the dry run first)
//   --exam <id>                               limit to one exam
// Questions an admin edited or marked reviewed are never touched.
require('dotenv').config({ quiet: true, path: require('node:path').join(__dirname, '..', '..', '.env') });
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { diskStorage, r2Settings, r2Storage } = require('../../services/jlptMediaStorage');

const scanner = path.join(__dirname, 'scan.py');

function overlap(a, b) {
    if (!a || !b) return 0;
    const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
    const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (width <= 0 || height <= 0) return 0;
    const area = box => (box[2]-box[0]) * (box[3]-box[1]);
    return width * height / Math.min(area(a), area(b));
}

// The fresh record printed at the same place on the same page, with the same printed number.
function counterpart(saved, fresh) {
    const box = saved.sourceRegions?.[0]?.box ?? saved.sourceBox;
    const candidates = fresh.filter(record => record.page === saved.page && record.section === saved.section &&
        record.group === saved.group && overlap(box, record.sourceRegions?.[0]?.box ?? record.sourceBox) > .5);
    return candidates.length === 1 ? candidates[0] : null;
}

const same = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

// Returns the updated record, or a reason it is left alone.
function plan(saved, fresh) {
    if (saved.reviewStatus === 'reviewed') return { skip: 'reviewed' };
    if (saved.edited) return { skip: 'edited' };
    const match = counterpart(saved, fresh);
    if (!match) return { skip: 'unmatched' };
    // Offsets only mean the same thing over the same text.
    if (match.prompt !== saved.prompt || match.choices.some((choice, index) => choice.text !== saved.choices[index]?.text)) {
        return { skip: 'text_differs' };
    }
    const next = structuredClone(saved);
    if (match.promptUnderlines?.length) next.promptUnderlines = match.promptUnderlines;
    else delete next.promptUnderlines;
    next.choices.forEach((choice, index) => {
        if (match.choices[index].underlines?.length) choice.underlines = match.choices[index].underlines;
        else delete choice.underlines;
    });
    const flagged = match.reviewFlags.includes('check_underline');
    next.reviewFlags = next.reviewFlags.filter(flag => flag !== 'check_underline').concat(flagged ? ['check_underline'] : []);
    const changed = !same(next.promptUnderlines, saved.promptUnderlines) || !same(next.reviewFlags, saved.reviewFlags) ||
        next.choices.some((choice, index) => !same(choice.underlines, saved.choices[index].underlines));
    return changed ? { next } : { skip: 'unchanged' };
}

function scan(source, work) {
    const output = path.join(work, 'scan.json');
    return new Promise((resolve, reject) => execFile(process.env.JLPT_OCR_PYTHON || 'python',
        ['-X', 'utf8', scanner, source, output, process.env.JLPT_OCR_HOME, '1', 'all', 'auto', '0'],
        { timeout: 30 * 60 * 1000, maxBuffer: 1024 * 1024 * 16, windowsHide: true,
            env: { ...process.env, PYTHONPATH: process.env.JLPT_OCR_PYTHONPATH || '', PYTHONUTF8: '1' } },
        error => error ? reject(error) : resolve(fs.readFile(output, 'utf8').then(JSON.parse))));
}

async function main() {
    const write = process.argv.includes('--write');
    const only = process.argv[process.argv.indexOf('--exam') + 1];
    const env = process.env;
    const root = path.resolve(env.JLPT_STORAGE_DIR || path.join(__dirname, '../../data/jlpt'));
    const r2 = r2Settings();
    const storage = r2 ? r2Storage({ ...r2, cache: path.join(root, '.staging', 'cache') }) : diskStorage(root);
    const db = await mysql.createConnection({ host: env.MYSQL_HOST, port: env.MYSQL_PORT, user: env.MYSQL_USERNAME,
        password: env.MYSQL_PASSWORD, database: env.MYSQL_DBNAME,
        ssl: env.MYSQL_REQUIRE_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined });
    try {
        const [exams] = await db.query('SELECT id, title, revision, document, assets FROM jlpt_exams' +
            (process.argv.includes('--exam') ? ' WHERE id = ?' : ''), process.argv.includes('--exam') ? [only] : []);
        for (const exam of exams) {
            const document = typeof exam.document === 'string' ? JSON.parse(exam.document) : exam.document;
            const assets = typeof exam.assets === 'string' ? JSON.parse(exam.assets) : exam.assets;
            const extension = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[
                assets[document.source.assetId]?.mimeType];
            if (!extension) throw new Error(`${exam.title}: không nhận ra loại tệp nguồn.`);
            const work = await fs.mkdtemp(path.join(os.tmpdir(), 'nihongo-jlpt-recompute-'));
            let fresh;
            try {
                // The scanner reads the format from the extension; stored assets are named by hash.
                const source = path.join(work, `source.${extension}`);
                await fs.copyFile(await storage.local(exam.id, document.source.assetId), source);
                fresh = await scan(source, work);
            } finally {
                await fs.rm(work, { recursive: true, force: true });
            }
            if (fresh.message) throw new Error(`${exam.title}: ${fresh.message}`);
            const [rows] = await db.execute('SELECT position, content FROM jlpt_exam_questions WHERE exam_id = ? ORDER BY position', [exam.id]);
            const counts = {};
            const updates = [];
            for (const row of rows) {
                const saved = typeof row.content === 'string' ? JSON.parse(row.content) : row.content;
                const result = plan(saved, fresh.records);
                const key = result.next ? 'will_change' : result.skip;
                counts[key] = (counts[key] || 0) + 1;
                if (result.next) {
                    updates.push({ position: row.position, next: result.next });
                    const marked = (record, spans) => (spans || []).map(([a, b]) => Array.from(record.prompt).slice(a, b).join(''));
                    console.log(`  ${saved.section}/${saved.group}/${saved.number}: [${marked(saved, saved.promptUnderlines)}] -> [${marked(result.next, result.next.promptUnderlines)}]`);
                }
            }
            console.log(`${exam.title} (${exam.id}) · ${rows.length} câu · ${JSON.stringify(counts)}`);
            if (!write || !updates.length) continue;
            await db.beginTransaction();
            try {
                const [[current]] = await db.execute('SELECT revision FROM jlpt_exams WHERE id = ? FOR UPDATE', [exam.id]);
                if (current.revision !== exam.revision) throw new Error('Đề vừa được lưu ở nơi khác; chạy lại.');
                for (const { position, next } of updates) {
                    await db.execute('UPDATE jlpt_exam_questions SET content = ? WHERE exam_id = ? AND position = ?',
                        [JSON.stringify(next), exam.id, position]);
                }
                // A new revision makes an admin page opened earlier reload instead of overwriting these changes.
                await db.execute('UPDATE jlpt_exams SET revision = revision + 1 WHERE id = ?', [exam.id]);
                await db.commit();
                console.log(`  đã ghi ${updates.length} câu`);
            } catch (error) {
                await db.rollback();
                throw error;
            }
        }
        if (!write) console.log('Chạy thử: chưa ghi gì. Thêm --write để áp dụng.');
    } finally {
        await db.end();
    }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { plan };
