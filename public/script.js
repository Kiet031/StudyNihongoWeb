/* =========================================================
   SCRIPT.JS - LOGIC ĐẶC THÙ (TỪ ĐIỂN, TÌM KIẾM, LỊCH SỬ)
   Ghi chú: Đảm bảo file này được nhúng SAU global-util.js
========================================================= */

document.addEventListener('DOMContentLoaded', () => {
    // Helper to escape HTML safely
    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // =========================================================
    // 1. TABS NAVIGATION (CHUYỂN TRANG)
    // =========================================================
    const navItems = document.querySelectorAll('.nav-item[data-target]');
    const viewSections = document.querySelectorAll('.view-section');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            navItems.forEach(nav => nav.classList.remove('active'));
            viewSections.forEach(view => view.classList.remove('active'));
            item.classList.add('active');

            const targetId = item.getAttribute('data-target');
            document.getElementById(targetId).classList.add('active');

            // Đóng sidebar trên mobile
            setSidebarOpen(false);
        });
    });

    // =========================================================
    // 2. KHAI BÁO BIẾN TÌM KIẾM
    // =========================================================
    const lookupForm = document.querySelector('.lookup-form');
    const searchInput = document.querySelector('.search-input');
    const resultCard = document.querySelector('.result-card');
    const clearBtn = document.querySelector('.clear-btn');

    const suggestDropdown = document.getElementById('suggest-dropdown');
    const suggestList = document.getElementById('suggest-list');
    const historyDropdown = document.getElementById('history-dropdown');
    const historyListContainer = document.getElementById('history-list');

    let suggestTimer;
    let suggestionRequest;
    let lookupRequest;
    let currentFocus = -1;

    function closeSuggestions() {
        clearTimeout(suggestTimer);
        suggestionRequest?.abort();
        currentFocus = -1;
        if (suggestDropdown) suggestDropdown.style.display = 'none';
    }

    function cancelLookup() {
        if (!lookupRequest) return;
        lookupRequest.abort();
        lookupRequest = null;
        resultCard.hidden = true;
    }

    function splitDictionaryGroups(value) {
        return String(value || '')
            .split(';')
            .map(group => group.trim())
            .filter(Boolean);
    }

    function splitDictionaryItems(value) {
        return String(value || '')
            .split(',')
            .map(item => item.trim())
            .filter(Boolean);
    }

    function normalizeDictionaryRelationItem(value) {
        if (typeof value === 'string') {
            const word = value.trim();
            return word ? { word, reading: '', meaning: '' } : null;
        }

        if (!value || typeof value !== 'object') return null;

        const word = String(
            value.word ?? value.term ?? value.japanese ?? value.japaneseWord ?? value.kanji ?? ''
        ).trim();
        const reading = String(value.reading ?? value.kana ?? value.yomigana ?? '').trim();
        const meaning = String(
            value.meaning ?? value.meaningVi ?? value.meaning_vi ?? value.gloss ?? value.translation ?? value.vietnamese ?? ''
        ).trim();

        return word ? { word, reading, meaning } : null;
    }

    function parseDictionaryRelationGroups(value) {
        if (Array.isArray(value)) {
            return value.length > 0 && value.every(group => Array.isArray(group))
                ? value
                : [value];
        }

        const text = String(value || '').trim();
        if (!text) return [];

        try {
            const parsed = JSON.parse(text);

            if (!Array.isArray(parsed)) return [];
            return parsed.length > 0 && parsed.every(group => Array.isArray(group))
                ? parsed
                : [parsed];
        } catch (error) {
            return splitDictionaryGroups(text).map(group => splitDictionaryItems(group));
        }
    }

    function renderDictionaryRelations(synonymGroup, antonymGroup, groupIndex) {
        const synonymItems = (Array.isArray(synonymGroup) ? synonymGroup : [])
            .map(normalizeDictionaryRelationItem)
            .filter(Boolean);
        const antonymItems = (Array.isArray(antonymGroup) ? antonymGroup : [])
            .map(normalizeDictionaryRelationItem)
            .filter(Boolean);

        if (synonymItems.length === 0 && antonymItems.length === 0) return '';

        const renderItems = (items) => items.map((item) => {
            const relationLabel = [
                item.word,
                item.reading ? `(${item.reading})` : '',
                item.meaning ? `— ${item.meaning}` : ''
            ].filter(Boolean).join(' ');

            return `
                <li>
                    <button
                        type="button"
                        class="dictionary-related-term"
                        data-dictionary-related-term
                        data-lookup-word="${escapeHtml(item.word)}"
                        aria-label="Tra cứu ${escapeHtml(relationLabel)}"
                    >
                        <span class="dictionary-related-term__word" lang="ja">${escapeHtml(item.word)}</span>
                        ${item.reading ? `<span class="dictionary-related-term__reading" lang="ja">（${escapeHtml(item.reading)}）</span>` : ''}
                        ${item.meaning ? `<span class="dictionary-related-term__meaning">— ${escapeHtml(item.meaning)}</span>` : ''}
                    </button>
                </li>
            `;
        }).join('');

        return `
            <div class="dictionary-relations" aria-label="Từ đồng nghĩa và trái nghĩa">
                ${synonymItems.length > 0 ? `
                    <section class="dictionary-relation dictionary-relation--synonyms" aria-labelledby="dictionary-synonyms-title-${groupIndex + 1}">
                        <h5 id="dictionary-synonyms-title-${groupIndex + 1}" class="dictionary-relation__title">
                            <i class="fa-solid fa-equals" aria-hidden="true"></i>
                            Đồng nghĩa
                        </h5>
                        <ul class="dictionary-relation__list">${renderItems(synonymItems)}</ul>
                    </section>
                ` : ''}
                ${antonymItems.length > 0 ? `
                    <section class="dictionary-relation dictionary-relation--antonyms" aria-labelledby="dictionary-antonyms-title-${groupIndex + 1}">
                        <h5 id="dictionary-antonyms-title-${groupIndex + 1}" class="dictionary-relation__title">
                            <i class="fa-solid fa-not-equal" aria-hidden="true"></i>
                            Trái nghĩa
                        </h5>
                        <ul class="dictionary-relation__list">${renderItems(antonymItems)}</ul>
                    </section>
                ` : ''}
            </div>
        `;
    }

    function renderDictionarySenses(vocab) {
        const meaningGroups = splitDictionaryGroups(vocab.meaning);
        const examplesJaGroups = splitDictionaryGroups(vocab.examples_ja);
        const examplesViGroups = splitDictionaryGroups(vocab.examples_vi);
        const synonymGroups = parseDictionaryRelationGroups(vocab.synonyms);
        const antonymGroups = parseDictionaryRelationGroups(vocab.antonyms);
        const hasMultipleMeanings = meaningGroups.length > 1;

        if (meaningGroups.length === 0) {
            return `
                <section class="dictionary-senses" aria-labelledby="dictionary-meanings-title">
                    <div class="dictionary-senses__header">
                        <h4 id="dictionary-meanings-title">Các nghĩa</h4>
                    </div>
                    <p class="dictionary-empty">Chưa có nghĩa tiếng Việt cho từ này.</p>
                </section>
            `;
        }

        const senses = meaningGroups.map((meaningGroup, groupIndex) => {
            const japaneseExamples = splitDictionaryItems(examplesJaGroups[groupIndex]);
            const vietnameseExamples = splitDictionaryItems(examplesViGroups[groupIndex]);
            const exampleCount = Math.min(2, Math.max(japaneseExamples.length, vietnameseExamples.length));
            const summaryId = `dictionary-sense-summary-${groupIndex + 1}`;
            const bodyId = `dictionary-sense-body-${groupIndex + 1}`;
            const examples = Array.from({ length: exampleCount }, (_, exampleIndex) => {
                const japanese = japaneseExamples[exampleIndex] || '';
                const vietnamese = vietnameseExamples[exampleIndex] || '';

                return `
                    <li class="dictionary-example">
                        ${japanese ? `<p class="dictionary-example__japanese" lang="ja">${escapeHtml(japanese)}</p>` : ''}
                        ${vietnamese ? `<p class="dictionary-example__translation">${escapeHtml(vietnamese)}</p>` : ''}
                    </li>
                `;
            }).join('');

            return `
                <section class="dictionary-sense is-open">
                    <button
                        type="button"
                        id="${summaryId}"
                        class="dictionary-sense__summary"
                        data-dictionary-sense-toggle
                        aria-expanded="true"
                        aria-controls="${bodyId}"
                    >
                        ${hasMultipleMeanings ? `<span class="dictionary-sense__number">Nghĩa ${groupIndex + 1}</span>` : ''}
                        <span class="dictionary-sense__meaning">${escapeHtml(meaningGroup)}</span>
                        <i class="fa-solid fa-chevron-down dictionary-sense__icon" aria-hidden="true"></i>
                    </button>
                    <div
                        id="${bodyId}"
                        class="dictionary-sense__body"
                        role="region"
                        aria-labelledby="${summaryId}"
                        aria-hidden="false"
                    >
                        <div class="dictionary-sense__body-inner">
                            ${examples
                                ? `<div class="dictionary-examples">
                                    <p class="dictionary-examples__title">Ví dụ</p>
                                    <ol class="dictionary-examples__list">${examples}</ol>
                                </div>`
                                : '<p class="dictionary-empty">Chưa có ví dụ cho nghĩa này.</p>'}
                            ${renderDictionaryRelations(
                                synonymGroups[groupIndex],
                                antonymGroups[groupIndex],
                                groupIndex
                            )}
                        </div>
                    </div>
                </section>
            `;
        }).join('');

        return `
            <section class="dictionary-senses" aria-labelledby="dictionary-meanings-title">
                <div class="dictionary-senses__header">
                    <h4 id="dictionary-meanings-title">Các nghĩa</h4>
                </div>
                <div class="dictionary-senses__list">${senses}</div>
            </section>
        `;
    }

    function bindDictionarySenseToggles() {
        if (!resultCard) return;

        resultCard.querySelectorAll('[data-dictionary-sense-toggle]').forEach((toggle) => {
            toggle.addEventListener('click', () => {
                const sense = toggle.closest('.dictionary-sense');
                const bodyId = toggle.getAttribute('aria-controls');
                const body = bodyId ? document.getElementById(bodyId) : null;
                const isOpen = toggle.getAttribute('aria-expanded') === 'true';

                if (!sense || !body) return;

                toggle.setAttribute('aria-expanded', String(!isOpen));
                body.setAttribute('aria-hidden', String(isOpen));
                sense.classList.toggle('is-open', !isOpen);
            });
        });
    }

    function bindDictionaryRelationLookups() {
        if (!resultCard || !searchInput) return;

        resultCard.querySelectorAll('[data-dictionary-related-term]').forEach((term) => {
            term.addEventListener('click', () => {
                const word = term.getAttribute('data-lookup-word')?.trim();
                if (!word) return;

                searchInput.value = word;
                if (clearBtn) clearBtn.style.display = 'flex';
                performSearch();
            });
        });
    }

    // =========================================================
    // 3. LOGIC TÌM KIẾM TỪ ĐIỂN
    // =========================================================
    async function performSearch({ vocabId } = {}) {
        const query = searchInput.value.trim();
        if (!query) return;

        clearBtn.style.display = 'flex';
        if (historyDropdown) historyDropdown.style.display = 'none';
        closeSuggestions();
        cancelLookup();

        const request = new AbortController();
        lookupRequest = request;
        const params = new URLSearchParams({ q: query });
        if (vocabId) params.set('vocabId', vocabId);

        resultCard.hidden = false;
        resultCard.innerHTML = '<p class="lookup-loading">Đang tra cứu…</p>';

        const token = localStorage.getItem('token');
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        try {
            const response = await fetchWithAuth(`/api/dictionary/search?${params}`, { headers, signal: request.signal });
            const data = await response.json();
            if (request.signal.aborted) return;

            if (response.ok) {
                if (data.isTranslation) {
                    resultCard.innerHTML = `
                        <div class="ai-translation-result" style="text-align: left; background: #f8f9ff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 22px; box-shadow: 0 10px 25px rgba(108, 92, 231, 0.05); margin-top: 10px;">
                            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 18px; border-bottom: 1px solid #edf2f7; padding-bottom: 12px;">
                                <div style="background: #ffeef0; color: #ff4757; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 1.2em; box-shadow: 0 4px 8px rgba(255, 71, 87, 0.15);"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
                                <div>
                                    <h4 style="margin: 0; font-size: 1.1em; color: #2f3542; font-weight: 700;">Kết quả dịch thuật Gemini AI</h4>
                                    <span style="font-size: 0.75em; color: #747d8c; font-weight: 500;">Tự động nhận diện ngôn ngữ tra cứu</span>
                                </div>
                            </div>
                            <div class="translation-block" style="margin-bottom: 18px;">
                                <div style="font-size: 0.85em; color: #747d8c; font-weight: 600; margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                                    <div style="display: flex; align-items: center; gap: 6px;"><i class="fa-solid fa-language"></i> Văn bản gốc (${data.sourceLang}):</div>
                                    <button class="tts-btn dict-tts-btn tts-ja" id="btn-speak-original" data-tooltip="Nghe phát âm">
                                        <i class="fa-solid fa-volume-high"></i>
                                    </button>
                                </div>
                                <div style="font-size: 15px; color: #2f3542; line-height: 1.6; word-break: break-word; white-space: pre-wrap; font-family: 'Noto Sans JP', 'Inter', sans-serif; background: #ffffff; padding: 12px 16px; border-radius: 8px; border: 1px solid #edf2f7;">${escapeHtml(data.originalText)}</div>
                            </div>
                            ${data.han_tu ? `
                                <div class="dictionary-meta" aria-label="Thông tin từ vựng">
                                    <div class="dictionary-meta__item">
                                        <span class="dictionary-meta__label">Hán tự (Hán–Việt)</span>
                                        <strong class="dictionary-meta__value" lang="vi">${escapeHtml(data.han_tu)}</strong>
                                    </div>
                                </div>
                            ` : ''}
                            <div class="translation-block" style="border-top: 1px dashed #dfe4ea; padding-top: 18px;">
                                <div style="font-size: 0.85em; color: #747d8c; font-weight: 600; margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between; gap: 6px;">
                                    <div style="display: flex; align-items: center; gap: 6px;"><i class="fa-solid fa-circle-check"></i> Bản dịch AI (${data.targetLang}):</div>
                                    <button class="tts-btn dict-tts-btn tts-vi" id="btn-speak-translated" data-tooltip="Nghe phát âm">
                                        <i class="fa-solid fa-volume-high"></i>
                                    </button>
                                </div>
                                <div style="font-size: 16px; color: #10b981; font-weight: 700; line-height: 1.6; word-break: break-word; white-space: pre-wrap; font-family: 'Noto Sans JP', 'Inter', sans-serif; background: #f0fdf4; padding: 12px 16px; border-radius: 8px; border: 1px solid #d1fae5;">${escapeHtml(data.translatedText)}</div>
                            </div>
                        </div>
                    `;
                    // Đăng ký sự kiện click phát âm an toàn
                    document.getElementById('btn-speak-original').onclick = () => {
                        window.speakText(data.originalText, 'ja-JP');
                    };
                    document.getElementById('btn-speak-translated').onclick = () => {
                        window.speakText(data.translatedText, 'vi-VN');
                    };
                    return;
                }

                let displayCount = 1;

                if (token) {
                    displayCount = data.history ? data.history.search_count : 1;
                } else {
                    saveToLocalHistory(data.vocab.kanji, data.vocab.meaning, data.vocab);
                    const localHistory = JSON.parse(localStorage.getItem('local_search_history')) || [];
                    const localItem = localHistory.find(item => item.search_key === data.vocab.kanji);
                    displayCount = localItem ? localItem.search_count : 1;
                }
                refreshPracticeRecommendations();

                resultCard.innerHTML = `
                    <div class="dictionary-word-result">
                        <div class="furigana" lang="ja">${escapeHtml(data.vocab.reading || '')}</div>
                        <div class="word-header">
                            <div class="dictionary-word-heading">
                                <h3 class="word-title" lang="ja">${escapeHtml(data.vocab.kanji || '')}</h3>
                                <button type="button" class="tts-btn dict-tts-btn tts-ja" id="btn-speak-vocab" data-tooltip="Nghe phát âm">
                                    <i class="fa-solid fa-volume-high"></i>
                                </button>
                            </div>
                            <span class="tag-level" aria-label="Loại từ">${escapeHtml(data.vocab.type || 'Từ loại chưa xác định')}</span>
                        </div>
                        <div class="dictionary-meta" aria-label="Thông tin từ vựng">
                            <div class="dictionary-meta__item">
                                <span class="dictionary-meta__label">Hán tự (Hán–Việt)</span>
                                <strong class="dictionary-meta__value" lang="vi">${escapeHtml(data.vocab.han_tu || 'Chưa xác định')}</strong>
                            </div>
                            <div class="dictionary-meta__item">
                                <span class="dictionary-meta__label">Cấp độ JLPT</span>
                                <strong class="dictionary-meta__value dictionary-meta__value--jlpt">${escapeHtml(data.vocab.jlpt_level || 'Chưa xác định')}</strong>
                            </div>
                        </div>
                        <div class="word-details">
                            ${renderDictionarySenses(data.vocab)}
                            <hr class="dictionary-divider">
                            <p class="dictionary-search-count">
                                <i class="fa-solid fa-chart-simple" aria-hidden="true"></i> Bạn đã tra từ này <strong>${displayCount}</strong> lần.
                            </p>
                        </div>
                    </div>
                `;

                bindDictionarySenseToggles();
                bindDictionaryRelationLookups();

                // Đăng ký sự kiện click phát âm tiếng Nhật
                document.getElementById('btn-speak-vocab').onclick = () => {
                    window.speakText(data.vocab.kanji, 'ja-JP');
                };


                // Tích hợp khu vực Bình luận & Đóng góp ý nghĩa cộng đồng
                resultCard.insertAdjacentHTML('beforeend', `
                    <div class="vocab-community-section" style="margin-top: 25px; border-top: 1px solid #dfe4ea; padding-top: 20px;">
                        <div class="community-tabs" style="display: flex; gap: 15px; margin-bottom: 15px; border-bottom: 1px solid #edf2f7; padding-bottom: 8px;">
                            <button class="community-tab active" id="tab-comments-btn" style="background: none; border: none; font-weight: 600; padding: 5px 10px; cursor: pointer; color: #6c5ce7; border-bottom: 2px solid #6c5ce7; font-size: 0.95em; outline: none;">Bình luận</button>
                            <button class="community-tab" id="tab-suggest-btn" style="background: none; border: none; font-weight: 500; padding: 5px 10px; cursor: pointer; color: #747d8c; font-size: 0.95em; outline: none;">Đóng góp ngữ nghĩa</button>
                        </div>
                        
                        <div class="community-panel" id="panel-comments">
                            <div id="comments-list" style="max-height: 250px; overflow-y: auto; margin-bottom: 15px; padding-right: 5px;">
                                <p style="color: gray; font-size: 0.9em; font-style: italic;">Đang tải bình luận...</p>
                            </div>
                            <div class="comment-form" id="comment-form-container"></div>
                        </div>
                        
                        <div class="community-panel" id="panel-suggest" style="display: none;">
                            <div class="suggest-meaning-form" id="suggest-form-container"></div>
                        </div>
                    </div>
                `);

                // Thiết lập chuyển đổi Tabs bình luận / đề xuất
                const tabCommentsBtn = document.getElementById('tab-comments-btn');
                const tabSuggestBtn = document.getElementById('tab-suggest-btn');
                const panelComments = document.getElementById('panel-comments');
                const panelSuggest = document.getElementById('panel-suggest');

                if (tabCommentsBtn && tabSuggestBtn) {
                    tabCommentsBtn.onclick = () => {
                        tabCommentsBtn.classList.add('active');
                        tabCommentsBtn.style.color = '#6c5ce7';
                        tabCommentsBtn.style.borderBottom = '2px solid #6c5ce7';
                        tabCommentsBtn.style.fontWeight = '600';

                        tabSuggestBtn.classList.remove('active');
                        tabSuggestBtn.style.color = '#747d8c';
                        tabSuggestBtn.style.borderBottom = 'none';
                        tabSuggestBtn.style.fontWeight = '500';

                        panelComments.style.display = 'block';
                        panelSuggest.style.display = 'none';
                    };

                    tabSuggestBtn.onclick = () => {
                        tabSuggestBtn.classList.add('active');
                        tabSuggestBtn.style.color = '#6c5ce7';
                        tabSuggestBtn.style.borderBottom = '2px solid #6c5ce7';
                        tabSuggestBtn.style.fontWeight = '600';

                        tabCommentsBtn.classList.remove('active');
                        tabCommentsBtn.style.color = '#747d8c';
                        tabCommentsBtn.style.borderBottom = 'none';
                        tabCommentsBtn.style.fontWeight = '500';

                        panelComments.style.display = 'none';
                        panelSuggest.style.display = 'block';
                    };
                }

                // Gọi tải bình luận & form
                loadCommunitySection(data.vocab.id, data.vocab.kanji);

            } else {
                resultCard.innerHTML = `<p style="color: #eb4d4b; font-weight: 500;">${data.message || 'Không tìm thấy từ này!'}</p>`;
            }
        } catch (error) {
            if (!request.signal.aborted) {
                resultCard.innerHTML = '<p style="color: #eb4d4b;">Lỗi mất kết nối! Hãy kiểm tra Server.</p>';
            }
        } finally {
            if (lookupRequest === request) lookupRequest = null;
        }
    }

    // Hàm lấy bình luận & vẽ form tương tác cộng đồng
    async function loadCommunitySection(vocabId, kanji) {
        const commentsList = document.getElementById('comments-list');
        const commentFormContainer = document.getElementById('comment-form-container');
        const suggestFormContainer = document.getElementById('suggest-form-container');
        const token = localStorage.getItem('token');

        if (!commentsList || !commentFormContainer || !suggestFormContainer) return;

        // 1. Tải bình luận từ API
        try {
            const res = await fetch(`/api/dictionary/vocab/${vocabId}/comments`);
            const cData = await res.json();
            if (cData.success && cData.comments.length > 0) {
                commentsList.innerHTML = cData.comments.map(c => {
                    const avatarContent = c.avatar
                        ? `<img src="${c.avatar}" style="width: 32px; height: 32px; border-radius: 50%; object-fit: cover;">`
                        : `<div style="width: 32px; height: 32px; border-radius: 50%; background: #6c5ce7; color: white; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 0.85em;">${c.username.charAt(0).toUpperCase()}</div>`;

                    return `
                        <div class="comment-item" style="display: flex; gap: 10px; margin-bottom: 12px; align-items: flex-start; text-align: left;">
                            ${avatarContent}
                            <div class="comment-bubble" style="background: #f1f2f6; border-radius: 12px; padding: 8px 12px; flex: 1;">
                                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                    <strong style="font-size: 0.85em; color: #2f3542;">${c.username}</strong>
                                    <span style="font-size: 0.75em; color: #a4b0be;">${new Date(c.created_at).toLocaleString('vi-VN')}</span>
                                </div>
                                <div style="font-size: 0.9em; color: #57606f; line-height: 1.4; white-space: pre-wrap;">${c.content}</div>
                            </div>
                        </div>
                    `;
                }).join('');
            } else {
                commentsList.innerHTML = `<p style="color: gray; font-size: 0.9em; font-style: italic; text-align: center; padding: 15px 0;">Chưa có bình luận nào cho từ vựng này. Hãy thảo luận đầu tiên!</p>`;
            }
        } catch (err) {
            commentsList.innerHTML = `<p style="color: red; font-size: 0.85em;">Lỗi tải bình luận từ hệ thống.</p>`;
        }

        // 2. Điền form dựa trên trạng thái Đăng nhập
        if (token) {
            commentFormContainer.innerHTML = `
                <div style="display: flex; gap: 10px; width: 100%; box-sizing: border-box;">
                    <input type="text" id="comment-input" class="auth-input" placeholder="Viết bình luận của bạn..." style="margin-bottom: 0; flex: 1;" autocomplete="off">
                    <button id="btn-submit-comment" class="btn-fill" style="background: #6c5ce7; color: white; border: none; border-radius: 8px; padding: 0 15px; cursor: pointer; font-weight: 600; font-size: 0.9em;">Gửi</button>
                </div>
            `;
            suggestFormContainer.innerHTML = `
                <p style="font-size: 0.9em; color: #747d8c; margin-bottom: 10px; text-align: left;">Đóng góp nghĩa mới, nghĩa chuyên ngành hoặc ngữ cảnh thực tế của từ <strong>${kanji}</strong>:</p>
                <div style="display: flex; flex-direction: column; gap: 10px; width: 100%; box-sizing: border-box;">
                    <textarea id="suggest-input" class="auth-input" placeholder="Nhập ý nghĩa đóng góp..." style="min-height: 80px; resize: vertical; margin-bottom: 0; padding: 10px; width: 100%; box-sizing: border-box; font-family: inherit; font-size: 0.9em;"></textarea>
                    <button id="btn-submit-suggest" class="btn-fill" style="align-self: flex-end; background: #6c5ce7; color: white; border: none; border-radius: 8px; padding: 8px 16px; cursor: pointer; font-weight: 600; font-size: 0.9em;">Gửi đóng góp</button>
                </div>
            `;

            // Lắng nghe nút Gửi Bình luận
            document.getElementById('btn-submit-comment').onclick = async () => {
                const commentVal = document.getElementById('comment-input').value.trim();
                if (!commentVal) return;
                try {
                    const response = await fetchWithAuth(`/api/dictionary/vocab/${vocabId}/comments`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ content: commentVal })
                    });
                    if (response.ok) {
                        showToast("Đã gửi bình luận thành công!");
                        loadCommunitySection(vocabId, kanji);
                    } else {
                        const errData = await response.json();
                        showToast(errData.error || "Gửi bình luận thất bại", "error");
                    }
                } catch (err) {
                    showToast("Lỗi kết nối máy chủ", "error");
                }
            };

            // Lắng nghe nút Gửi Đề xuất nghĩa
            document.getElementById('btn-submit-suggest').onclick = async () => {
                const suggestVal = document.getElementById('suggest-input').value.trim();
                if (!suggestVal) return;
                try {
                    const response = await fetchWithAuth(`/api/dictionary/vocab/${vocabId}/suggestions`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ suggested_meaning: suggestVal })
                    });
                    if (response.ok) {
                        showToast("Góp ý đã được gửi! Đang chờ Quản trị viên phê duyệt.");
                        document.getElementById('suggest-input').value = '';
                    } else {
                        const errData = await response.json();
                        showToast(errData.error || "Gửi góp ý thất bại", "error");
                    }
                } catch (err) {
                    showToast("Lỗi kết nối máy chủ", "error");
                }
            };

        } else {
            const loginPrompt = `
                <p style="text-align: center; color: #747d8c; font-size: 0.9em; padding: 12px; background: #f1f2f6; border-radius: 8px; margin: 0; box-sizing: border-box; width: 100%;">
                    Vui lòng <a href="#" class="com-login-trigger" style="color: #6c5ce7; font-weight: bold; text-decoration: none;">Đăng nhập</a> để bình luận hoặc đóng góp ngữ nghĩa.
                </p>
            `;
            commentFormContainer.innerHTML = loginPrompt;
            suggestFormContainer.innerHTML = loginPrompt;

            document.querySelectorAll('.com-login-trigger').forEach(el => {
                el.onclick = (e) => {
                    e.preventDefault();
                    if (typeof openAuthModal === 'function') openAuthModal(true);
                };
            });
        }
    }

    lookupForm.addEventListener('submit', (event) => {
        event.preventDefault();
        performSearch();
    });

    document.getElementById('dictionary-view').addEventListener('click', (event) => {
        const button = event.target.closest('[data-lookup-term]');
        if (!button) return;
        searchInput.value = button.dataset.lookupTerm;
        searchInput.focus();
        performSearch({ vocabId: button.dataset.lookupVocabId });
    });

    // =========================================================
    // 4. GỢI Ý (SUGGEST) VÀ BÀN PHÍM
    // =========================================================
    if (searchInput) {
        searchInput.addEventListener('keydown', function (e) {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Escape') {
                closeSuggestions();
                if (historyDropdown) historyDropdown.style.display = 'none';
                return;
            }
            let items = [];
            const isSuggestOpen = suggestDropdown && suggestDropdown.style.display === 'block';
            const isHistoryOpen = historyDropdown && historyDropdown.style.display === 'block';

            if (isSuggestOpen) items = suggestList.querySelectorAll('.suggest-item');
            else if (isHistoryOpen) items = historyListContainer.querySelectorAll('.history-lookup');

            if (items && items.length > 0) {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    currentFocus++;
                    if (currentFocus >= items.length) currentFocus = 0;
                    setActiveItem(items);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    currentFocus--;
                    if (currentFocus < 0) currentFocus = items.length - 1;
                    setActiveItem(items);
                } else if (e.key === 'Enter' && items[currentFocus]) {
                    e.preventDefault();
                    items[currentFocus].click();
                }
            }
        });

        function setActiveItem(items) {
            items.forEach(item => item.classList.remove('active-suggest'));
            if (currentFocus >= 0 && currentFocus < items.length) {
                const activeItem = items[currentFocus];
                activeItem.classList.add('active-suggest');
                const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                activeItem.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
            }
        }

        function renderSuggestions(data, append = false) {
            if (!data.length) return;
            const markup = data.map(item => `
                <button type="button" class="suggest-item" data-word="${escapeHtml(item.kanji)}" data-vocab-id="${escapeHtml(item.id)}">
                    <span class="s-icon"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></span>
                    <span class="s-content">
                        <span class="s-header">
                            <span class="s-kanji" lang="ja">${escapeHtml(item.kanji)}</span>
                            <span class="s-reading" lang="ja">${escapeHtml(item.reading)}</span>
                        </span>
                        <span class="s-meaning">${escapeHtml(item.meaning)}</span>
                    </span>
                </button>
            `).join('');
            if (append) suggestList.insertAdjacentHTML('beforeend', markup);
            else suggestList.innerHTML = markup;
            if (historyDropdown) historyDropdown.style.display = 'none';
            suggestDropdown.style.display = 'block';
        }

        suggestList.addEventListener('click', (event) => {
            const item = event.target.closest('.suggest-item');
            if (!item) return;
            searchInput.value = item.dataset.word;
            searchInput.focus();
            performSearch({ vocabId: item.dataset.vocabId });
        });

        function onSearchInput(e) {
            closeSuggestions();
            cancelLookup();
            const query = e.target.value.trim();

            clearBtn.style.display = query.length > 0 ? 'flex' : 'none';

            if (query.length === 0) {
                window.loadSearchHistory(); // Đã đẩy lên Object Window để gọi từ đâu cũng được
                return;
            }

            if (historyDropdown) historyDropdown.style.display = 'none';

            if (e.isComposing) return;
            suggestTimer = setTimeout(async () => {
                const request = new AbortController();
                suggestionRequest = request;
                const url = `/api/dictionary/suggest?q=${encodeURIComponent(query)}`;
                const isCurrent = () => !request.signal.aborted && searchInput.value.trim() === query;
                try {
                    const res = await fetch(`${url}&mode=primary`, { signal: request.signal });
                    if (!res.ok) return;
                    const data = await res.json();
                    if (!isCurrent()) return;
                    renderSuggestions(data);

                    if (res.headers.get('X-Dictionary-Has-Related') === '1') {
                        const relatedResponse = await fetch(`${url}&mode=related`, { signal: request.signal });
                        if (!relatedResponse.ok) return;
                        const related = await relatedResponse.json();
                        if (isCurrent()) renderSuggestions(related.slice(0, 8 - data.length), true);
                    }
                } catch (err) {
                    if (!request.signal.aborted) console.error("Lỗi gợi ý:", err);
                } finally {
                    if (suggestionRequest === request) suggestionRequest = null;
                }
            }, 180);
        }

        searchInput.addEventListener('input', onSearchInput);
        searchInput.addEventListener('compositionend', onSearchInput);

        searchInput.addEventListener('focus', () => {
            const query = searchInput.value.trim();
            if (query.length === 0) {
                if (suggestDropdown) suggestDropdown.style.display = 'none';
                window.loadSearchHistory();
            }
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            closeSuggestions();
            cancelLookup();
            searchInput.value = '';
            resultCard.hidden = true;
            clearBtn.style.display = 'none';
            searchInput.focus();
            if (historyDropdown) historyDropdown.style.display = 'none';
        });
    }

    // =========================================================
    // 5. LỊCH SỬ TÌM KIẾM
    // =========================================================
    const LOCAL_HISTORY_KEY = 'local_search_history';
    const EXPIRY_DAYS = 7;

    // Biến loadSearchHistory thành biến global để global-util có thể gọi khi đăng xuất
    window.loadSearchHistory = async function () {
        const token = localStorage.getItem('token');
        let historyData = [];

        if (token) {
            try {
                const response = await fetchWithAuth('/api/history', {
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                if (response.ok) {
                    historyData = await response.json();
                } else {
                    // Xử lý token hết hạn (xóa dữ liệu ảo và dùng offline)
                    localStorage.removeItem('token');
                    localStorage.removeItem('username');
                    localStorage.removeItem('avatar');
                    if (typeof checkLoginStatus === 'function') checkLoginStatus();
                    refreshPracticeRecommendations();
                    cleanupLocalHistory();
                    historyData = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
                }
            } catch (e) {
                historyData = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
            }
        } else {
            cleanupLocalHistory();
            historyData = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
        }

        if (searchInput.value.trim()) return;
        if (!historyData || historyData.length === 0) {
            if (historyDropdown) historyDropdown.style.display = 'none';
            return;
        }

        try {
            // Lấy tối đa 20 từ gần nhất
            const displayData = historyData.slice(0, 20);

            historyListContainer.innerHTML = displayData.map(item => `
                <div class="history-item" data-word="${escapeHtml(item.search_key)}">
                    <button class="history-lookup" type="button">
                        <i class="fa-solid fa-clock-rotate-left s-icon" aria-hidden="true"></i>
                        <span class="s-content">
                            <span class="history-word">${escapeHtml(item.search_key)}</span>
                            ${item.meaning ? `<span class="history-meaning">${escapeHtml(item.meaning)}</span>` : ''}
                        </span>
                        <span class="history-count">${escapeHtml(String(item.search_count ?? 0))} lần</span>
                    </button>
                    <button class="delete-history-btn" type="button" aria-label="Xóa ${escapeHtml(item.search_key)} khỏi lịch sử">✕</button>
                </div>
            `).join('');

            // Đã xóa bỏ đoạn code JS tự tạo thêm nút Xem Tất Cả dư thừa ở đây!

            if (historyDropdown) {
                historyDropdown.style.display = 'block';
                if (suggestDropdown) suggestDropdown.style.display = 'none';
            }

            setupHistoryEvents(!!localStorage.getItem('token'));
        } catch (error) {
            if (historyDropdown) historyDropdown.style.display = 'none';
        }
    };

    function setupHistoryEvents(isLoggedIn) {
        historyListContainer.querySelectorAll('.history-lookup').forEach(button => {
            button.addEventListener('click', () => {
                searchInput.value = button.closest('.history-item').dataset.word;
                searchInput.focus();
                performSearch();
            });
        });

        historyListContainer.querySelectorAll('.delete-history-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const word = btn.closest('.history-item').dataset.word;

                if (isLoggedIn) {
                    await fetchWithAuth(`/api/history/${encodeURIComponent(word)}`, {
                        method: 'DELETE',
                        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                    });
                } else {
                    deleteLocalHistoryItem(word);
                }
                window.loadSearchHistory();
                refreshPracticeRecommendations();
            });
        });
    }

    function saveToLocalHistory(word, meaning, vocabulary) {
        let history = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
        const now = Date.now();
        const existingIndex = history.findIndex(item => item.search_key === word);
        const practiceEntry = window.NihongoPractice?.dictionaryEntry(vocabulary) ?? null;

        if (existingIndex > -1) {
            history[existingIndex].search_count += 1;
            history[existingIndex].last_searched = now;
            if (meaning) history[existingIndex].meaning = meaning; // Cập nhật nghĩa nếu có
            if (practiceEntry || !history[existingIndex].practiceEntry) history[existingIndex].practiceEntry = practiceEntry;
        } else {
            // Lưu thêm thuộc tính meaning
            history.unshift({
                search_key: word, meaning: meaning || '', search_count: 1, last_searched: now, practiceEntry
            });
        }

        // Đảm bảo trong kho chỉ lưu tối đa 20 từ gần nhất
        if (history.length > 20) history.pop();
        localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(history));
    }

    function cleanupLocalHistory() {
        let history = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
        const now = Date.now();
        const expiryMs = EXPIRY_DAYS * 24 * 60 * 60 * 1000;
        const filteredHistory = history.filter(item => (now - new Date(item.last_searched).getTime()) < expiryMs);
        localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(filteredHistory));
    }

    function deleteLocalHistoryItem(word) {
        let history = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
        history = history.filter(item => item.search_key !== word);
        localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(history));
    }

    const practice = window.NihongoPractice;
    const practicePanel = document.querySelector('.dictionary-practice');
    let recommendationRequest;
    let recommendationToken;
    let renderedRecommendation;

    function renderPractice({ featured, topics }) {
        const previous = JSON.stringify({ featured, topics });
        if (previous === renderedRecommendation) return;
        renderedRecommendation = previous;
        const featuredButton = practicePanel.querySelector('.practice-lookup');
        if (featuredButton.dataset.lookupTerm !== featured.word) practicePanel.querySelector('.practice-meaning').open = false;
        featuredButton.dataset.lookupTerm = featured.word;
        featuredButton.dataset.lookupVocabId = featured.id || '';
        featuredButton.querySelector('span').textContent = featured.word;
        practicePanel.querySelector('#practice-word-heading span').textContent = featured.exampleJa ? 'Một từ, một câu' : 'Từ nên ôn';
        practicePanel.querySelector('.practice-word').textContent = featured.word;
        practicePanel.querySelector('.practice-reason').textContent = featured.reason;
        const example = practicePanel.querySelector('.practice-example');
        example.textContent = featured.exampleJa;
        example.hidden = !featured.exampleJa;
        practicePanel.querySelector('.practice-reading').textContent = featured.reading;
        practicePanel.querySelector('.practice-definition').textContent = (featured.reading ? ' · ' : '') + featured.meaning;
        const translation = practicePanel.querySelector('.practice-translation');
        translation.textContent = featured.exampleVi;
        translation.hidden = !featured.exampleVi;

        const list = practicePanel.querySelector('.practice-topics');
        const focusedWord = list.contains(document.activeElement) && document.activeElement.dataset.lookupTerm;
        let matchingButton;
        const rows = topics.map(topic => {
            const row = document.createElement('div');
            const label = document.createElement('dt');
            const words = document.createElement('dd');
            label.textContent = topic.label;
            for (const entry of topic.words) {
                const button = document.createElement('button');
                button.type = 'button';
                button.lang = 'ja';
                button.textContent = entry.word;
                button.dataset.lookupTerm = entry.word;
                button.dataset.lookupVocabId = entry.id || '';
                if (focusedWord === entry.word) matchingButton = button;
                words.append(button);
            }
            row.append(label, words);
            return row;
        });
        list.replaceChildren(...rows);
        if (focusedWord) (matchingButton || list.querySelector('button'))?.focus({ preventScroll: true });
    }

    function renderGuestPractice() {
        let signals = [];
        try {
            const history = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
            signals = history.filter(item => Date.now() - new Date(item.last_searched).getTime() < EXPIRY_DAYS * 86400000)
                .map(practice.lookupSignal);
        } catch {
            // Ignore malformed history and keep the public suggestions available.
        }
        renderPractice(practice.buildRecommendations({ signals }));
    }

    async function refreshPracticeRecommendations() {
        if (!practice || !practicePanel) return;
        const token = localStorage.getItem('token');
        recommendationRequest?.abort();
        recommendationRequest = null;
        if (token !== recommendationToken) {
            recommendationToken = token;
            renderPractice(practice.buildRecommendations());
        }
        if (!token) {
            renderGuestPractice();
            return;
        }

        const request = new AbortController();
        recommendationRequest = request;
        const options = { signal: request.signal, cache: 'no-store' };
        try {
            const response = await fetchWithAuth('/api/dictionary/recommendations', options);
            if (!response.ok) return;
            const recommendation = await response.json();
            const currentToken = localStorage.getItem('token');
            if (!request.signal.aborted && currentToken && options.headers.Authorization === `Bearer ${currentToken}`) {
                recommendationToken = currentToken;
                renderPractice(recommendation);
            }
        } catch {
            // An interrupted request or unavailable API leaves the current suggestions usable.
        } finally {
            if (recommendationRequest === request) {
                recommendationRequest = null;
                if (recommendationToken !== localStorage.getItem('token')) refreshPracticeRecommendations();
            }
        }
    }

    document.addEventListener('nihongo:auth-changed', refreshPracticeRecommendations);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) refreshPracticeRecommendations();
    });
    window.addEventListener('pageshow', (event) => {
        if (event.persisted) refreshPracticeRecommendations();
    });
    window.addEventListener('storage', (event) => {
        if (event.key === 'token' || event.key === LOCAL_HISTORY_KEY || event.key === null) refreshPracticeRecommendations();
    });
    refreshPracticeRecommendations();

    // Xử lý ẩn bảng khi nhấp ra ngoài (Áp dụng chung)
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-box')) {
            if (historyDropdown) historyDropdown.style.display = 'none';
            closeSuggestions();
        }
    });

    // Check liên kết khi tải trang
    const pendingSearch = sessionStorage.getItem('pending_search');
    if (pendingSearch && searchInput) {
        searchInput.value = pendingSearch;
        sessionStorage.removeItem('pending_search');
        clearBtn.style.display = 'flex';
        performSearch();
    }
});
