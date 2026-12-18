const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const test = require('node:test');
const sharp = require('sharp');
const { OAuth2Client } = require('google-auth-library');
const authRequestOrigin = require('../middleware/authRequestOrigin');
const { verifyDeletionProof } = require('../services/accountDeletionAuth');
const { encodeAvatar } = require('../services/avatarImages');

test('session-cookie routes require an explicit same-origin request', (t) => {
    const previous = process.env.AUTH_PUBLIC_ORIGIN;
    process.env.AUTH_PUBLIC_ORIGIN = 'https://study.example.test';
    t.after(() => {
        if (previous === undefined) delete process.env.AUTH_PUBLIC_ORIGIN;
        else process.env.AUTH_PUBLIC_ORIGIN = previous;
    });

    function request(headers) {
        const result = { status: 200 };
        authRequestOrigin({ get: (name) => headers[name] }, {
            status(code) { result.status = code; return this; },
            json() {},
            set(name, value) { result[name] = value; }
        }, () => { result.allowed = true; });
        return result;
    }

    const valid = { Origin: 'https://study.example.test', 'Sec-Fetch-Site': 'same-origin', 'X-Nihongo-Session': '1' };
    assert.equal(request(valid).allowed, true);
    assert.equal(request(valid)['Cache-Control'], 'no-store');
    assert.equal(request({ ...valid, Origin: 'https://other.example.test' }).status, 403);
    assert.equal(request({ ...valid, 'Sec-Fetch-Site': 'same-site' }).status, 403);
    assert.equal(request({ ...valid, 'X-Nihongo-Session': undefined }).status, 403);
});

test('Google proof must be fresh and match both actor and deletion target, then is consumed', async () => {
    const nonce = randomBytes(32).toString('base64url');
    const actor = { id: 7, sid: '11111111-1111-4111-8111-111111111111' };
    const linkedAccount = { google_id: 'confirmed-google-sub' };
    let session = {
        delete_nonce_hash: createHash('sha256').update(nonce).digest(),
        delete_nonce_expires_at_ms: Date.now() + 60_000,
        delete_target_id: 8,
        expires_at_ms: Date.now() + 60_000
    };
    const connection = {
        async execute(sql, args) {
            if (sql.startsWith('SELECT')) {
                assert.deepEqual(args, [actor.sid, actor.id]);
                return [[session]];
            }
            assert.match(sql, /delete_nonce_hash = NULL/);
            assert.deepEqual(args, [actor.sid]);
            session = { ...session, delete_nonce_hash: null };
            return [{ affectedRows: 1 }];
        }
    };
    const identity = { sub: linkedAccount.google_id, nonce };
    const verify = (target, proof = identity) => verifyDeletionProof(connection, linkedAccount, actor, target, { identity: proof });
    assert.equal(await verify(9), 403);
    assert.equal(await verify(8, { ...identity, sub: 'another-google-sub' }), 403);
    assert.equal(await verify(8, { sub: identity.sub }), 403);
    assert.equal(await verify(8), 200);
    assert.equal(await verify(8), 403);
    session = null;
    assert.equal(await verify(8), 401);
});

test('avatar uploads decode the claimed raster format and re-encode to a bounded WebP', async () => {
    const image = await sharp({ create: { width: 800, height: 400, channels: 3, background: '#6246a7' } }).png().toBuffer();
    const base64 = image.toString('base64');
    assert.equal(await encodeAvatar('data:image/jpeg;base64,' + base64), null);
    assert.equal(await encodeAvatar('data:image/svg+xml;base64,' + base64), null);
    const avatar = await encodeAvatar('data:image/png;base64,' + base64);
    const { format, width, height } = await sharp(avatar).metadata();
    assert.deepEqual({ format, width, height }, { format: 'webp', width: 512, height: 256 });
});

test('Google sign-in reports a session storage failure separately from an invalid credential', async (t) => {
    const databasePath = require.resolve('../config/db');
    const controllerPath = require.resolve('../controllers/authController');
    const database = {
        async query() { return [[{ id: 7, google_id: 'fixture-google-id' }]]; },
        async getConnection() { throw Object.assign(new Error('Missing session table'), { code: 'ER_NO_SUCH_TABLE' }); }
    };
    require.cache[databasePath] = { exports: database };
    t.after(() => {
        delete require.cache[controllerPath];
        delete require.cache[databasePath];
    });
    const { googleLogin } = require(controllerPath);
    t.mock.method(console, 'error', () => {});
    const verify = t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({
        getPayload: () => ({ sub: 'fixture-google-id', email: 'fixture@example.test' })
    }));

    async function signIn() {
        const response = {
            status(code) { this.statusCode = code; return this; },
            json(data) { this.data = data; }
        };
        await googleLogin({ body: { credential: 'fixture' } }, response);
        return response;
    }

    const missingStorage = await signIn();
    assert.equal(missingStorage.statusCode, 503);
    assert.match(missingStorage.data.error, /tạo phiên đăng nhập/);

    verify.mock.mockImplementation(async () => { throw new Error('Invalid credential'); });
    const rejectedCredential = await signIn();
    assert.equal(rejectedCredential.statusCode, 401);
    assert.match(rejectedCredential.data.error, /Xác thực Google/);
});
