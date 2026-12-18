const express = require('express');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { createJlptImportRouter } = require('../../routes/jlptImportRoutes');

const root = path.join(__dirname, '..', '..');
const publicFolder = path.join(root, 'public');
const resources = path.join(root, 'scratch', 'jlpt-ocr-benchmark');
const filename = '20 Nichi de Goukaku N3.pdf';
const samplePath = path.join(root, 'de_thi_test', filename);
const host = '127.0.0.1';
const port = Number(process.env.JLPT_PREVIEW_PORT || 4317);
const origin = `http://${host}:${port}`;
const app = express();

app.use((req, res, next) => {
    if (req.get('Host') !== `${host}:${port}`) return res.sendStatus(403);
    if (req.path.startsWith('/api/') && ((req.get('Origin') && req.get('Origin') !== origin) ||
        ['cross-site', 'same-site'].includes(req.get('Sec-Fetch-Site')))) return res.sendStatus(403);
    res.set('X-Content-Type-Options', 'nosniff');
    next();
});

app.use('/api/jlpt-preview', createJlptImportRouter({
    python: process.env.JLPT_OCR_PYTHON || 'python',
    ocrHome: process.env.JLPT_OCR_HOME || path.join(resources, 'ndlocr-lite'),
    pythonPath: process.env.JLPT_OCR_PYTHONPATH || path.join(resources, 'deps'),
    samplePath,
    listeningAudioPath: process.env.JLPT_OCR_LISTENING_AUDIO,
    listeningPdfSha256: process.env.JLPT_OCR_LISTENING_PDF_SHA256
}));

app.get(['/', '/AdminUI/admin.html'], (_req, res) => {
    const admin = readFileSync(path.join(publicFolder, 'AdminUI', 'admin.html'), 'utf8');
    const section = admin.match(/<!-- JLPT importer: start -->([\s\S]*?)<!-- JLPT importer: end -->/)[1]
        .replace('admin-tab-content jlpt-import', 'admin-tab-content active jlpt-import');
    res.set('Cache-Control', 'no-store').type('html').send(`<!doctype html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
    <title>Nhập đề JLPT · Nihongo</title>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Lora:wght@700&family=Noto+Sans+JP:wght@400;600&display=swap">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
    <link rel="stylesheet" href="/AdminUI/admin.css">
    <link rel="stylesheet" href="/Global/nihongo.css">
    <link rel="stylesheet" href="/AdminUI/jlpt-import.css">
</head>
<body class="jlpt-preview-shell" data-jlpt-preview>
    <header class="jlpt-preview-header">
        <div class="jlpt-preview-brand"><span aria-hidden="true" lang="ja">日</span> Nihongo</div>
        <p>Bản thử cục bộ</p>
    </header>
    <main class="jlpt-preview-main">
        <div class="admin-panel-container">
            <h1 class="admin-page-title"><i class="fa-solid fa-user-shield" aria-hidden="true"></i> Trang Quản Trị Hệ Thống</h1>
            <nav class="admin-tabs" aria-label="Quản trị"><span class="admin-tab active" aria-current="page"><i class="fa-solid fa-file-import" aria-hidden="true"></i> Nhập đề JLPT</span></nav>
            ${section}
        </div>
    </main>
    <script src="/AdminUI/jlpt-answer-key.js"></script>
    <script src="/AdminUI/jlpt-compose.js"></script>
    <script src="/AdminUI/jlpt-import.js"></script>
</body>
</html>`);
});

const assets = ['/AdminUI/admin.css', '/AdminUI/jlpt-import.css', '/AdminUI/jlpt-import.js',
    '/AdminUI/jlpt-answer-key.js', '/AdminUI/jlpt-compose.js', '/Global/nihongo.css'];
app.get(assets, (req, res) => res.sendFile(req.path.slice(1), { root: publicFolder, maxAge: 0 }));

app.listen(port, host, () => console.log(`Nihongo JLPT preview: ${origin}/AdminUI/admin.html`));
