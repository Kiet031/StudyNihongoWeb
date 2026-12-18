const { DAY, MINUTE, TOPICS, folded, hash, iso, normalize, topicWords } = require('./readingNewsSources');

const PAGE_SIZE = 9;
const LIST_FIELDS = 'id, feed, publisher, publisher_key, level, topics, title, summary, url, origin_url, image_url, reader_candidate, published_at';

function readFilters(query = {}) {
    const q = normalize(query.q).slice(0, 100);
    return {
        q, terms: q ? topicWords(q) : [],
        level: ['N5-N4', 'N3-N1'].includes(query.level) ? query.level : '',
        topic: TOPICS.some(topic => topic.id === query.topic) ? query.topic : '',
        source: typeof query.source === 'string' && /^[a-f0-9]{64}$/.test(query.source) ? query.source : '',
        days: ['1', '7', '30', '90'].includes(query.days) ? Number(query.days) : 0,
        sort: query.sort === 'relevance' ? 'relevance' : 'recent',
        page: /^\d+$/.test(query.page) ? Math.min(1000, Math.max(1, Number(query.page))) : 1
    };
}

function matchTerms(terms, titleOnly = false) {
    return {
        sql: terms.map(() => (titleOnly ? 'LOWER(title)' : "LOWER(CONCAT_WS(' ', title, summary, publisher))") +
            " LIKE ? ESCAPE '!'").join(' OR '),
        params: terms.map(term => '%' + folded(term).replace(/[!%_]/g, '!$&') + '%')
    };
}

function publicArticle(row) {
    return {
        id: row.id, publisher: row.publisher, source: row.publisher_key, level: row.level,
        topics: row.topics.split(' ').filter(Boolean), title: row.title, summary: row.summary, url: row.url,
        originUrl: row.origin_url, imageUrl: row.image_url, publishedAt: iso(row.published_at),
        reader: true
    };
}

function createStore(db) {
    async function list(filters, now) {
        const conditions = ["feed <> 'gnews-search'"];
        const params = [];
        for (const [column, value] of [['level', filters.level], ['publisher_key', filters.source]]) {
            if (value) { conditions.push(column + ' = ?'); params.push(value); }
        }
        if (filters.topic) { conditions.push('topics LIKE ?'); params.push('% ' + filters.topic + ' %'); }
        if (filters.days) { conditions.push('published_at >= ?'); params.push(now - filters.days * DAY); }
        if (filters.terms.length) {
            const match = matchTerms(filters.terms);
            conditions.push('(' + match.sql + ')');
            params.push(...match.params);
        }

        const where = ' WHERE ' + conditions.join(' AND ');
        const sourceFacet = " WHERE feed <> 'gnews-search'" + (filters.level ? ' AND level = ?' : '');
        const titleMatch = filters.sort === 'relevance' && filters.terms.length ? matchTerms(filters.terms, true) : null;
        const sort = (titleMatch ? '(' + titleMatch.sql + ') DESC, ' : '') + 'published_at DESC, id DESC';
        const [[[totalRow]], [publishers], [sync]] = await Promise.all([
            db.execute('SELECT COUNT(*) AS total FROM reading_news_articles' + where, params),
            db.execute('SELECT publisher_key AS id, MAX(publisher) AS label FROM reading_news_articles' + sourceFacet +
                ' GROUP BY publisher_key ORDER BY label LIMIT 150', filters.level ? [filters.level] : []),
            db.query('SELECT feed, synced_at, latest_article_at, failed FROM reading_news_sync')
        ]);
        const total = Number(totalRow.total);
        const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        const page = Math.min(filters.page, pages);
        const offset = (page - 1) * PAGE_SIZE;
        const [rows] = total ? await db.execute(
            'SELECT ' + LIST_FIELDS + ' FROM reading_news_articles' + where +
            ' ORDER BY ' + sort + ' LIMIT ' + PAGE_SIZE + ' OFFSET ' + offset, [...params, ...(titleMatch?.params || [])]
        ) : [[]];
        return { items: rows.map(publicArticle), total, page, pages, publishers, sync };
    }

    async function claimFeed(feed, lease, now) {
        await db.execute('INSERT IGNORE INTO reading_news_sync (feed) VALUES (?)', [feed]);
        const [result] = await db.execute(
            'UPDATE reading_news_sync SET lease = ?, next_attempt_at = ? WHERE feed = ? AND next_attempt_at <= ?',
            [lease, now + 5 * MINUTE, feed, now]
        );
        if (!result.affectedRows) return null;
        const [[record]] = await db.execute('SELECT synced_at, etag, last_modified FROM reading_news_sync WHERE feed = ?', [feed]);
        return record;
    }

    async function saveArticles(connection, articles, now) {
        if (!articles.length) return;
        const rows = articles.map(item => [item.id, item.feed, item.guid ? hash(item.feed + ':' + item.guid) : null,
            item.publisherKey, item.publisher, item.level, ' ' + item.topics.join(' ') + ' ', item.title,
            item.summary, item.url, item.originUrl, item.imageUrl, item.audioUrl, item.excerptHtml,
            Number(item.readerCandidate), item.publishedAt && Date.parse(item.publishedAt), now]);
        const columns = 'id, feed, guid_key, publisher_key, publisher, level, topics, title, summary, url, origin_url,' +
            ' image_url, audio_url, excerpt_html, reader_candidate, published_at, seen_at';
        const retain = "(VALUES(feed) = 'gnews-search' OR (feed NOT IN ('gnews', 'gnews-search') AND VALUES(feed) = 'gnews'))";
        const updateColumns = 'publisher_key publisher level topics title summary url origin_url image_url audio_url excerpt_html reader_candidate published_at';
        const onDuplicate = updateColumns.split(' ').map(column => {
            const fallback = column === 'image_url' ? "COALESCE(NULLIF(VALUES(image_url), ''), image_url)" : 'VALUES(' + column + ')';
            return column + ' = IF(' + retain + ', ' + column + ', ' + fallback + ')';
        }).join(', ');
        await connection.query('INSERT INTO reading_news_articles (' + columns + ') VALUES ? ' +
            'ON DUPLICATE KEY UPDATE ' + onDuplicate + ', feed = IF(' + retain + ', feed, VALUES(feed)), seen_at = VALUES(seen_at)', [rows]);
    }

    async function saveFeed(feed, lease, articles, now, result) {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [finished] = await connection.execute(
                'UPDATE reading_news_sync SET lease = NULL, synced_at = ?, next_attempt_at = ?, failed = 0,' +
                ' latest_article_at = COALESCE(?, latest_article_at), etag = ?, last_modified = ? WHERE feed = ? AND lease = ?',
                [now, now + result.interval, result.latest, result.etag, result.modified, feed, lease]
            );
            if (!finished.affectedRows) {
                await connection.rollback();
                return;
            }
            await saveArticles(connection, articles, now);
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally { connection.release(); }
    }

    return {
        list, claimFeed, saveFeed,
        saveDiscovery(articles, now) {
            return saveArticles(db, articles.map(article => ({ ...article, feed: 'gnews-search' })), now);
        },
        async failFeed(feed, lease, now) {
            await db.execute('UPDATE reading_news_sync SET lease = NULL, next_attempt_at = ?, failed = 1 WHERE feed = ? AND lease = ?',
                [now + 10 * MINUTE, feed, lease]);
        },
        async prune(now) {
            await Promise.all([
                db.execute('DELETE FROM reading_news_articles WHERE seen_at < ? LIMIT 1000', [now - 180 * DAY]),
                db.execute('DELETE FROM reading_news_search_cache WHERE expires_at < ? LIMIT 1000', [now])
            ]);
        },
        async getArticle(id) {
            const [[row]] = await db.execute('SELECT ' + LIST_FIELDS +
                ', audio_url, excerpt_html, reader_html, reader_checked_at FROM reading_news_articles WHERE id = ?', [id]);
            if (!row) return null;
            return {
                ...publicArticle(row), feed: row.feed, audioUrl: row.audio_url,
                excerptHtml: row.excerpt_html, readerHtml: row.reader_html,
                readerCandidate: Boolean(row.reader_candidate), readerCheckedAt: row.reader_checked_at === null ? null : Number(row.reader_checked_at)
            };
        },
        async claimReader(id, checkedAt, now) {
            const [result] = await db.execute(
                'UPDATE reading_news_articles SET reader_checked_at = ? WHERE id = ? AND reader_checked_at <=> ?',
                [now, id, checkedAt]
            );
            return Boolean(result.affectedRows);
        },
        async saveReader(id, checkedAt, html, cover) {
            await db.execute("UPDATE reading_news_articles SET reader_html = ?, image_url = COALESCE(NULLIF(?, ''), image_url)" +
                ' WHERE id = ? AND reader_checked_at = ?', [html, cover, id, checkedAt]);
        },
        async cachedSearch(key, now) {
            const [[row]] = await db.execute('SELECT results FROM reading_news_search_cache WHERE cache_key = ? AND expires_at > ?', [key, now]);
            return typeof row?.results === 'string' ? JSON.parse(row.results) : row?.results;
        },
        async cacheSearch(key, items, now) {
            await db.execute('INSERT INTO reading_news_search_cache (cache_key, results, expires_at) VALUES (?, ?, ?) ' +
                'ON DUPLICATE KEY UPDATE results = VALUES(results), expires_at = VALUES(expires_at)',
                [key, JSON.stringify(items), now + 30 * MINUTE]);
        },
        async claimSearch(now) {
            const day = Math.floor(now / DAY);
            await db.execute('INSERT IGNORE INTO reading_news_search_limit (id, day_number) VALUES (1, ?)', [day]);
            const [result] = await db.execute(
                'UPDATE reading_news_search_limit SET request_count = IF(day_number = ?, request_count + 1, 1), day_number = ?, next_attempt_at = ? ' +
                'WHERE id = 1 AND next_attempt_at <= ? AND (day_number <> ? OR request_count < 40)',
                [day, day, now + 20_000, now, day]
            );
            return Boolean(result.affectedRows);
        }
    };
}

module.exports = { createStore, readFilters, matchTerms };
