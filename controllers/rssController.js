const { createHash, timingSafeEqual } = require('node:crypto');
const db = require('../config/db');
const { createStore } = require('../services/readingNewsStore');
const { createReadingNews } = require('../services/readingNews');
const { MINUTE } = require('../services/readingNewsSources');
const { createListeningVideos } = require('../services/listeningVideos');

const news = createReadingNews(createStore(db), { apiKey: process.env.GNEWS_API_KEY });
const videos = createListeningVideos();

function logFailure(error) {
    console.warn('[reading-news]', error.code || error.name);
}

// The videos of "Nghe qua video" are checked by the same daily job. A failure there never fails the news.
function checkVideos() {
    return videos.refresh().catch(error => console.warn('[listening-videos]', error.code || error.message));
}

function handle(action) {
    return async (req, res) => {
        res.set('Cache-Control', 'no-store');
        try {
            await action(req, res);
        } catch (error) {
            logFailure(error);
            res.status(503).json({ success: false, error: 'catalog_unavailable' });
        }
    };
}

function permittedCron(req) {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    const digest = value => createHash('sha256').update(value).digest();
    return timingSafeEqual(digest(req.get('Authorization') || ''), digest('Bearer ' + secret));
}

function startScheduling() {
    const sync = () => news.sync().catch(logFailure);
    sync();
    setInterval(sync, 5 * MINUTE).unref();
    checkVideos();
    setInterval(checkVideos, 60 * MINUTE).unref();
}

module.exports = {
    startScheduling,
    getRSSNews: handle(async (req, res) => {
        res.json({ success: true, ...await news.list(req.query) });
    }),
    getArticle: handle(async (req, res) => {
        if (!/^[a-f0-9]{64}$/.test(req.params.id)) return res.sendStatus(404);
        const article = await news.article(req.params.id);
        if (!article) return res.sendStatus(404);
        res.json({ success: true, article });
    }),
    refresh: handle(async (_req, res) => {
        res.json({ success: true, sources: await news.sync() });
    }),
    cron: handle(async (req, res) => {
        if (!permittedCron(req)) return res.sendStatus(401);
        const checked = checkVideos();
        const sources = await news.sync().finally(() => checked);
        const failed = sources.every(source => source.state === 'unavailable');
        res.status(failed ? 502 : 200).json({ success: !failed, sources });
    }),
    discover: handle(async (req, res) => {
        const result = await news.discover(req.body || {});
        if (result.error) return res.status(result.status).json({ success: false, error: result.error });
        res.json({ success: true, items: result.items });
    })
};
