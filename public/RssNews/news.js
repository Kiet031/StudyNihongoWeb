/* =========================================================
   NEWS.JS - XỬ LÝ LOGIC ĐỌC BÁO RSS THEO CẤP ĐỘ JLPT
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {
    // Biến trạng thái (State)
    let currentLevel = 'N5'; // Hoặc 'N5-N4' tùy thuộc vào HTML của bạn
    let currentCategory = 'general';
    let loadedArticles = [];
    let currentPage = 1;
    const itemsPerPage = 5;

    // Hàm tiện ích: Kiểm tra xem có phải là nhóm báo cấp cao (Dùng GNews) không
    function isAdvancedLevel(level) {
        return ['N3', 'N2', 'N1', 'N3-N1'].includes(level);
    }

    // ==========================================
    // BỘ GIẢI MÃ VÀ LÀM SẠCH HTML
    // ==========================================
    function decodeHTMLEntities(text) {
        if (!text) return '';
        const textArea = document.createElement('textarea');
        textArea.innerHTML = text;
        return textArea.value;
    }

    function sanitizeHTML(htmlString) {
        if (!htmlString) return '';
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(htmlString, 'text/html');
            const allowedTags = ['P', 'RUBY', 'RT', 'RP', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'BR'];

            function cleanNode(node) {
                if (node.nodeType === Node.TEXT_NODE) return;
                if (node.nodeType === Node.ELEMENT_NODE) {
                    const tagName = node.tagName.toUpperCase();
                    if (!allowedTags.includes(tagName)) {
                        const textNode = doc.createTextNode(node.textContent);
                        node.parentNode.replaceChild(textNode, node);
                        return;
                    }
                    while (node.attributes.length > 0) {
                        node.removeAttribute(node.attributes[0].name);
                    }
                    Array.from(node.childNodes).forEach(cleanNode);
                }
            }
            Array.from(doc.body.childNodes).forEach(cleanNode);
            return doc.body.innerHTML.trim();
        } catch (e) {
            return htmlString.replace(/<[^>]*>/g, '').trim();
        }
    }

    // ==========================================
    // BỘ TRÍCH XUẤT ĐA PHƯƠNG TIỆN
    // ==========================================
    function extractImageAndCleanDesc(item) {
        let description = item.description || '';
        let imageUrl = item.imageUrl || '';
        let audioUrl = item.audioUrl || '';

        description = description.replace(/<audio[^>]*>[\s\S]*?<\/audio>/gi, '');
        description = description.replace(/<source[^>]*>/gi, '');

        if (description.includes('<img') || description.includes('<IMG')) {
            try {
                const parser = new DOMParser();
                const doc = parser.parseFromString(description, 'text/html');
                const img = doc.querySelector('img');

                if (img) {
                    let src = img.getAttribute('src');
                    if (src && /\.(jpg|jpeg|png|gif|webp)(?:\?.*)?$/i.test(src)) {
                        if (src.startsWith('/')) src = 'https://nhkeasier.com' + src;
                        if (!imageUrl || imageUrl.trim() === '') imageUrl = src.trim();
                    }
                    if (img.parentNode) img.parentNode.removeChild(img);
                }
                description = doc.body.innerHTML;
            } catch (e) {
                console.error("Lỗi khi bóc tách ảnh:", e);
            }
        }

        if (!audioUrl && imageUrl && imageUrl.includes('nhkeasier')) {
            audioUrl = imageUrl.replace('/jpg/', '/mp3/').replace(/\.(jpg|jpeg|png|webp)$/i, '.mp3');
        }

        return {
            description: description.trim(),
            imageUrl: imageUrl.trim(),
            audioUrl: audioUrl.trim()
        };
    }

    // Khởi tạo các phần tử UI
    const levelTabs = document.querySelectorAll('.level-tab');
    const cardsContainer = document.getElementById('news-cards-container');
    const sourceBadge = document.getElementById('news-source-name');
    const subcategoryContainer = document.getElementById('subcategory-container');
    const subTabs = document.querySelectorAll('.sub-tab');

    // Modal elements
    const detailModal = document.getElementById('news-detail-modal');
    const closeModalBtn = document.getElementById('close-news-modal');
    const modalImageContainer = document.getElementById('news-modal-image');
    const modalSource = document.getElementById('news-modal-source');
    const modalDate = document.getElementById('news-modal-date');
    const modalTitle = document.getElementById('news-modal-title');
    const modalBody = document.getElementById('news-modal-body');
    const modalOriginLink = document.getElementById('news-modal-origin-link');

    // Mặc định load tab đầu tiên
    if (levelTabs.length > 0) currentLevel = levelTabs[0].getAttribute('data-level');
    fetchNews(currentLevel);

    // ==========================================
    // YÊU CẦU 3: ĐỒNG BỘ TRẠNG THÁI (STATE REFACTOR)
    // ==========================================
    levelTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            if (tab.classList.contains('active')) return;

            levelTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            currentLevel = tab.getAttribute('data-level');
            currentPage = 1; // ⚡ RESET về trang 1 khi đổi Level

            if (isAdvancedLevel(currentLevel)) {
                if (subcategoryContainer) subcategoryContainer.style.display = 'block';
                const activeSubTab = document.querySelector('.sub-tab.active');
                if (activeSubTab) {
                    currentCategory = activeSubTab.getAttribute('data-category');
                } else {
                    currentCategory = 'general';
                    if (subTabs.length > 0) subTabs[0].classList.add('active');
                }
            } else {
                if (subcategoryContainer) subcategoryContainer.style.display = 'none';
            }

            fetchNews(currentLevel);
        });
    });

    subTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            if (tab.classList.contains('active')) return;

            subTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            currentCategory = tab.getAttribute('data-category');
            currentPage = 1; // ⚡ RESET về trang 1 khi đổi Category
            fetchNews(currentLevel);
        });
    });

    async function fetchNews(level) {
        renderSkeletonLoader();
        sourceBadge.innerText = 'Nguồn: Đang tải...';

        try {
            let url = `/api/rss-news?level=${level}`;
            if (isAdvancedLevel(level)) {
                url += `&category=${currentCategory}`;
            }
            const res = await fetch(url);
            const data = await res.json();

            if (data.success && data.items && data.items.length > 0) {
                loadedArticles = data.items;

                // ==========================================
                // YÊU CẦU 1: THUẬT TOÁN SẮP XẾP CHRONOLOGICAL
                // ==========================================
                loadedArticles.sort((a, b) => {
                    // Xử lý an toàn tránh lỗi NaN nếu ngày tháng bị null hoặc sai định dạng
                    const timeA = a.pubDate ? new Date(a.pubDate).getTime() : 0;
                    const timeB = b.pubDate ? new Date(b.pubDate).getTime() : 0;
                    return (isNaN(timeB) ? 0 : timeB) - (isNaN(timeA) ? 0 : timeA);
                });

                let friendlySource = 'Báo tiếng Nhật';
                if (data.source.includes('nhkeasier')) friendlySource = 'NHK Easy News (nhkeasier.com)';
                else if (data.source.includes('nhk.or.jp')) friendlySource = 'NHK Main News (nhk.or.jp)';
                else if (data.source.includes('yahoo.co.jp') || data.source.includes('GNews')) friendlySource = 'Google News Japan / Yahoo';

                sourceBadge.innerText = `Nguồn: ${friendlySource}`;
                renderNewsCards(loadedArticles);
            } else {
                showEmptyState(level);
            }
        } catch (err) {
            console.error("Lỗi khi fetch RSS news:", err);
            showErrorState();
        }
    }

    function showEmptyState(level) {
        cardsContainer.innerHTML = `
            <div style="text-align: center; padding: 40px; color: var(--text-muted);">
                <i class="fa-solid fa-circle-info" style="font-size: 2.5em; color: var(--primary-color); margin-bottom: 12px;"></i>
                <p>Hiện tại không có tin tức nào mới cho cấp độ ${level}.</p>
            </div>
        `;
        sourceBadge.innerText = 'Nguồn: Trống';
        renderPagination(0); // Ẩn phân trang
    }

    function showErrorState() {
        cardsContainer.innerHTML = `
            <div style="text-align: center; padding: 40px; color: #ff4757;">
                <i class="fa-solid fa-circle-exclamation" style="font-size: 2.5em; margin-bottom: 12px;"></i>
                <p>Lỗi kết nối máy chủ hoặc nguồn tin bị gián đoạn. Vui lòng thử lại sau.</p>
            </div>
        `;
        sourceBadge.innerText = 'Nguồn: Lỗi tải';
        renderPagination(0);
    }

    function renderSkeletonLoader() {
        let skeletonHTML = '';
        for (let i = 0; i < 4; i++) {
            skeletonHTML += `
                <div class="skeleton-card">
                    <div class="skeleton-img skeleton-shimmer"></div>
                    <div class="skeleton-text-container">
                        <div class="skeleton-title skeleton-shimmer" style="margin-bottom: 10px;"></div>
                        <div class="skeleton-desc skeleton-shimmer" style="margin-bottom: 8px;"></div>
                        <div class="skeleton-meta skeleton-shimmer"></div>
                    </div>
                </div>
            `;
        }
        cardsContainer.innerHTML = skeletonHTML;
        renderPagination(0); // Tạm ẩn phân trang khi đang tải
    }

    function renderNewsCards(articles) {
        // ==========================================
        // YÊU CẦU 2: CƠ CHẾ PHÂN TRANG (PAGINATION ENGINE)
        // ==========================================
        const totalPages = Math.ceil(articles.length / itemsPerPage);
        if (currentPage > totalPages) currentPage = totalPages;
        if (currentPage < 1) currentPage = 1;

        const startIndex = (currentPage - 1) * itemsPerPage;
        const endIndex = Math.min(startIndex + itemsPerPage, articles.length);
        const pageArticles = articles.slice(startIndex, endIndex);

        if (pageArticles.length === 0) {
            showEmptyState(currentLevel);
            return;
        }

        cardsContainer.innerHTML = pageArticles.map((item, index) => {
            const absoluteIndex = startIndex + index;
            item.description = decodeHTMLEntities(item.description);
            item.title = decodeHTMLEntities(item.title);

            if (item.link && item.link.startsWith('/')) {
                item.link = 'https://nhkeasier.com' + item.link;
            }

            const { description: cleanDesc, imageUrl: finalImgUrl, audioUrl: finalAudioUrl } = extractImageAndCleanDesc(item);

            item.description = cleanDesc;
            item.imageUrl = finalImgUrl;
            item.audioUrl = finalAudioUrl;

            let safeDescHTML = sanitizeHTML(cleanDesc);
            if (!safeDescHTML || safeDescHTML.trim() === '') {
                safeDescHTML = '<em style="color: #a4b0be;">Tin vắn. Vui lòng bấm vào thẻ này để đọc toàn bộ bài viết trên trang chủ gốc.</em>';
            }

            let formattedDate = 'Hôm nay';
            if (item.pubDate) {
                try {
                    const d = new Date(item.pubDate);
                    if (!isNaN(d.getTime())) formattedDate = d.toLocaleDateString('vi-VN') + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
                } catch (e) { formattedDate = item.pubDate; }
            }

            // Fallback Image
            let displayImage = finalImgUrl;
            if (!displayImage || displayImage.trim() === '') {
                if (isAdvancedLevel(currentLevel)) {
                    if (currentCategory === 'entertainment') displayImage = 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500&auto=format&fit=crop&q=60';
                    else if (currentCategory === 'business') displayImage = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=500&auto=format&fit=crop&q=60';
                    else if (currentCategory === 'nation') displayImage = 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?w=500&auto=format&fit=crop&q=60';
                    else if (currentCategory === 'technology') displayImage = 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=500&auto=format&fit=crop&q=60';
                    else displayImage = 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=500&auto=format&fit=crop&q=60';
                } else {
                    displayImage = 'https://images.unsplash.com/photo-1526470608268-f674ce90ebd4?w=500&auto=format&fit=crop&q=60';
                }
            }

            const title = document.createElement('span');
            title.textContent = item.title;
            return `
                <div class="news-card" data-index="${absoluteIndex}">
                    <div class="news-card-img-container">
                        <img src="${displayImage}" class="news-card-img" alt="" loading="lazy" onerror="this.onerror=null;this.src='https://images.unsplash.com/photo-1526470608268-f674ce90ebd4?w=500&auto=format&fit=crop&q=60'">
                    </div>
                    <div class="news-card-content">
                        <div class="news-card-body-section">
                            <h3 class="news-card-title"><button type="button" class="news-card-open">${title.innerHTML}</button></h3>
                            <div class="news-card-desc">${safeDescHTML}</div>
                        </div>
                        <div class="news-card-meta">
                            <span><i class="fa-solid fa-clock"></i> ${formattedDate}</span>
                            <span><i class="fa-solid fa-graduation-cap"></i> JLPT ${currentLevel}</span>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        cardsContainer.querySelectorAll('.news-card-open').forEach(button => {
            button.addEventListener('click', () => {
                const index = Number(button.closest('.news-card').dataset.index);
                openArticleDetail(loadedArticles[index]);
            });
        });

        renderPagination(totalPages);
    }

    // ==========================================
    // YÊU CẦU 2 & 4: RENDER ĐIỀU HƯỚNG VÀ MOBILE ADAPTATION
    // ==========================================
    function renderPagination(totalPages) {
        // Tự động tạo container nếu trong HTML bạn lỡ quên chưa viết
        let paginationContainer = document.getElementById('news-pagination-container');
        if (!paginationContainer) {
            paginationContainer = document.createElement('div');
            paginationContainer.id = 'news-pagination-container';
            paginationContainer.className = 'pagination-container';
            cardsContainer.parentNode.insertBefore(paginationContainer, cardsContainer.nextSibling);
        }

        if (totalPages <= 1) {
            paginationContainer.innerHTML = '';
            return;
        }

        let pagesHTML = '';
        for (let i = 1; i <= totalPages; i++) {
            pagesHTML += `<button class="pagination-page-btn ${i === currentPage ? 'active' : ''}" data-page="${i}">${i}</button>`;
        }

        paginationContainer.innerHTML = `
            <button class="pagination-btn prev-btn" ${currentPage === 1 ? 'disabled' : ''} data-page="${currentPage - 1}">
                <i class="fa-solid fa-chevron-left"></i> Trước
            </button>
            <div class="pagination-pages">
                ${pagesHTML}
            </div>
            <span class="pagination-info-mobile">Trang ${currentPage} / ${totalPages}</span>
            <button class="pagination-btn next-btn" ${currentPage === totalPages ? 'disabled' : ''} data-page="${currentPage + 1}">
                Sau <i class="fa-solid fa-chevron-right"></i>
            </button>
        `;

        // ⚡ Gắn sự kiện chuyển trang và Cuộn mượt mà (Smooth Scroll)
        paginationContainer.querySelectorAll('button[data-page]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (btn.hasAttribute('disabled')) return;
                const targetPage = parseInt(btn.getAttribute('data-page'));
                if (isNaN(targetPage)) return;

                currentPage = targetPage;

                const panel = document.querySelector('.news-panel-container');
                if (panel) {
                    const yOffset = -20; // Đệm cách mép trên 20px
                    const y = panel.getBoundingClientRect().top + window.scrollY + yOffset;
                    window.scrollTo({ top: y, behavior: 'smooth' });
                }

                renderNewsCards(loadedArticles);
            });
        });
    }

    function openArticleDetail(item) {
        let displayImage = item.imageUrl;
        if (!displayImage || displayImage.trim() === '') {
            if (isAdvancedLevel(currentLevel)) {
                if (currentCategory === 'entertainment') displayImage = 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800&auto=format&fit=crop&q=80';
                else if (currentCategory === 'business') displayImage = 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=800&auto=format&fit=crop&q=80';
                else if (currentCategory === 'nation') displayImage = 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?w=800&auto=format&fit=crop&q=80';
                else if (currentCategory === 'technology') displayImage = 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800&auto=format&fit=crop&q=80';
                else displayImage = 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800&auto=format&fit=crop&q=80';
            } else {
                displayImage = 'https://images.unsplash.com/photo-1526470608268-f674ce90ebd4?w=800&auto=format&fit=crop&q=80';
            }
        }

        modalImageContainer.style.display = 'block';
        modalImageContainer.innerHTML = `<img src="${displayImage}" alt="${item.title}">`;

        let modalDateStr = 'Vừa đăng';
        if (item.pubDate) {
            try {
                const d = new Date(item.pubDate);
                if (!isNaN(d.getTime())) modalDateStr = d.toLocaleDateString('vi-VN');
            } catch (e) { }
        }

        modalSource.innerText = isAdvancedLevel(currentLevel) ? `GOOGLE NEWS JAPAN (${currentCategory.toUpperCase()})` : 'NHK EASY NEWS';
        modalDate.innerHTML = `<i class="fa-regular fa-calendar"></i> ${modalDateStr}`;
        modalTitle.innerText = item.title;

        let audioHTML = '';
        if (item.audioUrl && item.audioUrl.trim() !== '') {
            audioHTML = `
                <div style="margin-bottom: 20px; background: #f8f9fa; padding: 12px 16px; border-radius: 12px; border: 1px solid #edf2f7;">
                    <p style="margin: 0 0 8px 0; font-size: 0.85em; color: var(--primary-color); font-weight: 700;">
                        <i class="fa-solid fa-headphones"></i> Luyện Nghe (Audio)
                    </p>
                    <audio class="news-audio-player" controls preload="none" style="width: 100%; height: 40px; outline: none;">
                        <source src="${item.audioUrl}" type="audio/mpeg">
                    </audio>
                </div>
            `;
        }

        let safeDescHTML = sanitizeHTML(item.description);
        if (!safeDescHTML || safeDescHTML.trim() === '') {
            safeDescHTML = '<p><em>Nhà xuất bản không cung cấp nội dung xem trước cho bài báo này. Bạn vui lòng bấm nút màu xanh bên dưới để chuyển hướng sang trang gốc và đọc bản đầy đủ nhé.</em></p>';
        }

        modalBody.innerHTML = audioHTML + safeDescHTML;
        modalOriginLink.href = item.link || '#';

        detailModal.showModal();
        detailModal.scrollTop = 0;
    }

    function stopAudio() {
        const audioEl = document.querySelector('.news-audio-player');
        if (audioEl) {
            audioEl.pause();
            audioEl.currentTime = 0;
        }
    }

    closeModalBtn.addEventListener('click', () => detailModal.close());
    detailModal.addEventListener('close', stopAudio);

    detailModal.addEventListener('click', (e) => {
        if (e.target !== detailModal) return;
        const bounds = detailModal.getBoundingClientRect();
        const overBackdrop = e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom;
        if (overBackdrop) detailModal.close();
    });
});
