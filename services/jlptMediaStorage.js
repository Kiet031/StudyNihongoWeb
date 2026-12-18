const { createReadStream, createWriteStream, promises: fs } = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { S3Client, ListObjectsV2Command, PutObjectCommand, GetObjectCommand, DeleteObjectsCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

// Where the files of saved exams live, named <exam id>/<sha256>. Both kinds offer the same calls:
//   list(id)                  Map of digest -> bytes
//   put(id, digest, file, mimeType)   stores a local file
//   remove(id, digests)       removes these files of an exam; without digests, all of them
//   local(id, digest)         path of a readable local copy (OCR and PDF rendering need one)
//   serve(id, digest, asset)  { path } to send, or { url } to redirect to
const missing = () => Object.assign(new Error('Exam media is missing'), { status: 404 });

function diskStorage(root) {
    const filePath = (id, digest) => path.join(root, id, digest);
    return {
        async list(id) {
            const names = await fs.readdir(path.join(root, id)).catch(error => {
                if (error.code !== 'ENOENT') throw error;
                return [];
            });
            const files = await Promise.all(names.map(async name => [name, await fs.stat(filePath(id, name))]));
            return new Map(files.filter(([, stat]) => stat.isFile()).map(([name, stat]) => [name, stat.size]));
        },
        async put(id, digest, file) {
            await fs.mkdir(path.join(root, id), { recursive: true });
            await fs.rename(file, filePath(id, digest));
        },
        async remove(id, digests) {
            if (digests) for (const digest of digests) await fs.unlink(filePath(id, digest));
            else await fs.rm(path.join(root, id), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
        },
        local: async (id, digest) => filePath(id, digest),
        serve: async (id, digest) => ({ path: filePath(id, digest) })
    };
}

const R2_KEYS = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];

// The R2 settings in env, or null when there are none. A partial set is an error: falling back to disk would split the media.
// Objects are kept under the database name, so deleting an exam in one database leaves another database's copy alone.
function r2Settings(env = process.env) {
    const absent = R2_KEYS.filter(key => !env[key]);
    if (absent.length === R2_KEYS.length) return null;
    if (absent.length) throw new Error(`Thiếu cấu hình R2: ${absent.join(', ')}`);
    if (!env.MYSQL_DBNAME) throw new Error('Thiếu MYSQL_DBNAME để đặt thư mục trên R2.');
    return { bucket: env.R2_BUCKET, prefix: env.MYSQL_DBNAME, client: new S3Client({
        region: 'auto', endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY }
    }) };
}

function r2Storage({ client, bucket, prefix, cache, sign = getSignedUrl }) {
    const folder = id => `${prefix}/${id}/`;
    async function list(id) {
        const files = new Map();
        let ContinuationToken;
        do {
            const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: folder(id), ContinuationToken }));
            for (const item of page.Contents ?? []) files.set(item.Key.slice(folder(id).length), item.Size);
            ContinuationToken = page.NextContinuationToken;
        } while (ContinuationToken);
        return files;
    }
    return {
        list,
        async put(id, digest, file, mimeType) {
            await client.send(new PutObjectCommand({ Bucket: bucket, Key: folder(id) + digest, ContentType: mimeType,
                Body: createReadStream(file), ContentLength: (await fs.stat(file)).size }));
        },
        async remove(id, digests) {
            const names = digests ?? [...(await list(id)).keys()];
            for (let start = 0; start < names.length; start += 1000) {
                const { Errors } = await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Quiet: true,
                    Objects: names.slice(start, start + 1000).map(name => ({ Key: folder(id) + name })) } }));
                if (Errors?.length) throw Object.assign(new Error('R2 kept some files'), { code: Errors[0].Code });
            }
        },
        // Files are named by their content, so a cached copy is never stale.
        // shortcut: the cache is never trimmed; it only holds sources that were rescanned or previewed on this machine.
        async local(id, digest) {
            const file = path.join(cache, digest);
            if (await fs.stat(file).catch(() => null)) return file;
            await fs.mkdir(cache, { recursive: true });
            const partial = `${file}.${randomUUID()}`;
            try {
                const { Body } = await client.send(new GetObjectCommand({ Bucket: bucket, Key: folder(id) + digest }));
                await pipeline(Body, createWriteStream(partial));
                await fs.rename(partial, file);
            } catch (error) {
                await fs.rm(partial, { force: true });
                throw error.name === 'NoSuchKey' ? missing() : error;
            }
            return file;
        },
        // A signed link: the bucket need not be public, and the file skips Vercel's response size limit.
        // Six hours outlasts a listening part that is paused and resumed.
        async serve(id, digest, { mimeType, filename }) {
            return { url: await sign(client, new GetObjectCommand({ Bucket: bucket, Key: folder(id) + digest,
                ResponseContentType: mimeType, ResponseContentDisposition: filename &&
                    `attachment; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16)}`)}`
            }), { expiresIn: 6 * 60 * 60 }) };
        }
    };
}

module.exports = { diskStorage, r2Storage, r2Settings };
