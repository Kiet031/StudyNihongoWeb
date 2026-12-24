// Admin tab "Nghe qua video": the YouTube videos shown on public/VideoUI (routes/videoRoutes.js, /api/admin/videos).
// The server asks YouTube about every link, both for the preview here and again when the video is saved.
(() => {
    const byId = id => document.getElementById('video-' + id);
    const modal = byId('modal');
    const form = byId('form');
    const levels = [...form.elements.level];
    const SUGGESTED_TOPICS = ['Vlog đời sống', 'Du lịch', 'Nấu ăn', 'Trò chuyện', 'Văn hóa'];
    let videos = [];
    let editing = null;      // the video open in the dialog, null when adding one
    let checkTimer = 0;
    let lastCheck = 0;

    async function call(path = '', method = 'GET', body) {
        const options = body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method };
        const response = await window.fetchWithAuth(`/api/admin/videos${path}`, options);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Máy chủ chưa trả lời được. Hãy thử lại.');
        return data;
    }

    const lengthOf = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

    function rowOf(video) {
        const title = escapeHtml(video.title || video.youtubeId);
        const page = video.problem ? `https://www.youtube.com/watch?v=${video.youtubeId}` : `../VideoUI/video.html?v=${video.youtubeId}`;
        return `
            <tr>
                <td data-label="Video"><span class="admin-video-name">
                    <a href="${page}" target="_blank" rel="noopener" lang="ja">${title}</a>
                    ${video.title ? `<small>${escapeHtml(video.channel)} · ${lengthOf(video.seconds)}</small>` : ''}
                </span></td>
                <td data-label="Cấp độ"><span class="tag-badge">${escapeHtml(video.levels.join(' · '))}</span></td>
                <td data-label="Chủ đề">${escapeHtml(video.topic)}</td>
                <td data-label="Trạng thái"><span class="admin-video-state">
                    ${video.problem
                        ? `<span><i class="fa-solid fa-eye-slash ic-open" aria-hidden="true"></i> Đang ẩn</span><small>${escapeHtml(video.problem)}</small>`
                        : '<span><i class="fa-solid fa-eye ic-live" aria-hidden="true"></i> Đang hiện</span>'}
                </span></td>
                <td data-label="Hành động">
                    <button class="btn-action-edit" type="button" data-edit="${video.id}" aria-label="Sửa video ${title}" title="Sửa video"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
                    <button class="btn-action-delete" type="button" data-delete="${video.id}" aria-label="Xóa video ${title}" title="Xóa video"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>
                </td>
            </tr>`;
    }

    async function load() {
        const table = byId('table-body');
        const status = (text, kind = '') => { table.innerHTML = `<tr><td colspan="5" class="admin-table-status ${kind}">${escapeHtml(text)}</td></tr>`; };
        try {
            const data = await call();
            videos = data.videos;
            byId('key-note').hidden = data.ready;
            byId('add').disabled = !data.ready;
            const hidden = videos.filter(video => video.problem).length;
            byId('count').textContent = videos.length ? `${videos.length} video${hidden ? `, trong đó ${hidden} video đang ẩn` : ''}.` : '';
            if (videos.length) table.innerHTML = videos.map(rowOf).join('');
            else status('Chưa có video nào.');
        } catch (error) {
            status(error.message, 'admin-table-error');
        }
    }
    window.loadAdminVideos = load;

    // The box under the link: the video YouTube found, or why it cannot be added.
    function showVideo(video) {
        const picture = document.createElement('img');
        const text = document.createElement('p');
        const title = document.createElement('strong');
        picture.src = `https://i.ytimg.com/vi/${video.youtubeId}/mqdefault.jpg`;
        picture.alt = '';
        title.lang = 'ja';
        title.textContent = video.title || video.youtubeId;
        text.append(title, document.createElement('br'), `${video.channel} · ${lengthOf(video.seconds)}`);
        byId('check').replaceChildren(picture, text);
    }
    function showText(message, refused = false) {
        const text = document.createElement('p');
        text.textContent = message;
        text.classList.toggle('is-refused', refused);
        byId('check').replaceChildren(...(message ? [text] : []));
    }

    async function checkLink() {
        const link = byId('link').value.trim();
        const check = ++lastCheck;      // an answer to an older link is ignored
        if (!link) return showText('');
        showText('Đang hỏi YouTube…');
        try {
            const { video } = await call(`/lookup?link=${encodeURIComponent(link)}`);
            if (check === lastCheck) showVideo(video);
        } catch (error) {
            if (check === lastCheck) showText(error.message, true);
        }
    }

    // One video can suit several levels. The browser has no rule for "at least one of these boxes", so this adds it.
    function requireLevel() {
        levels[0].setCustomValidity(levels.some(box => box.checked) ? '' : 'Hãy chọn ít nhất một cấp độ.');
    }

    function open(video) {
        editing = video;
        lastCheck += 1;
        form.reset();
        byId('modal-title').textContent = video ? 'Sửa video' : 'Thêm video';
        byId('link-group').hidden = Boolean(video);
        byId('link').disabled = Boolean(video);
        const topics = new Set([...SUGGESTED_TOPICS, ...videos.map(item => item.topic)]);
        byId('topics').replaceChildren(...[...topics].map(topic => new Option(topic, topic)));
        if (video) {
            for (const box of levels) box.checked = video.levels.includes(box.value);
            byId('topic').value = video.topic;
            byId('intro').value = video.intro;
            showVideo(video);
        } else showText('');
        requireLevel();
        modal.showModal();
    }

    byId('add').addEventListener('click', () => open(null));
    byId('cancel').addEventListener('click', () => modal.close());
    byId('levels').addEventListener('change', requireLevel);
    byId('link').addEventListener('input', () => {
        clearTimeout(checkTimer);
        checkTimer = setTimeout(checkLink, 400);
    });

    form.addEventListener('submit', async event => {
        event.preventDefault();
        const save = byId('save');
        const own = { levels: levels.filter(box => box.checked).map(box => box.value), topic: byId('topic').value, intro: byId('intro').value };
        clearTimeout(checkTimer);
        lastCheck += 1;
        save.disabled = true;
        try {
            if (editing) await call(`/${editing.id}`, 'PUT', own);
            else await call('', 'POST', { link: byId('link').value, ...own });
            modal.close();
            window.showToast(editing ? 'Đã lưu thay đổi.' : 'Đã thêm video vào trang Nghe qua video.');
            load();
        } catch (error) {
            showText(error.message, true);
        } finally {
            save.disabled = false;
        }
    });

    byId('table-body').addEventListener('click', async event => {
        const button = event.target.closest('button');
        const video = videos.find(item => String(item.id) === (button?.dataset.edit || button?.dataset.delete));
        if (!video) return;
        if (button.dataset.edit) return open(video);
        if (!await window.showConfirm('Xóa video', `"${video.title || video.youtubeId}" sẽ không còn trên trang Nghe qua video. Video gốc trên YouTube không bị ảnh hưởng.`, { okLabel: 'Xóa' })) return;
        try {
            await call(`/${video.id}`, 'DELETE');
            window.showToast('Đã xóa video khỏi danh sách.');
        } catch (error) {
            window.showToast(error.message, 'error');
        }
        load();
    });
})();
