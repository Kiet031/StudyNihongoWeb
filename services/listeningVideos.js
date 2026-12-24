// Nghe qua video: the YouTube videos an admin has collected for learners to watch and listen to (public/VideoUI).
// A video is looked up with the YouTube Data API when it is added and again every day: YouTube asks sites that embed
// its player to check for made-for-kids videos, and lets them keep a title or a channel name for 30 days at most.
const HOUR = 60 * 60 * 1000;
const RECHECK_AFTER = 20 * HOUR;         // the daily job can start a little earlier than the day before
const KEEP_FOR = 29 * 24 * HOUR;         // one day under YouTube's limit, because the job runs once a day
const BATCH = 50;                        // most ids YouTube takes in one request
const COUNTRY = 'VN';                    // where the learners are
const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];
const API = 'https://youtube.googleapis.com/youtube/v3/videos';
const VIDEO_ID = /^[\w-]{11}$/;

// Why a video is refused or hidden, as the admin reads it.
const PROBLEMS = {
    gone: 'Không tìm thấy video trên YouTube: đã bị xóa, đang để riêng tư hoặc link sai.',
    kids: 'Video được đánh dấu là dành cho trẻ em. YouTube đặt điều kiện riêng cho trang nhúng loại này nên Hanano không nhận.',
    embed_off: 'Chủ kênh không cho phát video này trên trang khác.',
    age: 'Video giới hạn độ tuổi nên chỉ xem được trên YouTube.',
    region: 'Video không xem được ở Việt Nam.',
    live: 'Buổi phát trực tiếp chưa kết thúc. Hãy thêm khi YouTube đã có bản xem lại.',
    unchecked: 'Gần 30 ngày chưa kiểm tra lại được với YouTube nên video tạm ẩn.'
};

class VideoError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// The id in any link YouTube hands out (watch, youtu.be, shorts, live, embed), or the bare id. Null for anything else.
function videoIdOf(link) {
    const text = typeof link === 'string' ? link.trim() : '';
    if (VIDEO_ID.test(text)) return text;
    let url;
    try {
        url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
        return null;
    }
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    const [first, second] = url.pathname.split('/').filter(Boolean);
    let id;
    if (host === 'youtu.be') id = first;
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        id = first === 'watch' ? url.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(first) ? second : null;
    }
    return VIDEO_ID.test(id || '') ? id : null;
}

// YouTube writes a length as PT12M5S or P1DT2H; a stream that has not ended is P0D.
function secondsOf(duration) {
    const [, days = 0, hours = 0, minutes = 0, seconds = 0] =
        /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration || '') || [];
    return days * 86400 + hours * 3600 + minutes * 60 + Number(seconds);
}

function statusOf({ snippet, contentDetails, status }) {
    const region = contentDetails.regionRestriction;
    if (status.madeForKids) return 'kids';
    if (status.embeddable === false) return 'embed_off';
    if (contentDetails.contentRating?.ytRating === 'ytAgeRestricted') return 'age';
    if (region?.blocked?.includes(COUNTRY) || (region?.allowed && !region.allowed.includes(COUNTRY))) return 'region';
    if (['live', 'upcoming'].includes(snippet.liveBroadcastContent) || !secondsOf(contentDetails.duration)) return 'live';
    return 'ok';
}

function detailsOf({ snippet, contentDetails }) {
    return {
        title: snippet.title,
        channel: snippet.channelTitle,
        seconds: secondsOf(contentDetails.duration),
        hd: Boolean(snippet.thumbnails?.maxres)
    };
}

// What Hanano adds to a video. A level and a topic are required, because YouTube does not allow a page that only repeats
// its own; the introduction can stay empty.
// A video can suit several levels; the level column keeps them easiest first, as N5,N4.
function ownFieldsOf({ levels, topic, intro } = {}) {
    const clean = value => typeof value === 'string' ? value.normalize().replace(/\s+/g, ' ').trim() : '';
    const chosen = Array.isArray(levels) ? LEVELS.filter(level => levels.includes(level)) : [];
    const fields = { level: chosen.join(','), topic: clean(topic), intro: clean(intro) };
    if (!chosen.length) throw new VideoError(400, 'Hãy chọn ít nhất một cấp độ từ N5 đến N1.');
    if (!fields.topic || fields.topic.length > 40) throw new VideoError(400, 'Hãy chọn chủ đề, dài tối đa 40 ký tự.');
    if (fields.intro.length > 300) throw new VideoError(400, 'Phần giới thiệu dài tối đa 300 ký tự.');
    return fields;
}

function rowIdOf(value) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1 || String(value) !== String(id)) throw new VideoError(400, 'ID video không hợp lệ.');
    return id;
}

function createListeningVideos({ db, apiKey = process.env.YOUTUBE_API_KEY, fetcher = fetch, clock = Date.now } = {}) {
    let database = db;
    const query = (sql, params) => (database ??= require('../config/db')).query(sql, params);

    // Asks YouTube about up to 50 videos. Returns a Map by id; videos that were deleted or made private are missing from it.
    async function askYouTube(ids) {
        if (!apiKey) throw new VideoError(503, 'Máy chủ chưa có YOUTUBE_API_KEY nên chưa kiểm tra được video với YouTube.');
        const search = new URLSearchParams({ part: 'snippet,contentDetails,status', id: ids.join(',') });
        let response;
        let data;
        try {
            response = await fetcher(`${API}?${search}`, { headers: { 'X-Goog-Api-Key': apiKey }, signal: AbortSignal.timeout(10_000) });
            data = await response.json();
        } catch {
            throw new VideoError(502, 'Chưa hỏi được YouTube. Hãy thử lại sau ít phút.');
        }
        if (response.ok && Array.isArray(data.items)) return new Map(data.items.map(video => [video.id, video]));
        if (data.error?.errors?.[0]?.reason === 'quotaExceeded') {
            throw new VideoError(502, 'Hôm nay máy chủ đã hỏi YouTube hết số lượt cho phép. Hãy thử lại vào ngày mai.');
        }
        if ([400, 401, 403].includes(response.status)) {
            throw new VideoError(502, 'YouTube từ chối YOUTUBE_API_KEY của máy chủ. Hãy kiểm tra khóa và bật YouTube Data API v3 trong Google Cloud.');
        }
        throw new VideoError(502, 'Chưa hỏi được YouTube. Hãy thử lại sau ít phút.');
    }

    // The video behind a link the admin pastes, refused with the reason when learners could not watch it.
    async function lookup(link) {
        const youtubeId = videoIdOf(link);
        if (!youtubeId) throw new VideoError(400, 'Đây chưa phải link một video YouTube. Link đúng có dạng youtube.com/watch?v=… hoặc youtu.be/…');
        const [[known]] = await query('SELECT id FROM listening_videos WHERE youtube_id = ?', [youtubeId]);
        if (known) throw new VideoError(409, 'Video này đã có trong danh sách.');
        const video = (await askYouTube([youtubeId])).get(youtubeId);
        const status = video ? statusOf(video) : 'gone';
        if (status !== 'ok') throw new VideoError(422, PROBLEMS[status]);
        return { youtubeId, ...detailsOf(video) };
    }

    function saveCheck(youtubeId, video, now) {
        // No answer about this video: what is stored keeps its age, and is dropped once it is too old.
        if (!video) return query("UPDATE listening_videos SET status = 'gone' WHERE youtube_id = ?", [youtubeId]);
        const { title, channel, seconds, hd } = detailsOf(video);
        return query(
            `UPDATE listening_videos SET title = ?, channel = ?, duration_seconds = ?, hd_thumbnail = ?, status = ?, fetched_at_ms = ?
             WHERE youtube_id = ?`,
            [title, channel, seconds, hd, statusOf(video), now, youtubeId]
        );
    }

    return {
        ready: Boolean(apiKey),
        lookup,

        // For learners: the videos that can be played, newest first.
        async list() {
            const [rows] = await query(
                `SELECT youtube_id AS youtubeId, title, channel, duration_seconds AS seconds, hd_thumbnail AS hd, level, topic, intro
                 FROM listening_videos WHERE status = 'ok' AND fetched_at_ms > ? ORDER BY id DESC LIMIT 500`,
                [clock() - KEEP_FOR]
            );
            return rows.map(({ level, ...row }) => ({ ...row, hd: Boolean(row.hd), levels: level.split(',') }));
        },

        // For the admin: every video, with the reason when learners do not see it.
        async listAll() {
            const [rows] = await query(
                `SELECT id, youtube_id AS youtubeId, title, channel, duration_seconds AS seconds, level, topic, intro, status, fetched_at_ms AS fetchedAt
                 FROM listening_videos ORDER BY id DESC`
            );
            const oldest = clock() - KEEP_FOR;
            return rows.map(({ level, status, fetchedAt, ...video }) => ({
                ...video, levels: level.split(','), problem: PROBLEMS[status === 'ok' && fetchedAt <= oldest ? 'unchecked' : status] ?? null
            }));
        },

        async add({ link, ...own } = {}) {
            const { level, topic, intro } = ownFieldsOf(own);
            const { youtubeId, title, channel, seconds, hd } = await lookup(link);
            try {
                await query(
                    `INSERT INTO listening_videos
                        (youtube_id, title, channel, duration_seconds, hd_thumbnail, level, topic, intro, fetched_at_ms) VALUES (?)`,
                    [[youtubeId, title, channel, seconds, hd, level, topic, intro, clock()]]
                );
            } catch (error) {
                if (error.code === 'ER_DUP_ENTRY') throw new VideoError(409, 'Video này đã có trong danh sách.');
                throw error;
            }
            return youtubeId;
        },

        async update(value, own) {
            const id = rowIdOf(value);
            const { level, topic, intro } = ownFieldsOf(own);
            const [result] = await query('UPDATE listening_videos SET level = ?, topic = ?, intro = ? WHERE id = ?', [level, topic, intro, id]);
            if (!result.affectedRows) throw new VideoError(404, 'Video này không còn trong danh sách.');
            return id;
        },

        async remove(value) {
            const id = rowIdOf(value);
            const [result] = await query('DELETE FROM listening_videos WHERE id = ?', [id]);
            if (!result.affectedRows) throw new VideoError(404, 'Video này không còn trong danh sách.');
            return id;
        },

        // The daily check. A video that YouTube no longer lets learners play is hidden, and shown again if it comes back.
        // When YouTube cannot be asked, nothing is hidden until the stored title is too old to keep.
        async refresh() {
            const now = clock();
            try {
                const [due] = await query('SELECT youtube_id AS youtubeId FROM listening_videos WHERE fetched_at_ms < ?', [now - RECHECK_AFTER]);
                for (let start = 0; start < due.length; start += BATCH) {
                    const ids = due.slice(start, start + BATCH).map(row => row.youtubeId);
                    const found = await askYouTube(ids);
                    await Promise.all(ids.map(id => saveCheck(id, found.get(id), now)));
                }
            } finally {
                await query(
                    `UPDATE listening_videos SET title = '', channel = '', duration_seconds = 0, status = IF(status = 'gone', status, 'unchecked')
                     WHERE fetched_at_ms < ? AND title <> ''`,
                    [now - KEEP_FOR]
                );
            }
        }
    };
}

module.exports = { createListeningVideos, videoIdOf };
