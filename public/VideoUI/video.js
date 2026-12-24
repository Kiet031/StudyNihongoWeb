// Nghe qua video: the YouTube videos an admin has collected, as a list to choose from and, at ?v=<YouTube id>, one video
// to watch. /api/videos gives the whole list (services/listeningVideos.js); a level or a topic only filters it here.
(() => {
    const { load, setTitle, lengthOf, pictureOf } = window.HananoVideos;
    const byId = id => document.getElementById('video-' + id);
    const params = new URLSearchParams(location.search);
    const watching = params.get('v');

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    }

    // The line under the heading: loading, how many videos, or what went wrong and the page to open next.
    function say(text, label = '', href = 'video.html') {
        const link = byId('message-link');
        byId('message-text').textContent = text;
        link.textContent = label;
        link.href = href;
        link.hidden = !label;
        byId('message').hidden = !text;
    }

    const levelOf = video => element('span', 'video-level', video.levels.join(' · '));
    const topicOf = video => element('span', 'video-topic-name', video.topic);
    const timeOf = video => element('span', '', lengthOf(video));

    function fillMeta(node, ...parts) {
        for (const part of parts) node.append(part, ' ');
        return node;
    }

    function thumbOf(video, sizes) {
        const image = pictureOf(video, sizes);
        image.className = 'video-thumb';
        return image;
    }

    function linkTo(video, className, ...content) {
        const item = element('li');
        const link = element('a', className);
        link.href = `video.html?v=${encodeURIComponent(video.youtubeId)}`;
        link.title = video.title;   // a long title is cut in the list (video.css)
        link.append(...content);
        item.append(link);
        return item;
    }

    function cardOf(video) {
        const body = element('div', 'video-card-body');
        const channel = element('p', 'video-channel');
        const mark = element('img', 'video-youtube');
        Object.assign(mark, { src: 'youtube.svg', alt: 'YouTube', width: 20, height: 14 });
        channel.append(mark, ' ', video.channel);
        body.append(
            fillMeta(element('p', 'video-meta'), levelOf(video), topicOf(video), timeOf(video)),
            setTitle(element('h2', 'video-title'), video.title), element('p', 'video-intro', video.intro), channel
        );
        return linkTo(video, 'video-card', thumbOf(video, '(min-width: 64rem) 23rem, (min-width: 40rem) 46vw, 92vw'), body);
    }

    function rowOf(video) {
        const body = element('div');
        body.append(setTitle(element('h3', 'video-title'), video.title), fillMeta(element('p', 'video-meta'), levelOf(video), timeOf(video)));
        return linkTo(video, 'video-row', thumbOf(video, '9.5rem'), body);
    }

    function openList(videos) {
        if (!videos.length) return say('Chưa có video nào. Bạn quay lại sau nhé.');
        const form = byId('filters');
        const topics = [...new Set(videos.map(video => video.topic))].sort((a, b) => a.localeCompare(b, 'vi'));
        const { level, topic } = form.elements;

        function show() {
            const shown = videos.filter(video => (!level.value || video.levels.includes(level.value)) && (!topic.value || video.topic === topic.value));
            byId('grid').replaceChildren(...shown.map(cardOf));
            if (shown.length) say(`${shown.length} video`);
            else say('Chưa có video nào cho lựa chọn này.', 'Xem tất cả video');
        }

        topic.append(...topics.map(name => new Option(name, name)));
        byId('topic-field').hidden = topics.length < 2;
        level.value = params.get('level') ?? '';
        if (topics.includes(params.get('topic'))) topic.value = params.get('topic');
        form.addEventListener('change', () => {
            // The choice stays in the address, so Back from a video returns to the same list.
            const query = String(new URLSearchParams([...new FormData(form)].filter(([, value]) => value)));
            history.replaceState(null, '', query ? `?${query}` : 'video.html');
            show();
        });
        form.hidden = false;
        show();
    }

    function openVideo(videos) {
        const video = videos.find(item => item.youtubeId === watching);
        if (!video) return say('Video này không còn trong danh sách.', 'Xem các video khác');
        document.title = `${video.title} · Hanano`;

        const player = element('iframe');
        player.title = `Trình phát YouTube: ${video.title}`;
        player.allow = 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
        player.allowFullscreen = true;
        player.referrerPolicy = 'strict-origin-when-cross-origin';   // without a referrer YouTube refuses to play (error 153)
        // hl also picks the title and the captions the player starts with: with vi, YouTube covers the Japanese ones.
        player.src = `https://www.youtube-nocookie.com/embed/${video.youtubeId}?playsinline=1&rel=0&hl=ja&cc_lang_pref=ja`;
        byId('player').replaceChildren(player);

        setTitle(byId('title'), video.title);
        fillMeta(byId('meta'), levelOf(video), topicOf(video), timeOf(video), element('span', '', video.channel));
        byId('intro').textContent = video.intro;
        byId('source').href = `https://www.youtube.com/watch?v=${video.youtubeId}`;

        // Next: videos that share a level first, and among them the same topic.
        const distance = other => (other.levels.some(level => video.levels.includes(level)) ? 0 : 2) + (other.topic === video.topic ? 0 : 1);
        const next = videos.filter(other => other !== video).sort((a, b) => distance(a) - distance(b)).slice(0, 6);
        byId('next').hidden = !next.length;
        byId('next-list').replaceChildren(...next.map(rowOf));

        say('');
        byId('layout').hidden = false;
    }

    async function open() {
        for (const part of byId('page').querySelectorAll('[data-view]')) part.hidden = part.dataset.view !== (watching ? 'watch' : 'list');
        say('Đang tải video…');
        let videos;
        try {
            videos = await load();
        } catch {
            return say('Chưa tải được danh sách video. Bạn kiểm tra mạng rồi thử lại nhé.', 'Tải lại trang', location.href);
        }
        if (watching) openVideo(videos);
        else openList(videos);
    }

    open();
})();
