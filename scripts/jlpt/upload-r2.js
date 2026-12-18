// Copy the exam files in data/jlpt to Cloudflare R2. Files already there with the right size are skipped, so it can be rerun.
//   node scripts/jlpt/upload-r2.js                 for the database in .env (MYSQL_DBNAME)
//   node scripts/jlpt/upload-r2.js --db test       for another database: its name is the folder on R2
// File types come from the exams in the database .env points to. Nothing is deleted, on disk or on R2.
require('dotenv').config({ quiet: true, path: require('node:path').join(__dirname, '..', '..', '.env') });
const path = require('node:path');
const mysql = require('mysql2/promise');
const { diskStorage, r2Settings, r2Storage } = require('../../services/jlptMediaStorage');
const { hashFile } = require('../../services/jlptExamMedia');

const WORKERS = 8;

async function main() {
    const env = process.env;
    const at = process.argv.indexOf('--db');
    const prefix = at < 0 ? env.MYSQL_DBNAME : process.argv[at + 1];
    if (!/^[\w-]+$/.test(prefix ?? '')) throw new Error('Tên database sau --db không hợp lệ.');
    const settings = r2Settings();
    if (!settings) throw new Error('Chưa có cấu hình R2 trong .env.');
    const disk = diskStorage(path.resolve(env.JLPT_STORAGE_DIR || path.join(__dirname, '../../data/jlpt')));
    const r2 = r2Storage({ ...settings, prefix });
    const db = await mysql.createConnection({ host: env.MYSQL_HOST, port: env.MYSQL_PORT, user: env.MYSQL_USERNAME,
        password: env.MYSQL_PASSWORD, database: env.MYSQL_DBNAME,
        ssl: env.MYSQL_REQUIRE_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined });
    let exams;
    try {
        [exams] = await db.query('SELECT id, title, assets FROM jlpt_exams WHERE revision > 0');
    } finally {
        await db.end();
    }
    const jobs = [];
    const problems = [];
    const expected = [];
    for (const exam of exams) {
        const assets = typeof exam.assets === 'string' ? JSON.parse(exam.assets) : exam.assets;
        expected.push([exam, assets]);
        const [local, remote] = await Promise.all([disk.list(exam.id), r2.list(exam.id)]);
        for (const [digest, { bytes, mimeType }] of Object.entries(assets)) {
            if (remote.get(digest) === bytes) continue;
            if (local.get(digest) !== bytes) problems.push(`${exam.title}: thiếu tệp ${digest.slice(0, 12)} trên ổ đĩa`);
            else jobs.push({ id: exam.id, digest, bytes, mimeType });
        }
    }
    const megabytes = list => (list.reduce((sum, item) => sum + item.bytes, 0) / 1024 / 1024).toFixed(1);
    console.log(`${exams.length} đề; cần tải lên ${jobs.length} tệp (${megabytes(jobs)} MB) vào ${settings.bucket}/${prefix}/`);
    const queue = [...jobs];
    let done = 0;
    await Promise.all(Array.from({ length: WORKERS }, async () => {
        for (let job; (job = queue.shift());) {
            const file = await disk.local(job.id, job.digest);
            try {
                if (await hashFile(file) !== job.digest) throw new Error('nội dung trên ổ đĩa đã hỏng');
                await r2.put(job.id, job.digest, file, job.mimeType);
            } catch (error) {
                problems.push(`${job.id}/${job.digest.slice(0, 12)}: ${error.message}`);
            }
            if (++done % 100 === 0) console.log(`  ${done}/${jobs.length}`);
        }
    }));
    let verified = 0;
    for (const [exam, assets] of expected) {
        const remote = await r2.list(exam.id);
        for (const [digest, { bytes }] of Object.entries(assets)) {
            if (remote.get(digest) === bytes) verified++;
            else problems.push(`${exam.title}: R2 chưa có ${digest.slice(0, 12)}`);
        }
    }
    console.log(`Đã kiểm tra trên R2: ${verified} tệp đúng kích thước.`);
    if (problems.length) throw new Error(`Có ${problems.length} lỗi:\n${problems.join('\n')}`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
