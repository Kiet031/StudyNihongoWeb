const { randomUUID } = require('node:crypto');
const { DAY, MINUTE, FEEDS, TOPICS, LICENSED, hash, iso, readerCover, isEasyStory, easyBody, easyFull,
    parseFeed, parseGNews, download } = require('./readingNewsSources');
const { readFilters } = require('./readingNewsStore');
const readerPrefix = '<!--nihongo-reader-with-images-->';
const readerRetryPrefix = '<!--nihongo-reader-image-retry-->';

function gnewsUrl(endpoint, params, apiKey) {
    const url = new URL('https://gnews.io/api/v4/' + endpoint);
    url.search = new URLSearchParams({ lang: 'ja', country: 'jp', max: '10', nullable: 'description,image,content', ...params, apikey: apiKey });
    return url;
}

function discoveryQuery(filters) {
    const group = words => {
        const terms = words.map(word => word.replace(/[^\p{L}\p{N}\p{M}ー・ -]/gu, ' ').trim()).filter(Boolean);
        return terms.length ? '(' + terms.map(word => '"' + word + '"').join(' OR ') + ')' : '';
    };
    const topic = TOPICS.find(entry => entry.id === filters.topic);
    const query = group(filters.terms);
    const topicQuery = topic ? group(topic.words) : '';
    return [query, topicQuery].filter(Boolean).join(' AND ');
}

function createReadingNews(store, { apiKey, clock = Date.now, fetcher = fetch, report = console.warn } = {}) {
    const feeds = FEEDS.filter(feed => feed.url || apiKey);
    let syncing;
    let nextPrune = 0;
    const pendingReaders = new Map();

    async function syncFeed(feed) {
        const lease = randomUUID();
        const previous = await store.claimFeed(feed.id, lease, clock());
        if (!previous) return { feed: feed.id, state: 'cooldown' };
        try {
            const url = feed.url || gnewsUrl('top-headlines', { category: 'general' }, apiKey);
            const headers = {};
            if (previous.etag) headers['If-None-Match'] = previous.etag;
            if (previous.last_modified) headers['If-Modified-Since'] = previous.last_modified;
            const { response, text } = await download(url, { headers, fetcher });
            const now = clock();
            const unchanged = response.status === 304;
            const articles = unchanged ? [] : feed.url ? parseFeed(text, feed, now) : parseGNews(JSON.parse(text), now);
            if (!unchanged && feed.url && !articles.length) throw new Error('RSS without articles');
            const latest = Math.max(0, ...articles.map(article => article.publishedAt ? Date.parse(article.publishedAt) : 0));
            await store.saveFeed(feed.id, lease, articles, now, {
                interval: (feed.url ? 15 : 60) * MINUTE,
                latest: latest || null,
                etag: response.headers.get('etag')?.slice(0, 500) || (unchanged ? previous.etag : null),
                modified: response.headers.get('last-modified')?.slice(0, 100) || (unchanged ? previous.last_modified : null)
            });
            return { feed: feed.id, state: unchanged ? 'unchanged' : 'updated', received: articles.length };
        } catch (error) {
            await store.failFeed(feed.id, lease, clock());
            report('[reading-news] Sync source failed:', feed.id, error.code || error.name);
            return { feed: feed.id, state: 'unavailable' };
        }
    }

    async function sync() {
        if (!syncing) {
            syncing = Promise.all(feeds.map(syncFeed)).then(async results => {
                if (clock() >= nextPrune) {
                    await store.prune(clock());
                    nextPrune = clock() + DAY;
                }
                return results;
            }).finally(() => { syncing = null; });
        }
        return syncing;
    }

    async function getReaderBody(article) {
        // NHK Easier rows synced before full-text parsing hold one paragraph: fetch the story page once.
        const easy = article.feed === 'nhk-easy' && isEasyStory(article.url);
        const licensed = LICENSED[article.feed];
        if (easy ? easyFull(article.excerptHtml) : !licensed?.accepts(article.url)) return '';
        if (pendingReaders.has(article.id)) return pendingReaders.get(article.id);
        const now = clock();
        const stored = article.readerHtml || '';
        const prefix = [readerPrefix, readerRetryPrefix].find(marker => stored.startsWith(marker)) || '';
        const cached = stored.slice(prefix.length);
        const ttl = prefix === readerPrefix && cached ? 7 * DAY : 60 * MINUTE;
        if ((prefix || !cached) && article.readerCheckedAt !== null && now - article.readerCheckedAt < ttl) return cached;
        const loadBody = (async () => {
            if (!await store.claimReader(article.id, article.readerCheckedAt, now)) return cached;
            try {
                const { text } = await download(article.url, { fetcher, maxBytes: 1400000, ...(easy && { timeout: 4000 }) });
                const html = easy ? easyBody(text, 'main article') : await licensed.body(text, article.url);
                await store.saveReader(article.id, now, readerPrefix + html, readerCover(html));
                return html;
            } catch {
                if (!prefix && cached) await store.saveReader(article.id, now, readerRetryPrefix + cached, '').catch(() => {});
                return cached;
            }
        })().finally(() => pendingReaders.delete(article.id));
        pendingReaders.set(article.id, loadBody);
        return loadBody;
    }

    return {
        sync,
        async list(input) {
            const { sync: jobs, ...result } = await store.list(readFilters(input), clock());
            const byFeed = new Map(jobs.map(job => [job.feed, job]));
            return {
                ...result,
                topics: TOPICS.map(({ id, label }) => ({ id, label })),
                discoveryAvailable: Boolean(apiKey),
                sources: feeds.map(feed => {
                    const job = byFeed.get(feed.id);
                    return { id: feed.id, label: feed.publisher, syncedAt: iso(job?.synced_at),
                        latestArticleAt: iso(job?.latest_article_at), unavailable: Boolean(job?.failed) };
                })
            };
        },
        async article(id) {
            const article = await store.getArticle(id);
            if (!article) return null;
            const body = await getReaderBody(article);
            const { feed, readerCandidate, readerHtml, readerCheckedAt, excerptHtml, ...publicFields } = article;
            const licensed = body && LICENSED[feed];
            return { ...publicFields, imageUrl: (body && readerCover(body)) || publicFields.imageUrl,
                body: body || excerptHtml, fullText: Boolean(body) || (feed === 'nhk-easy' && easyFull(excerptHtml)),
                license: licensed ? licensed.license : null, licenseName: licensed ? licensed.licenseName : null };
        },
        async discover(input) {
            const filters = readFilters(input);
            const q = discoveryQuery(filters);
            if (!apiKey) return { error: 'unconfigured', status: 503 };
            if (!q || q.length > 200 || filters.level === 'N5-N4') return { error: 'invalid_query', status: 400 };
            const now = clock();
            const key = hash(JSON.stringify(['reader', q, filters.days, filters.sort]));
            let items = await store.cachedSearch(key, now);
            if (!items) {
                if (!await store.claimSearch(now)) return { error: 'rate_limit', status: 429 };
                const params = { q, sortby: filters.sort === 'relevance' ? 'relevance' : 'publishedAt' };
                if (filters.days) params.from = iso(now - Math.min(filters.days, 29) * DAY);
                let articles;
                try {
                    const { text } = await download(gnewsUrl('search', params, apiKey), { fetcher });
                    articles = [...new Map(parseGNews(JSON.parse(text), now).map(article => [article.id, article])).values()];
                } catch {
                    return { error: 'unavailable', status: 502 };
                }
                await store.saveDiscovery(articles, now);
                items = articles.map(({ guid, feed, audioUrl, excerptHtml, readerCandidate, publisherKey, ...fields }) =>
                    ({ ...fields, source: publisherKey, reader: true }));
                await store.cacheSearch(key, items, now);
            }
            return { items: filters.source ? items.filter(item => item.source === filters.source) : items };
        }
    };
}

module.exports = { createReadingNews, discoveryQuery };
