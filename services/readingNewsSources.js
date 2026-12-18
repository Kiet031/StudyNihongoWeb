const { createHash } = require('node:crypto');
const cheerio = require('cheerio');
const { Readability } = require('@mozilla/readability');

const DAY = 86400000;
const MINUTE = 60000;
const TOPICS = [
    { id: 'weather', label: 'Thời tiết', alias: ['thời tiết', 'dự báo thời tiết', 'thoi tiet'], words: ['天気', '気象', '台風', '大雨', '大雪', '地震', '防災'] },
    { id: 'nation', label: 'Xã hội', alias: ['xã hội', 'xa hoi'], words: ['社会', '暮らし', '地域', '自治体', '国会', '選挙', '警察'] },
    { id: 'world', label: 'Thế giới', alias: ['thế giới', 'the gioi', 'quốc tế'], words: ['国際', '海外', '世界', '外交', '会談', '米国'] },
    { id: 'business', label: 'Kinh tế', alias: ['kinh tế', 'kinh doanh', 'kinh te'], words: ['経済', '企業', '株価', '円相場', '市場', '物価', '金融'] },
    { id: 'technology', label: 'Công nghệ', alias: ['công nghệ', 'cong nghe', 'trí tuệ nhân tạo'], words: ['技術', 'デジタル', '生成AI', '人工知能', 'システム', 'IT', 'AI'] },
    { id: 'education', label: 'Giáo dục', alias: ['giáo dục', 'giao duc', 'trường học'], words: ['教育', '学生', '学校', '大学', '学習', '入試'] },
    { id: 'culture', label: 'Văn hóa', alias: ['văn hóa', 'van hoa', 'giải trí'], words: ['文化', '映画', '音楽', '祭り', '芸能', '観光', 'アニメ'] },
    { id: 'sports', label: 'Thể thao', alias: ['thể thao', 'the thao'], words: ['スポーツ', '野球', 'サッカー', '五輪', '相撲', '大リーグ', '優勝'] },
    { id: 'health', label: 'Sức khỏe', alias: ['sức khỏe', 'suc khoe', 'y tế'], words: ['健康', '医療', '病院', '感染', 'ワクチン', '厚生労働'] }
];
const FEEDS = [
    { id: 'nhk-easy', publisher: 'NHK Easier', level: 'N5-N4', url: 'https://nhkeasier.com/feed/' },
    { id: 'nhk-one', publisher: 'NHK ONE', level: 'N3-N1', url: 'https://news.web.nhk/n-data/conf/na/rss/cat0.xml' },
    { id: 'digital-agency', publisher: 'Digital Agency Japan', level: 'N3-N1', url: 'https://www.digital.go.jp/rss/news.xml' },
    { id: 'mext', publisher: '文部科学省', level: 'N3-N1', url: 'https://www.mext.go.jp/b_menu/news/index.rdf' },
    { id: 'gnews', publisher: 'GNews', level: 'N3-N1' }
];
const READER_TAGS = new Set('p h2 h3 h4 h5 h6 br strong b em i ruby rt rp ul ol li blockquote table caption thead tbody tfoot tr th td dl dt dd a figure figcaption img'.split(' '));
const EASY_TAGS = new Set(['ruby', 'rt', 'rp', 'br']);
const NO_REUSE = /無断転載|転載禁止|著作権は.{0,40}に帰属|all rights reserved/i;
const hash = value => createHash('sha256').update(value).digest('hex');
const normalize = value => (typeof value === 'string' ? value : '').normalize('NFKC').trim().replace(/\s+/g, ' ');
const folded = value => normalize(value).toLowerCase();
const iso = stamp => stamp == null ? null : new Date(Number(stamp)).toISOString();

function urlFor(value, base) {
    if (!value || typeof value !== 'string') return null;
    try {
        const url = new URL(value, base);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) return null;
        return url;
    } catch {
        return null;
    }
}

function canonicalUrl(value, base) {
    const url = urlFor(value, base);
    if (!url) return '';
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
        if (/^(utm_.+|fbclid|gclid|cmpid|guccounter)$/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
}

function cleanText(html) {
    const $ = cheerio.load(String(html || ''), {}, false);
    $('script, style, template, noscript, rt, rp, svg, math').remove();
    return $.root().text().trim().replace(/\s+/g, ' ');
}

function digitalImage(value, base) {
    const url = urlFor(value, base);
    return url?.origin === 'https://www.digital.go.jp' &&
        /^\/assets\/contents\/(?:styles\/body\/public\/)?node\/basic_page\/field_ref_images\/[^?#]+\.(?:jpe?g|png|webp|avif)$/i.test(url.pathname)
        ? url.href : '';
}

function sanitizedFragment($, selection, base, keepImages = false, tags = READER_TAGS, imageFor = digitalImage) {
    selection.find('script, style, iframe, object, embed, form, svg, math, template, noscript, audio, video, nav, header, footer, button').remove();
    if (!keepImages) selection.find('figure, img').remove();
    selection.find('*').toArray().reverse().forEach(node => {
        const element = $(node);
        if (!tags.has(node.name)) {
            element.replaceWith(element.contents());
            return;
        }
        const link = node.name === 'a' && urlFor(element.attr('href'), base);
        const image = node.name === 'img' && imageFor(element.attr('src'), base);
        const alt = image && normalize(element.attr('alt')).slice(0, 300);
        if (node.name === 'img' && !image) {
            element.remove();
            return;
        }
        const spans = ['td', 'th'].includes(node.name)
            ? ['colspan', 'rowspan'].map(attr => [attr, element.attr(attr)]) : [];
        for (const attr of Object.keys(node.attribs)) element.removeAttr(attr);
        if (link) element.attr({ href: link.href, target: '_blank', rel: 'noopener noreferrer' });
        if (image) element.attr({ src: image, alt: alt || '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
        for (const [attr, value] of spans) {
            if (/^[1-9]\d?$/.test(value || '')) element.attr(attr, value);
        }
    });
    selection.find('figure').each((_, figure) => {
        if (!$(figure).find('img').length) $(figure).remove();
    });
    return (selection.html() || '').replace(/<!--[\s\S]*?-->/g, '').trim();
}

function isDigitalArticle(value) {
    const url = urlFor(value);
    return Boolean(url && url.origin === 'https://www.digital.go.jp' && !url.search &&
        /^\/(?:press|news|speech|policies|resources|councils)(?:\/[a-z0-9_-]+)+\/?$/i.test(url.pathname));
}

function digitalBody(html, url) {
    if (!isDigitalArticle(url)) return '';
    const $ = cheerio.load(html);
    const article = $('main > article.article');
    if (article.length !== 1 || !article.children('h1').length) return '';
    if (NO_REUSE.test(article.text())) return '';
    article.children('h1, .article__date, .article__meta').remove();
    article.find('img[srcset]').each((_, element) => {
        const image = $(element);
        const preview = digitalImage(image.attr('srcset').trim().split(/\s/)[0], url);
        if (preview) image.attr('src', preview);
    });
    const body = sanitizedFragment($, article, url, true);
    return body.length <= 180000 && cleanText(body).length >= 55 ? body : '';
}

function isEasyStory(value) {
    const url = urlFor(value);
    return Boolean(url && url.origin === 'https://nhkeasier.com' && /^\/story\/\d+\/?$/.test(url.pathname));
}

// Paragraphs of an NHK Easier story: only text, ruby, rt, rp and br survive.
function easyBody(html, scope) {
    const $ = cheerio.load(html);
    const root = $(scope);
    if (root.length !== 1) return '';
    const body = root.find('p').toArray().map(node => sanitizedFragment($, $(node), null, false, EASY_TAGS))
        .filter(cleanText).map(paragraph => '<p>' + paragraph + '</p>').join('');
    return Buffer.byteLength(body) <= 60000 ? body : ''; // excerpt_html is a 64 KB TEXT column
}

const easyFull = html => (String(html || '').match(/<p>/g) || []).length > 1;

function isMextArticle(value) {
    const url = urlFor(value);
    return Boolean(url && url.origin === 'https://www.mext.go.jp' && !url.search &&
        /^\/b_menu\/(?:houdou|daijin\/detail)\/[\w/-]+\.html?$/.test(url.pathname));
}

function mextImage(value, base) {
    const url = urlFor(value, base);
    return url?.origin === 'https://www.mext.go.jp' && /^\/content\/[^?#]+\.(?:jpe?g|png|gif|webp)$/i.test(url.pathname) ? url.href : '';
}

// Readability finds the article; sanitizedFragment keeps only reader tags and MEXT content images.
// linkedom is loaded with import(): its CommonJS build requires the ES-only css-select, which crashes the Vercel function at startup.
async function mextBody(html, url) {
    if (!isMextArticle(url)) return '';
    const { parseHTML } = await import('linkedom');
    const { document } = parseHTML(html);
    const article = new Readability(document).parse();
    // Minister press-conference pages go up before their transcript, whose turns start with "大臣）": a stub is not ready.
    const stub = url.includes('/daijin/') && !article?.textContent.includes('大臣）');
    if (!article || stub || cleanText(article.content).length < 300 || NO_REUSE.test(article.textContent)) return '';
    const $ = cheerio.load(article.content, {}, false);
    const body = sanitizedFragment($, $.root(), url, true, READER_TAGS, mextImage);
    return body.length <= 180000 ? body : '';
}

// Sources whose terms allow showing the full text with attribution.
const LICENSED = {
    'digital-agency': { accepts: isDigitalArticle, body: digitalBody,
        license: 'https://www.digital.go.jp/en/resources/open_data/public_data_license_v1.0', licenseName: 'PDL 1.0' },
    mext: { accepts: isMextArticle, body: mextBody,
        license: 'https://www.mext.go.jp/b_menu/1351168.htm', licenseName: 'điều khoản sử dụng của MEXT (tương thích CC BY 4.0)' }
};

// Reader bodies are sanitized, so their images were already checked against the source's domain.
function readerCover(body) {
    return cheerio.load(body, {}, false)('img').first().attr('src') || '';
}

function topicWords(query) {
    const words = folded(query);
    return TOPICS.find(topic => topic.alias.some(alias => folded(alias) === words))?.words ?? [normalize(query)];
}

function topicsFor(title, summary) {
    const value = folded(title + ' ' + summary);
    return TOPICS.filter(topic => topic.words.some(word => /^[A-Z]{2}$/.test(word)
        ? new RegExp('(?:^|[^a-z0-9])' + word + '(?:$|[^a-z0-9])', 'i').test(value)
        : value.includes(folded(word)))).map(topic => topic.id);
}

function articleFrom(fields, now) {
    const url = canonicalUrl(fields.url, fields.base);
    const title = cleanText(fields.title).slice(0, 500);
    if (!url || !title) return null;
    const parsedDate = Date.parse(fields.published);
    const date = Number.isFinite(parsedDate) && parsedDate > 0 && parsedDate <= now + DAY ? parsedDate : null;
    const summary = cleanText(fields.summary).slice(0, 350);
    const publisher = normalize(fields.publisher).slice(0, 160) || new URL(url).hostname;
    return {
        id: hash(url),
        guid: normalize(fields.guid).slice(0, 200),
        feed: fields.feed, publisher, publisherKey: hash(folded(publisher)),
        title, summary, url, level: fields.level, topics: topicsFor(title, summary),
        originUrl: canonicalUrl(fields.originUrl, url) || url,
        imageUrl: urlFor(fields.imageUrl, url)?.href || '',
        audioUrl: urlFor(fields.audioUrl, url)?.href || '',
        excerptHtml: fields.excerptHtml || '',
        readerCandidate: Boolean(LICENSED[fields.feed]?.accepts(url)),
        publishedAt: iso(date)
    };
}

function parseFeed(xml, feed, now = Date.now()) {
    const $ = cheerio.load(xml, { xml: true });
    // RSS 2.0 nests items in <channel>; RSS 1.0 (RDF, used by MEXT) places them beside it.
    if (!$('rss > channel, rdf\\:RDF > channel').length) throw new Error('Invalid RSS document');
    return $('rss > channel > item, rdf\\:RDF > item').slice(0, 70).map((_, item) => {
        const entry = $(item);
        const field = tag => entry.children(tag).first().text().trim();
        const description = field('description');
        const fields = {
            feed: feed.id, base: feed.url, level: feed.level, publisher: feed.publisher,
            title: field('title'), summary: description, published: field('pubDate') || field('dc\\:date'),
            url: field('link'), guid: field('guid')
        };
        if (feed.id === 'mext' && !isMextArticle(urlFor(fields.url, feed.url)?.href)) return null;
        if (feed.id === 'nhk-one') {
            const preview = entry.children('media\\:thumbnail').first().attr('url');
            const image = urlFor(preview, feed.url);
            if (image && (image.hostname === 'news.web.nhk' || image.hostname.endsWith('.nhk.or.jp'))) fields.imageUrl = image.href;
        }
        if (feed.id === 'nhk-easy') {
            const storyUrl = urlFor(fields.url, feed.url);
            if (!isEasyStory(storyUrl?.href)) return null;
            const content = cheerio.load(description);
            const official = content('a[href]').toArray().map(link => urlFor(content(link).attr('href')))
                .find(url => url && ['www3.nhk.or.jp', 'www.nhk.or.jp', 'news.web.nhk'].includes(url.hostname) &&
                    /\/(?:news\/easy|news-easy)\//.test(url.pathname));
            const media = value => {
                const url = urlFor(value, storyUrl);
                return url?.origin === 'https://nhkeasier.com' && url.pathname.startsWith('/media/') ? url.href : '';
            };
            Object.assign(fields, {
                originUrl: official?.href,
                imageUrl: media(content('img').first().attr('src')),
                audioUrl: media(entry.children('enclosure[type^="audio/"]').first().attr('url') || content('audio').first().attr('src')),
                summary: cleanText(content('p').first().html()) || cleanText(description),
                excerptHtml: easyBody(description, 'body')
            });
        }
        return articleFrom(fields, now);
    }).get().filter(Boolean);
}

function parseGNews(payload, now = Date.now()) {
    if (!Array.isArray(payload?.articles)) throw new Error('Invalid GNews response');
    return payload.articles.slice(0, 10).map(item => articleFrom({
        feed: 'gnews', level: 'N3-N1', title: item.title, summary: item.description,
        url: item.url, publisher: item.source?.name, imageUrl: item.image, published: item.publishedAt
    }, now)).filter(Boolean);
}

async function download(url, { headers, maxBytes = 1500000, timeout = 6500, fetcher = fetch } = {}) {
    const response = await fetcher(url, { headers, redirect: 'error', signal: AbortSignal.timeout(timeout) });
    if (response.status === 304) return { response, text: '' };
    if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) {
        await response.body?.cancel();
        throw new Error('Upstream response rejected (' + response.status + ')');
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
        length += chunk.length;
        if (length > maxBytes) throw new Error('Upstream response too large');
        chunks.push(chunk);
    }
    return { response, text: Buffer.concat(chunks).toString('utf8') };
}

module.exports = { DAY, MINUTE, TOPICS, FEEDS, LICENSED, hash, normalize, folded, iso, topicWords, digitalBody, mextBody, readerCover,
    isEasyStory, easyBody, easyFull, parseFeed, parseGNews, download };
