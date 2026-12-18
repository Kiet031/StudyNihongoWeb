module.exports = function authRequestOrigin(req, res, next) {
    const origin = req.get('Origin');
    const site = req.get('Sec-Fetch-Site');
    const isHttps = req.secure || (process.env.VERCEL === '1' && req.get('X-Forwarded-Proto') === 'https');
    const ownOrigin = process.env.AUTH_PUBLIC_ORIGIN || `${isHttps ? 'https' : 'http'}://${req.get('Host')}`;

    if (req.get('X-Nihongo-Session') !== '1' || (site && site !== 'same-origin')
        || (origin && origin !== ownOrigin)) {
        return res.status(403).json({ error: 'Yêu cầu xác thực phải đến từ cùng trang web.' });
    }
    res.set('Cache-Control', 'no-store');
    next();
};
