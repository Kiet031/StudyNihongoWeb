const assert = require('node:assert/strict');
const test = require('node:test');
const { FEEDS, parseFeed, parseGNews, digitalBody, mextBody, easyBody, download } = require('../services/readingNewsSources');
const { createReadingNews, discoveryQuery } = require('../services/readingNews');
const { readFilters, matchTerms } = require('../services/readingNewsStore');

const now = Date.parse('2026-11-24T06:00:00Z');
const digitalUrl = 'https://www.digital.go.jp/press/58c00de5-c13a-4fd9-8df9-e4b5ea345ba1';
const rss = body => '<rss><channel>' + body + '</channel></rss>';

test('reads the full NHK RSS story, preserves ruby and media, and keeps a separate original link', () => {
    const xml = rss('<item><title>台風と学校</title><link>/story/123/?utm_source=test</link><guid>story:123</guid>' +
        '<pubDate>Tue, 24 Nov 2026 11:00:00 +0900</pubDate><description><![CDATA[' +
        '<img src="/media/a.jpg"><audio src="/media/a.mp3"></audio><p><ruby>学校<rt>がっこう</rt></ruby>へ行きます。</p>' +
        '<p>二番目の段落です。</p><p> </p><a href="https://news.web.nhk/news/easy/123.html">原文</a>' +
        ']]></description></item>');
    const [article] = parseFeed(xml, FEEDS[0], now);
    assert.equal(article.title, '台風と学校');
    assert.equal(article.url, 'https://nhkeasier.com/story/123/');
    assert.equal(article.originUrl, 'https://news.web.nhk/news/easy/123.html');
    assert.equal(article.audioUrl, 'https://nhkeasier.com/media/a.mp3');
    assert.equal(article.summary, '学校へ行きます。');
    assert.equal(article.excerptHtml, '<p><ruby>学校<rt>がっこう</rt></ruby>へ行きます。</p><p>二番目の段落です。</p>');
    assert.deepEqual(article.topics, ['weather', 'education']);
    assert.equal(article.publishedAt, '2026-11-24T02:00:00.000Z');
});

test('NHK Easier body keeps only paragraphs, ruby, rt, rp and br', () => {
    const body = easyBody('<main><article><h3>見出し</h3><p onclick="evil()"><ruby class="x">雨<rp>(</rp><rt onmouseover="evil()">あめ</rt><rp>)</rp></ruby>' +
        '<script>evil()</script><img src="https://nhkeasier.com/media/a.jpg" onerror="evil()"><a href="javascript:alert(1)">リンク</a>' +
        '<b style="color:red">です</b><br>&lt;img src=x onerror=evil()&gt;</p><audio src="/media/a.mp3"></audio></article></main>', 'main article');
    assert.equal(body, '<p><ruby>雨<rp>(</rp><rt>あめ</rt><rp>)</rp></ruby>リンクです<br>&lt;img src=x onerror=evil()&gt;</p>');
    assert.equal(easyBody('<p>' + 'あ'.repeat(25000) + '</p>', 'body'), '');
    assert.equal(easyBody('<p>二つの</p>', 'main article'), '');
});

test('NHK Easier rows without the full text fetch the story once and fall back to the excerpt', async () => {
    const row = { id: 'a', feed: 'nhk-easy', url: 'https://nhkeasier.com/story/9/', publisher: 'NHK Easier', imageUrl: '',
        excerptHtml: '<p>一つ目</p>', readerHtml: null, readerCheckedAt: null };
    const saved = [];
    const requests = [];
    let upstream = async () => new Response('<main><article><p>一つ目</p><p>二つ目</p></article></main>');
    const service = createReadingNews({
        getArticle: async () => ({ ...row }),
        claimReader: async () => true,
        saveReader: async (id, checkedAt, html) => {
            saved.push(html);
            Object.assign(row, { readerHtml: html, readerCheckedAt: checkedAt });
        }
    }, { clock: () => now, fetcher: async (url, init) => { requests.push([String(url), init.redirect]); return upstream(); } });

    const first = await service.article('a');
    assert.equal(first.body, '<p>一つ目</p><p>二つ目</p>');
    assert.equal(first.fullText, true);
    assert.equal(first.license, null);
    assert.equal((await service.article('a')).body, first.body);
    assert.deepEqual(requests, [['https://nhkeasier.com/story/9/', 'error']]);
    assert.equal(saved.length, 1);

    Object.assign(row, { readerHtml: null, readerCheckedAt: null });
    upstream = async () => { throw new Error('timeout'); };
    const fallback = await service.article('a');
    assert.deepEqual([fallback.body, fallback.fullText], ['<p>一つ目</p>', false]);

    Object.assign(row, { excerptHtml: '<p>一つ目</p><p>二つ目</p>', readerHtml: null, readerCheckedAt: null });
    requests.length = 0;
    assert.equal((await service.article('a')).fullText, true);
    assert.equal(requests.length, 0);
});

test('keeps publisher and original date from GNews and does not expose its full text', () => {
    const articles = parseGNews({ articles: [
        { title: '台風情報', description: '新しい台風', content: 'entire content', url: 'https://example.jp/news?utm_campaign=foo#top',
            publishedAt: 'invalid', source: { name: 'Example' } },
        { title: 'unsafe', url: 'javascript:alert(1)' }
    ] }, now);
    assert.equal(articles.length, 1);
    assert.deepEqual([articles[0].publisher, articles[0].url, articles[0].publishedAt], ['Example', 'https://example.jp/news', null]);
    assert.equal(articles[0].readerCandidate, false);
    assert.doesNotMatch(JSON.stringify(articles), /entire content/);
});

test('Digital Agency reader uses the article text, strips executable markup and respects reuse flags', () => {
    const imagePath = '/assets/contents/node/basic_page/field_ref_images/58c00de5-c13a-4fd9-8df9-e4b5ea345ba1/preview.jpg';
    const body = '<main><article class="article"><h1>見出し</h1><p>' + '今日の話です。'.repeat(11) +
        '<a href="javascript:alert(1)" onclick="evil()">リンク</a><a href="/news">お知らせ</a></p><figure>画像</figure>' +
        '<figure><img alt="会談の写真" src="' + imagePath + '" onerror="evil()"><figcaption>会談の様子</figcaption></figure>' +
        '<img src="https://example.jp/tracking.png"><script>evil()</script><iframe src="https://example.jp"></iframe></article></main>';
    const output = digitalBody(body, digitalUrl);
    assert.match(output, /今日の話/);
    assert.match(output, /https:\/\/www\.digital\.go\.jp\/news/);
    assert.match(output, /<img src="https:\/\/www\.digital\.go\.jp\/assets\/[^"]+preview\.jpg" alt="会談の写真"/);
    assert.match(output, /<figcaption>会談の様子<\/figcaption>/);
    assert.doesNotMatch(output, /見出し|画像|javascript|onclick|onerror|evil\(|iframe|tracking\.png/);
    assert.equal(digitalBody(body, digitalUrl.replace('www.digital.go.jp', 'example.jp')), '');
    assert.equal(digitalBody(body.replace('リンク', '転載禁止'), digitalUrl), '');
});

const mextFeed = FEEDS.find(feed => feed.id === 'mext');
const mextUrl = 'https://www.mext.go.jp/b_menu/houdou/mext_01707.html';
const mextPage = body => '<html><head><title>募集：文部科学省</title></head><body><div id="breadCrumbs"><a href="/">トップ</a></div>' +
    '<div id="contentsMain"><h1>募集について</h1>' + body + '</div><div id="footer">ページの先頭に戻る</div></body></html>';
const longText = '宇宙飛行士の募集を行うこととし、応募される皆様の準備期間も考慮して予告します。'.repeat(8);

test('reads MEXT RDF items, keeps press releases and minister conferences only', () => {
    const rdf = '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
        '<channel rdf:about="https://www.mext.go.jp/b_menu/news/"><title>新着情報</title></channel>' +
        '<item><title>宇宙飛行士候補者の募集</title><link>' + mextUrl + '</link><dc:date>2026-11-24T09:00:00+09:00</dc:date></item>' +
        '<item><title>会見録</title><link>https://www.mext.go.jp/b_menu/daijin/detail/mext_00755.html</link><dc:date>2026-11-24T10:00:00+09:00</dc:date></item>' +
        '<item><title>検討会を開催します</title><link>https://www.mext.go.jp/b_menu/shingi/chousa/kaisai/mext_00001.html</link></item>' +
        '<item><title>外部</title><link>https://example.jp/b_menu/houdou/a.html</link></item></rdf:RDF>';
    const articles = parseFeed(rdf, mextFeed, now);
    assert.deepEqual(articles.map(article => article.title), ['宇宙飛行士候補者の募集', '会見録']);
    assert.deepEqual([articles[0].publisher, articles[0].level, articles[0].readerCandidate], ['文部科学省', 'N3-N1', true]);
    assert.equal(articles[0].publishedAt, '2026-11-24T00:00:00.000Z');
});

test('MEXT reader extracts the article with Readability, keeps MEXT content images and strips the rest', async () => {
    const body = await mextBody(mextPage('<p onclick="evil()">' + longText + '<a href="javascript:alert(1)">リンク</a><a href="/b_menu/a.htm">資料</a></p>' +
        '<p><img src="/content/photo.jpg" alt="会見" onerror="evil()"><img src="/common/img/icon.gif" alt="PDF">' +
        '<img src="https://example.jp/track.png"></p><script>evil()</script><iframe src="https://example.jp"></iframe>'), mextUrl);
    assert.match(body, /宇宙飛行士の募集/);
    assert.match(body, /<img src="https:\/\/www\.mext\.go\.jp\/content\/photo\.jpg" alt="会見"/);
    assert.match(body, /href="https:\/\/www\.mext\.go\.jp\/b_menu\/a\.htm"/);
    assert.doesNotMatch(body, /onclick|onerror|javascript|evil\(|iframe|icon\.gif|track\.png|トップ|ページの先頭/);
    assert.equal(await mextBody(mextPage('<p>' + longText + '</p>'), 'https://example.jp/b_menu/houdou/mext_01707.html'), '');
    assert.equal(await mextBody(mextPage('<p>' + longText + '無断転載を禁じます</p>'), mextUrl), '');
    assert.equal(await mextBody(mextPage('<p>短い</p>'), mextUrl), '');
    const conference = 'https://www.mext.go.jp/b_menu/daijin/detail/mext_00755.html';
    assert.equal(await mextBody(mextPage('<h2>キーワード</h2><p>' + longText + '</p>'), conference), '');
    assert.match(await mextBody(mextPage('<p>大臣）' + longText + '</p><p>記者）質問です。</p>'), conference), /大臣）/);
});

test('MEXT articles open with the full text, cover and license, cached for later visits', async () => {
    const row = { id: 'm', feed: 'mext', url: mextUrl, publisher: '文部科学省', imageUrl: '', excerptHtml: '', readerHtml: null, readerCheckedAt: null };
    let requests = 0;
    const service = createReadingNews({
        getArticle: async () => ({ ...row }),
        claimReader: async () => true,
        saveReader: async (_id, checkedAt, html) => Object.assign(row, { readerHtml: html, readerCheckedAt: checkedAt })
    }, { clock: () => now, fetcher: async () => {
        requests++;
        return new Response(mextPage('<p>' + longText + '</p><p><img src="/content/photo.jpg" alt="会見"></p>'));
    } });
    const article = await service.article('m');
    assert.equal(article.fullText, true);
    assert.equal(article.imageUrl, 'https://www.mext.go.jp/content/photo.jpg');
    assert.equal(article.license, 'https://www.mext.go.jp/b_menu/1351168.htm');
    assert.match(article.licenseName, /MEXT/);
    assert.equal((await service.article('m')).body, article.body);
    assert.equal(requests, 1);
});

test('normalizes Vietnamese topic searches and treats SQL wildcard characters literally', () => {
    const filters = readFilters({ q: '  THỜI   TIẾT  ', days: '7', sort: 'relevance', source: 'bad', page: '0' });
    assert.equal(filters.terms[0], '天気');
    assert.equal(filters.days, 7);
    assert.equal(filters.page, 1);
    assert.equal(filters.source, '');
    assert.deepEqual(matchTerms(['%_!']).params, ['%!%!_!!%']);
    assert.match(discoveryQuery(readFilters({ topic: 'weather' })), /"天気" OR "気象"/);
});

test('rejects unexpected redirects and bounds the upstream response', async () => {
    let options;
    await assert.rejects(download(digitalUrl, { maxBytes: 4, fetcher: async (_url, init) => {
        options = init;
        return new Response('longer than four bytes');
    } }), /too large/);
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
});

test('coalesces parallel sync work, leaves prior data on errors and honors 304', async () => {
    const failures = [];
    const saved = [];
    let requests = 0;
    const service = createReadingNews({
        claimFeed: async () => ({ etag: 'previous' }),
        saveFeed: async (feed, _lease, items, _now, result) => saved.push([feed, items.length, result.etag]),
        failFeed: async feed => failures.push(feed),
        prune: async () => {}
    }, {
        clock: () => now, report: () => {},
        fetcher: async (url, { headers }) => {
            requests++;
            assert.equal(headers['If-None-Match'], 'previous');
            return String(url).includes('nhkeasier') ? new Response(null, { status: 304 }) : new Response(null, { status: 503 });
        }
    });
    const [first, second] = await Promise.all([service.sync(), service.sync()]);
    assert.deepEqual(first, second);
    assert.equal(requests, 4);
    assert.deepEqual(saved, [['nhk-easy', 0, 'previous']]);
    assert.deepEqual(failures.sort(), ['digital-agency', 'mext', 'nhk-one']);
});

test('GNews discoveries open in the reader after the search cache expires and reuse cached queries', async () => {
    const cache = new Map();
    const saved = new Map();
    let upstreamCalls = 0;
    const service = createReadingNews({
        cachedSearch: async key => cache.get(key),
        cacheSearch: async (key, items) => cache.set(key, items),
        saveDiscovery: async items => items.forEach(item => saved.set(item.id, item)),
        getArticle: async id => saved.get(id),
        claimSearch: async () => !upstreamCalls
    }, {
        apiKey: 'local-test-key', clock: () => now,
        fetcher: async url => {
            upstreamCalls++;
            assert.equal(url.pathname, '/api/v4/search');
            assert.match(url.searchParams.get('q'), /"天気"/);
            return Response.json({ articles: [{ title: '天気', description: '天気のお知らせ', url: 'https://example.jp/news', image: 'https://example.jp/weather.jpg' }] });
        }
    });
    const first = await service.discover({ q: 'thời tiết' });
    assert.equal(first.items.length, 1);
    assert.deepEqual(await service.discover({ q: 'thời tiết' }), first);
    assert.deepEqual(await service.discover({ q: '学校' }), { error: 'rate_limit', status: 429 });
    assert.equal(upstreamCalls, 1);
    cache.clear();
    const reader = await service.article(first.items[0].id);
    assert.equal(reader.summary, '天気のお知らせ');
    assert.equal(reader.imageUrl, 'https://example.jp/weather.jpg');
    assert.equal(reader.fullText, false);
});
