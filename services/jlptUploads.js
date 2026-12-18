const { randomUUID } = require('node:crypto');
const { promises: fs } = require('node:fs');
const path = require('node:path');
const { uploadLimits } = require('./jlptExamMedia');

const HOUR = 60 * 60 * 1000;

// Sources an admin uploaded once, then scanned and saved by id instead of sending the file again. The list is kept in
// memory, so a restart forgets it and empties the folder; the client uploads again when a call answers 410.
function createUploadPool(root, { ttl = 24 * HOUR, maxBytes = uploadLimits().stagingMegabytes * 1024 * 1024, perUser = 3,
    now = Date.now } = {}) {
    const uploads = new Map();
    let ready;
    // Emptied on first use, not at start, so a router that never takes an upload leaves no folder behind.
    const prepare = () => ready ??= fs.rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
        .then(() => fs.mkdir(root, { recursive: true }));
    const oldestFirst = (a, b) => a[1].used - b[1].used;

    function drop(id) {
        const upload = uploads.get(id);
        if (!upload) return;
        uploads.delete(id);
        fs.rm(upload.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
            .catch(error => console.error('Unable to remove JLPT upload:', error.code));
    }
    function sweep() {
        for (const [id, upload] of uploads) if (now() - upload.used > ttl) drop(id);
    }
    setInterval(sweep, HOUR).unref();

    return {
        root, prepare, drop, sweep,
        // upload: { path, format, mimeType, bytes, sha256 } of a file written in its own folder under root.
        add(upload, user, filename) {
            const id = randomUUID();
            upload.id = id;
            uploads.set(id, { ...upload, folder: path.dirname(upload.path), user, filename, used: now() });
            const entries = [...uploads].sort(oldestFirst);
            for (const [old] of entries.filter(([, item]) => item.user === user).slice(0, -perUser)) drop(old);
            let total = [...uploads.values()].reduce((sum, item) => sum + item.bytes, 0);
            for (const [old, item] of entries) {
                if (total <= maxBytes || old === id) break;
                if (!uploads.has(old)) continue;
                total -= item.bytes;
                drop(old);
            }
            return id;
        },
        // The upload if it is this user's and still kept; each use keeps it another ttl.
        use(id, user) {
            const upload = typeof id === 'string' ? uploads.get(id) : undefined;
            if (!upload || upload.user !== user || now() - upload.used > ttl) return null;
            upload.used = now();
            return upload;
        }
    };
}

module.exports = { createUploadPool };
