const express = require('express');
const db = require('../config/db');
const { createTextToSpeech, createTtsStore } = require('../services/textToSpeech');
const { rateLimit, MINUTE } = require('../services/rateLimit');

const router = express.Router();
const tts = createTextToSpeech(createTtsStore(db), { key: process.env.AZURE_SPEECH_KEY, region: process.env.AZURE_SPEECH_REGION });

// GET /api/tts?text=... returns MP3 from Azure (cached in the database), or an error status telling the page to use Web Speech.
// The page falls back to Web Speech on any error status, so a 429 only stops one IP from using up the month's Azure quota.
router.get('/', rateLimit({ name: 'tts-ip', limit: 120, windowMs: MINUTE }), async (req, res) => {
    const site = req.get('Sec-Fetch-Site');
    if (site && site !== 'same-origin') return res.sendStatus(403);
    try {
        const result = await tts.speech(req.query.text);
        if (!result.audio) return res.set('Cache-Control', 'no-store').sendStatus(result.status);
        res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
        res.send(result.audio);
    } catch (error) {
        console.warn('[tts]', error.code || error.name);
        res.set('Cache-Control', 'no-store').sendStatus(503);
    }
});

module.exports = router;
