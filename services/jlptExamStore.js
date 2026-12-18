const { createHash } = require('node:crypto');
const { promises: fs } = require('node:fs');
const path = require('node:path');
const { ExamError, hashFile, mediaTools } = require('./jlptExamMedia');
const { levels, sessionPattern, publicExam, gradeExam } = require('./jlptExamPublic');
// The same publish checks the Admin page shows (a browser/node module, no DOM).
const { publishChecks } = require('../public/AdminUI/jlpt-compose');

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const hashPattern = /^[0-9a-f]{64}$/;
const sections = new Set(['vocabulary', 'grammar', 'reading', 'listening']);
const overview = `id, revision, title, level, status, question_count AS questionCount, reviewed_count AS reviewedCount,
    missing_count AS missingCount, storage_bytes AS storageBytes, original_bytes AS originalBytes, updated_at AS updatedAt,
    is_public AS isPublic, exam_session AS examSession`;
const decode = value => typeof value === 'string' ? JSON.parse(value) : value;
const integer = (number, low, high) => Number.isSafeInteger(number) && number >= low && number <= high;
const validString = (value, length) => typeof value === 'string' && value.length <= length;

function validate(input) {
    if (!input || !validString(input.title, 160) || !input.title.trim() || !validString(input.level, 2) || !levels.test(input.level) ||
        (input.isPublic !== undefined && typeof input.isPublic !== 'boolean') ||
        (input.removeListeningAudio !== undefined && typeof input.removeListeningAudio !== 'boolean') ||
        (input.examSession != null && input.examSession !== '' &&
            (!validString(input.examSession, 7) || !sessionPattern.test(input.examSession))) ||
        !validString(input.operationId, 36) || !uuidPattern.test(input.operationId) || !integer(input.revision, 0, 2_000_000_000) ||
        !integer(input.totalPages, 1, 10000) || !Array.isArray(input.pages) || !input.pages.length ||
        input.pages.length > Math.min(input.totalPages, 1000) ||
        !Array.isArray(input.records) || !input.records.length || input.records.length > 600 ||
        !Array.isArray(input.passages) || input.passages.length > 300 ||
        !Array.isArray(input.sections) || input.sections.length > 80) {
        throw new ExamError(422, 'Nhập tên đề và kiểm tra dữ liệu câu hỏi trước khi lưu.');
    }
    const numbers = new Set();
    for (const page of input.pages) {
        if (!page || !integer(page.number, 1, input.totalPages) || numbers.has(page.number) ||
            !integer(page.width, 1, 10000) || !integer(page.height, 1, 10000) ||
            !['answers', 'questions'].includes(page.kind) || !Array.isArray(page.blocks) ||
            page.blocks.length > 2000 || page.blocks.some(block => !block || !validString(block.text, 12000))) {
            throw new ExamError(422, 'Dữ liệu trang của đề không hợp lệ.');
        }
        numbers.add(page.number);
    }
    const ids = new Set();
    const passageIds = new Set();
    for (const passage of input.passages) {
        if (!passage || !integer(passage.id, 1, 10000) || passageIds.has(passage.id) ||
            !validString(passage.text, 120000) || (passage.figures &&
                (!Array.isArray(passage.figures) || passage.figures.length > 60)) ||
            (passage.blocks && (!Array.isArray(passage.blocks) || passage.blocks.some(block =>
                !block || (block.kind === 'table'
                    ? !Array.isArray(block.headers) || !Array.isArray(block.rows) || block.rows.some(row => !Array.isArray(row))
                    : !validString(block.text, 120000)))))) {
            throw new ExamError(422, 'Dữ liệu đoạn đọc không hợp lệ.');
        }
        passageIds.add(passage.id);
    }
    for (const record of input.records) {
        if (!record || !integer(record.id, 1, 10000) || ids.has(record.id) || !numbers.has(record.page) ||
            !validString(record.prompt, 30000) || (record.section != null && !sections.has(record.section)) ||
            (record.group != null && !integer(record.group, 1, 100)) ||
            (record.number != null && !integer(record.number, 0, 999)) ||
            (record.passageId != null && !passageIds.has(record.passageId)) ||
            !Array.isArray(record.choices) || !integer(record.choices.length, 1, 4) ||
            record.choices.some((choice, index) => !choice || choice.id !== index+1 || !validString(choice.text, 12000)) ||
            (record.correctChoice != null && !integer(record.correctChoice, 1, record.choices.length)) ||
            (record.explanation != null && !validString(record.explanation, 5000)) ||
            (record.audio != null && (typeof record.audio !== 'object' ||
                (typeof record.audio.upload !== 'string' && typeof record.audio.assetId !== 'string')))) {
            throw new ExamError(422, 'Có câu hỏi, lựa chọn hoặc đáp án không hợp lệ.');
        }
        ids.add(record.id);
        if (!Array.isArray(record.reviewFlags)) record.reviewFlags = [];
        if (record.reviewStatus !== 'reviewed') record.reviewStatus = 'needs_review';
    }
}

// storage: where the files of saved exams live (services/jlptMediaStorage); staging: a local folder for work in progress.
function createExamStore({ db, storage, staging, samplePath, ...tools }) {
    const media = mediaTools(tools);
    const selectExam = `SELECT ${overview}, operation_id AS operationId, document, assets FROM jlpt_exams WHERE id = ?`;

    async function transaction(callback) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const result = await callback(connection);
            await connection.commit();
            return result;
        } catch (error) {
            await connection.rollback().catch(problem => { error.rollbackError = problem; });
            throw error;
        } finally {
            connection.release();
        }
    }

    async function load(id, executor = db, lock = false) {
        const [rows] = await executor.execute(selectExam + (lock ? ' FOR UPDATE' : ''), [id]);
        if (!rows.length) return null;
        const row = rows[0];
        return { ...row, isPublic: Boolean(row.isPublic), document: decode(row.document), assets: decode(row.assets) };
    }

    function required(exam) {
        if (!exam) throw new ExamError(404, 'Không tìm thấy đề đã lưu.');
        return exam;
    }

    function published(exam) {
        return required(exam?.isPublic ? exam : null);
    }

    async function readRecords(id, publicOnly = false) {
        return transaction(async connection => {
            const loaded = await load(id, connection, !publicOnly);
            const exam = publicOnly ? published(loaded) : required(loaded);
            const [rows] = await connection.execute('SELECT content FROM jlpt_exam_questions WHERE exam_id = ? ORDER BY position', [id]);
            return { ...summary(exam), document: { ...exam.document, records: rows.map(row => decode(row.content)) }, assets: exam.assets };
        });
    }

    function checkRevision(exam, input) {
        if (exam?.operationId === input.operationId && exam.revision > 0) return false;
        if ((exam?.revision || 0) !== input.revision) {
            throw new ExamError(409, 'Đề đã được cập nhật ở nơi khác. Mở lại bản đã lưu để tiếp tục.');
        }
        return true;
    }

    function summary({ document, assets, operationId, ...row }) {
        return row;
    }

    function saved(exam) {
        return { ...summary(exam), source: { ...exam.document.source, mimeType: exam.document.sourceType } };
    }

    async function prepare(input, uploads, old, work) {
        const assets = Object.create(null);
        const staged = new Map();
        const inputDigests = new Map();

        async function put(file) {
            const digest = await hashFile(file.path);
            assets[digest] = { mimeType: file.mimeType, bytes: file.bytes, originalBytes: file.originalBytes };
            staged.set(digest, file.path);
            return digest;
        }

        function useExisting(digest, isImage = false) {
            if (!hashPattern.test(digest) || !Object.hasOwn(old?.assets ?? {}, digest) ||
                (isImage && !old.assets[digest].mimeType.startsWith('image/'))) {
                throw new ExamError(422, 'Có tệp đính kèm không thuộc đề này.');
            }
            assets[digest] = old.assets[digest];
            return digest;
        }

        async function saveFigure(figure) {
            if (!figure || !integer(figure.page, 1, input.totalPages) || !integer(figure.width, 1, 10000) ||
                !integer(figure.height, 1, 10000) || (figure.box != null && (!Array.isArray(figure.box) ||
                    figure.box.length !== 4 || !figure.box.every(value => integer(value, 0, 10000)))) ||
                (figure.alt !== undefined && !validString(figure.alt, 300))) throw new ExamError(422, 'Có ảnh minh họa không hợp lệ.');
            const { page, width, height, assetId, src } = figure;
            const box = figure.box ?? null;
            // Alt text written by the admin; plain text, shown only through textContent/alt on the pages.
            const extra = figure.alt?.trim() ? { alt: figure.alt.trim() } : {};
            if (figure.manual === true) extra.manual = true;
            if (assetId) return { page, width, height, box, ...extra, assetId: useExisting(assetId, true) };
            const image = typeof src === 'string' && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
            if (!image || image[2].length > 3_000_000 || inputDigests.size >= 200) {
                throw new ExamError(422, 'Có ảnh minh họa không đọc được hoặc đề có quá nhiều ảnh.');
            }
            const data = Buffer.from(image[2], 'base64');
            if (data.toString('base64') !== image[2]) throw new ExamError(422, 'Có ảnh minh họa không đọc được.');
            const digest = createHash('sha256').update(data).digest('hex');
            if (!inputDigests.has(digest)) {
                const index = inputDigests.size;
                const original = path.join(work, `figure-${index}`);
                await fs.writeFile(original, data);
                const compressed = await media.image(original, path.join(work, `figure-${index}.webp`), image[1], false);
                inputDigests.set(digest, await put(compressed));
            }
            return { page, width, height, box, ...extra, assetId: inputDigests.get(digest) };
        }

        let source;
        if (old?.document.source) {
            if (uploads.source) throw new ExamError(422, 'Quét tệp nguồn mới để tạo một đề khác.');
            source = { ...old.document.source, assetId: useExisting(old.document.source.assetId) };
            if (input.totalPages !== old.document.totalPages) throw new ExamError(422, 'Số trang nguồn đã thay đổi.');
        } else {
            let file = uploads.source;
            if (!file && input.sample === true && samplePath) {
                const localCopy = path.join(work, 'sample.pdf');
                await fs.copyFile(samplePath, localCopy);
                file = { path: localCopy, filename: path.basename(samplePath), mimeType: 'application/pdf' };
            }
            if (!file) throw new ExamError(422, 'Thiếu tài liệu nguồn của đề.');
            source = { filename: file.filename,
                assetId: await put(await media.source(file, path.join(work, 'source-optimized'), input.totalPages)) };
        }

        let listeningAudio;
        if (uploads.audio) {
            const file = await media.audio(uploads.audio, path.join(work, 'listening.m4a'));
            listeningAudio = { filename: uploads.audio.filename.replace(/\.mp3$/i, file.mimeType === 'audio/mp4' ? '.m4a' : '.mp3'),
                mimeType: file.mimeType, assetId: await put(file) };
        } else if (old?.document.listeningAudio && !input.removeListeningAudio) {
            listeningAudio = { ...old.document.listeningAudio, assetId: useExisting(old.document.listeningAudio.assetId) };
        }

        for (const record of input.records) {
            for (const field of ['figure', 'choiceFigure']) {
                if (record[field]) record[field] = await saveFigure(record[field]);
            }
            for (const choice of record.choices) {
                if (choice.figure) choice.figure = await saveFigure(choice.figure);
            }
        }
        for (const passage of input.passages) {
            if (passage.figures) {
                const figures = [];
                for (const figure of passage.figures) figures.push(await saveFigure(figure));
                passage.figures = figures;
            }
        }

        // One clip per listening question: an uploaded part (clip-<record id>) or a clip this exam already stores.
        const converted = new Map();
        for (const record of input.records) {
            if (!record.audio) continue;
            const { upload, assetId, filename } = record.audio;
            if (upload) {
                const file = /^clip-\d{1,5}$/.test(upload) ? uploads[upload] : undefined;
                if (!file) throw new ExamError(422, 'Thiếu tệp nghe của một câu. Hãy gắn lại tệp rồi lưu.');
                if (!converted.has(upload)) {
                    const stored = await media.audio(file, path.join(work, `${upload}.m4a`));
                    converted.set(upload, { filename: file.filename.replace(/\.mp3$/i, stored.mimeType === 'audio/mp4' ? '.m4a' : '.mp3'),
                        mimeType: stored.mimeType, assetId: await put(stored) });
                }
                record.audio = converted.get(upload);
            } else {
                const digest = useExisting(assetId);
                if (!assets[digest].mimeType.startsWith('audio/')) throw new ExamError(422, 'Có tệp nghe không thuộc đề này.');
                record.audio = { filename: validString(filename, 240) && filename ? filename : 'clip', mimeType: assets[digest].mimeType, assetId: digest };
            }
        }
        const audioClips = [...new Set(input.records.filter(record => record.audio).map(record => record.audio.assetId))];

        const { level, profile, session, totalPages, passages, sections, answerCells, answerKey, autoReport } = input;
        const document = { schemaVersion: 1, filename: source.filename, level, profile, session, totalPages,
            passages, sections, answerCells, answerKey, autoReport, source, listeningAudio, audioClips,
            sourceType: assets[source.assetId].mimeType,
            pages: input.pages.map(({ number, width, height, kind, engine, blocks }) => ({ number, width, height, kind, engine, blocks })) };
        const correct = input.records.filter(record => record.correctChoice != null).length;
        const reviewed = input.records.filter(record => record.reviewStatus === 'reviewed' && record.correctChoice &&
            (!record.requiresAudio || listeningAudio || record.audio)).length;
        const totals = Object.values(assets).reduce((acc, item) => [acc[0] + item.bytes, acc[1] + item.originalBytes], [0, 0]);
        const clips = Object.fromEntries(input.records.filter(record => record.audio).map(record => [record.id, record.audio]));
        return { assets, staged, document, reviewed, correct, totals, clips };
    }

    async function save(id, input, uploads, user, work) {
        validate(input);
        const previous = await load(id);
        if (!checkRevision(previous, input)) return saved(previous);
        if (input.isPublic === true) {
            // Checked on this save only: an exam made public earlier stays visible until it is saved again.
            const hasAudio = Boolean(uploads.audio || (previous?.document.listeningAudio && !input.removeListeningAudio));
            const blocking = publishChecks(input.records, {
                hasAudio, hasListening: input.sections.some(item => item?.section === 'listening')
            }).filter(check => check.level === 'block');
            if (blocking.length) {
                throw new ExamError(422, `Chưa thể công khai: ${blocking.map(check => check.label).join('; ')}. Lưu ở chế độ Riêng tư hoặc sửa trước.`);
            }
        }
        const data = await prepare(input, uploads, previous, work);
        let written = false;
        const result = await transaction(async connection => {
            if (!previous) {
                await connection.execute(`INSERT IGNORE INTO jlpt_exams
                    (id, revision, operation_id, title, level, status, question_count, reviewed_count, missing_count,
                    storage_bytes, original_bytes, document, assets, created_by)
                    VALUES (?, 0, ?, ?, ?, 'draft', 0, 0, 0, 0, 0, '{}', '{}', ?)`,
                [id, input.operationId, input.title.trim(), input.level, user]);
            }
            const current = required(await load(id, connection, true));
            if (!checkRevision(current, input)) return saved(current);
            const stored = await storage.list(id);
            for (const [digest, asset] of Object.entries(data.assets)) {
                if (!stored.has(digest) && data.staged.has(digest)) {
                    await storage.put(id, digest, data.staged.get(digest), asset.mimeType);
                } else if (stored.get(digest) !== asset.bytes) {
                    throw new ExamError(409, 'Tệp đã lưu của đề bị thiếu hoặc hỏng. Khôi phục thư mục kho đề trước khi cập nhật.');
                }
            }
            const { records } = input;
            const session = input.examSession !== undefined ? input.examSession || null : current.examSession ||
                (sessionPattern.test(input.session) ? input.session : null);
            await connection.execute(`UPDATE jlpt_exams SET revision = revision + 1, operation_id = ?, title = ?, level = ?,
                status = ?, question_count = ?, reviewed_count = ?, missing_count = ?, storage_bytes = ?, original_bytes = ?,
                document = ?, assets = ?, is_public = ?, exam_session = ? WHERE id = ?`, [input.operationId, input.title.trim(), input.level,
                data.reviewed === records.length ? 'reviewed' : 'draft', records.length, data.reviewed, records.length-data.correct,
                ...data.totals, JSON.stringify(data.document), JSON.stringify(data.assets), input.isPublic ?? current.isPublic, session, id]);
            await connection.execute('DELETE FROM jlpt_exam_questions WHERE exam_id = ?', [id]);
            for (let offset = 0; offset < records.length; offset += 25) {
                const rows = records.slice(offset, offset+25).map((record, index) => [
                    id, offset+index+1, record.section ?? null, record.group ?? null, record.number ?? null,
                    record.correctChoice ?? null, JSON.stringify(record)
                ]);
                await connection.query(`INSERT INTO jlpt_exam_questions
                    (exam_id, position, section, group_number, question_number, correct_choice, content) VALUES ?`, [rows]);
            }
            written = true;
            return saved(required(await load(id, connection)));
        });
        // A separate lock makes cleanup safe if another save committed in the meantime.
        await transaction(async connection => {
            const current = required(await load(id, connection, true));
            const unused = [...(await storage.list(id)).keys()]
                .filter(entry => hashPattern.test(entry) && !Object.hasOwn(current.assets, entry));
            if (unused.length) await storage.remove(id, unused);
        }).catch(error => console.error('Unable to clean up JLPT media:', error.code || error.name));
        // The stored clip of each question, so the page can save again without uploading them twice.
        return written ? { ...result, clips: data.clips } : result;
    }

    return {
        staging, save,
        async list(offset, level) {
            const [rows] = await db.query(`SELECT ${overview} FROM jlpt_exams
                WHERE revision > 0${level ? ' AND level = ?' : ''}
                ORDER BY updated_at DESC, id DESC LIMIT 21 OFFSET ?`, level ? [level, offset] : [offset]);
            return { exams: rows.slice(0, 20).map(row => ({ ...row, isPublic: Boolean(row.isPublic) })),
                nextOffset: rows.length > 20 ? offset+20 : null };
        },
        async listPublic({ level, year, month, offset }) {
            const clauses = ['is_public = 1', 'revision > 0'];
            const params = [];
            if (level) { clauses.push('level = ?'); params.push(level); }
            if (year) { clauses.push('exam_session LIKE ?'); params.push(`${year}-%`); }
            if (month) { clauses.push('RIGHT(exam_session, 2) = ?'); params.push(month); }
            const [rows] = await db.query(`SELECT id, title, level, exam_session AS examSession, question_count AS questionCount
                FROM jlpt_exams WHERE ${clauses.join(' AND ')}
                ORDER BY exam_session DESC, id DESC LIMIT 21 OFFSET ?`, [...params, offset]);
            return { exams: rows.slice(0, 20), nextOffset: rows.length > 20 ? offset+20 : null };
        },
        open: id => readRecords(id),
        async openPublic(id) {
            return publicExam(await readRecords(id, true));
        },
        async gradePublic(id, answers) {
            return gradeExam(await readRecords(id, true), answers);
        },
        async remove(id, revision) {
            await transaction(async connection => {
                const exam = required(await load(id, connection, true));
                if (exam.revision !== revision) throw new ExamError(409, 'Đề vừa được cập nhật. Hãy tải lại danh sách trước khi xóa.');
                await connection.execute('DELETE FROM jlpt_exams WHERE id = ?', [id]);
            });
            if (!uuidPattern.test(id)) return false;
            try {
                await storage.remove(id);
                return true;
            } catch (error) {
                console.error('Unable to remove deleted JLPT media:', error.code || error.name);
                return false;
            }
        },
        async asset(id, digest, publicOnly = false) {
            const loaded = await load(id);
            const exam = publicOnly ? published(loaded) : required(loaded);
            if (!Object.hasOwn(exam.assets, digest)) throw new ExamError(404, 'Không tìm thấy tệp trong đề.');
            const asset = exam.assets[digest];
            if (publicOnly && (digest === exam.document.source.assetId ||
                (!asset.mimeType.startsWith('image/') && digest !== exam.document.listeningAudio?.assetId &&
                    !exam.document.audioClips?.includes(digest)))) {
                throw new ExamError(404, 'Không tìm thấy tệp trong đề.');
            }
            const sourceName = exam.document.source.filename;
            const served = await storage.serve(id, digest, { mimeType: asset.mimeType,
                filename: asset.mimeType === 'application/pdf' ? sourceName : undefined });
            return { ...asset, ...served, sourceName };
        },
        // The stored source a region rescan reads on the server, instead of the admin downloading and re-uploading it.
        async source(id) {
            if (!uuidPattern.test(id)) throw new ExamError(404, 'Không tìm thấy đề đã lưu.');
            const exam = required(await load(id));
            const digest = exam.document.source.assetId;
            return { path: await storage.local(id, digest), mimeType: exam.assets[digest].mimeType, bytes: exam.assets[digest].bytes };
        },
        async preview(id, number) {
            const exam = required(await load(id));
            if (!exam.document.pages.some(page => page.number === number)) throw new ExamError(404, 'Trang này chưa được quét.');
            const digest = exam.document.source.assetId;
            const mimeType = exam.assets[digest].mimeType;
            if (mimeType !== 'application/pdf') return { ...await storage.serve(id, digest, { mimeType }), mimeType };
            media.requirePdf();   // before fetching a file nothing here could render
            return { bytes: await media.render(await storage.local(id, digest), number), mimeType: 'image/jpeg' };
        }
    };
}

module.exports = { createExamStore, uuidPattern, hashPattern };
