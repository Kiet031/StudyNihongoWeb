// Admin side of public flashcard sets: what is public or reported, and the three decisions on a set.
// "Gỡ công khai" makes the set private and marks it moderated, so its owner cannot publish it again until "Cho phép lại".
class ModerationError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function setIdOf(value) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1 || String(value) !== String(id)) throw new ModerationError(400, 'ID bộ thẻ không hợp lệ.');
    return id;
}

function createFlashcardModeration({ db } = {}) {
    let database = db;
    const getDatabase = () => (database ??= require('../config/db'));

    async function update(sql, params, setId) {
        const [result] = await getDatabase().query(sql, params);
        if (!result || result.affectedRows === 0) throw new ModerationError(404, 'Không tìm thấy bộ thẻ cần xử lý.');
        return setId;
    }

    return {
        // Public, reported or taken-down sets: most open reports first. Each comes with its open reports (latest 20).
        async list() {
            const [sets] = await getDatabase().query(
                `SELECT s.id, s.title, s.is_public AS isPublic, s.moderated_at AS moderatedAt, s.published_at AS publishedAt,
                        s.copy_count AS copies, u.username AS owner,
                        (SELECT COUNT(*) FROM flashcards f WHERE f.set_id = s.id) AS cards,
                        (SELECT COUNT(*) FROM flashcard_set_reports r WHERE r.set_id = s.id AND r.status = 'open') AS openReports
                 FROM flashcard_sets AS s
                 JOIN users AS u ON u.id = s.user_id
                 WHERE s.is_public = 1 OR s.moderated_at IS NOT NULL
                    OR EXISTS (SELECT 1 FROM flashcard_set_reports r WHERE r.set_id = s.id AND r.status = 'open')
                 ORDER BY openReports DESC, s.published_at DESC, s.id DESC
                 LIMIT 200`
            );
            const reported = sets.filter(set => Number(set.openReports) > 0).map(set => set.id);
            const [reports] = reported.length ? await getDatabase().query(
                `SELECT r.set_id AS setId, r.reason, r.note, r.created_at AS createdAt, u.username AS reporter
                 FROM flashcard_set_reports AS r JOIN users AS u ON u.id = r.user_id
                 WHERE r.status = 'open' AND r.set_id IN (?)
                 ORDER BY r.created_at DESC`,
                [reported]
            ) : [[]];
            return sets.map(set => ({
                ...set, isPublic: Boolean(set.isPublic), openReports: Number(set.openReports), cards: Number(set.cards),
                reports: reports.filter(report => report.setId === set.id).slice(0, 20).map(({ setId, ...report }) => report)
            }));
        },
        // Number of sets waiting for a decision, for the tab badge.
        async openCount() {
            const [[row]] = await getDatabase().query(
                "SELECT COUNT(DISTINCT set_id) AS sets FROM flashcard_set_reports WHERE status = 'open'"
            );
            return Number(row?.sets ?? 0);
        },
        async unpublish(value) {
            const setId = setIdOf(value);
            await update('UPDATE flashcard_sets SET is_public = 0, moderated_at = NOW() WHERE id = ?', [setId], setId);
            await getDatabase().query("UPDATE flashcard_set_reports SET status = 'removed' WHERE set_id = ? AND status = 'open'", [setId]);
            return setId;
        },
        async dismiss(value) {
            const setId = setIdOf(value);
            await getDatabase().query("UPDATE flashcard_set_reports SET status = 'dismissed' WHERE set_id = ? AND status = 'open'", [setId]);
            return setId;
        },
        // Lets the owner publish the set again (it stays private until they do).
        async allow(value) {
            const setId = setIdOf(value);
            return update('UPDATE flashcard_sets SET moderated_at = NULL WHERE id = ? AND moderated_at IS NOT NULL', [setId], setId);
        }
    };
}

module.exports = { createFlashcardModeration, ModerationError };
