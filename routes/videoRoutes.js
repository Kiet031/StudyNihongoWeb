const express = require('express');
const { createListeningVideos } = require('../services/listeningVideos');

const handle = (action, cache = 'no-store') => async (req, res) => {
    res.set('Cache-Control', cache);
    try {
        res.json(await action(req));
    } catch (error) {
        if (error.status) return res.status(error.status).json({ error: error.message });
        console.error('Lỗi danh sách video:', error.code || error.message);
        res.status(500).json({ error: 'Lỗi máy chủ với danh sách video. Hãy thử lại sau.' });
    }
};

// /api/videos, open to everyone. The page gets the whole list and filters it in the browser.
function createVideoRouter(videos = createListeningVideos()) {
    const router = express.Router();
    router.get('/', handle(async () => ({ videos: await videos.list() }), 'no-cache'));
    return router;
}

// /api/admin/videos: mounted in adminRoutes.js, behind its login and admin checks.
function createVideoAdminRouter(videos = createListeningVideos()) {
    const router = express.Router();
    router.get('/', handle(async () => ({ videos: await videos.listAll(), ready: videos.ready })));
    router.get('/lookup', handle(async req => ({ video: await videos.lookup(req.query.link) })));
    router.post('/', handle(async req => ({ youtubeId: await videos.add(req.body) })));
    router.put('/:id', handle(async req => ({ id: await videos.update(req.params.id, req.body) })));
    router.delete('/:id', handle(async req => ({ id: await videos.remove(req.params.id) })));
    return router;
}

module.exports = { createVideoRouter, createVideoAdminRouter };
