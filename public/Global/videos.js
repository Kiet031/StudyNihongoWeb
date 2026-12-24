// The videos of Nghe qua video, shared by its own page (VideoUI/video.js) and the home page's video of the day (script.js).
window.HananoVideos = (() => {
    const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Unified_Ideograph}]/u;

    // The videos learners can play now, newest first. A failed request throws.
    async function load() {
        const response = await fetch('/api/videos');
        if (!response.ok) throw new Error(`Không tải được danh sách video (${response.status}).`);
        return (await response.json()).videos;
    }

    function setTitle(node, text) {
        node.textContent = text;
        if (JAPANESE.test(text)) node.lang = 'ja';
        return node;
    }

    function lengthOf({ seconds }) {
        const minutes = Math.max(1, Math.round(seconds / 60));
        const hours = Math.floor(minutes / 60);
        return [hours && `${hours} giờ`, minutes % 60 && `${minutes % 60} phút`].filter(Boolean).join(' ');
    }

    // YouTube's own pictures. hqdefault always exists (4:3 with black bars, which object-fit crops); maxresdefault does not.
    function pictureOf(video, sizes) {
        const image = document.createElement('img');
        const address = name => `https://i.ytimg.com/vi/${video.youtubeId}/${name}.jpg`;
        Object.assign(image, { alt: '', width: 640, height: 360, loading: 'lazy', sizes });
        image.srcset = [`${address('mqdefault')} 320w`, `${address('hqdefault')} 480w`, video.hd && `${address('maxresdefault')} 1280w`].filter(Boolean).join(', ');
        image.src = address('hqdefault');
        return image;
    }

    return { load, setTitle, lengthOf, pictureOf };
})();
