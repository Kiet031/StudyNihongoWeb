/* =========================================================
   SCRIPT.JS - LOGIC ĐẶC THÙ (TỪ ĐIỂN, TÌM KIẾM, LỊCH SỬ)
   Ghi chú: Đảm bảo file này được nhúng SAU global-util.js
========================================================= */

document.addEventListener('DOMContentLoaded', async () => {
    await window.authSession.ready;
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
    const handwriting = window.initDictionaryHandwriting?.(searchInput, () => {
        closeSuggestions();
        if (historyDropdown) historyDropdown.style.display = 'none';
    });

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
        resultCard.setAttribute('aria-busy', 'true');
        resultCard.innerHTML = window.NihongoMotion
            ? window.NihongoMotion.skeleton(1, 'Đang tra cứu…')
            : '<p class="lookup-loading">Đang tra cứu…</p>';

        try {
            const response = await fetchWithAuth(`/api/dictionary/search?${params}`, { signal: request.signal });
            const data = await response.json();
            if (request.signal.aborted) return;

            if (response.ok) {
                if (data.isTranslation) {
                    resultCard.innerHTML = `
                        <div class="ai-translation-result">
                            <div class="ai-translation-head">
                                <span class="ai-translation-icon" aria-hidden="true"><i class="fa-solid fa-wand-magic-sparkles"></i></span>
                                <div>
                                    <h4>Kết quả dịch thuật Gemini AI</h4>
                                    <span>Tự động nhận diện ngôn ngữ tra cứu</span>
                                </div>
                            </div>
                            <div class="translation-block">
                                <div class="translation-label">
                                    <span><i class="fa-solid fa-language" aria-hidden="true"></i> Văn bản gốc (${escapeHtml(data.sourceLang)}):</span>
                                    <button class="tts-btn dict-tts-btn tts-ja" id="btn-speak-original" data-tooltip="Nghe phát âm" aria-label="Nghe văn bản gốc">
                                        <i class="fa-solid fa-volume-high" aria-hidden="true"></i>
                                    </button>
                                </div>
                                <div class="translation-text">${escapeHtml(data.originalText)}</div>
                            </div>
                            ${data.han_tu ? `
                                <div class="dictionary-meta" aria-label="Thông tin từ vựng">
                                    <div class="dictionary-meta__item">
                                        <span class="dictionary-meta__label">Hán tự (Hán–Việt)</span>
                                        <strong class="dictionary-meta__value" lang="vi">${escapeHtml(data.han_tu)}</strong>
                                    </div>
                                </div>
                            ` : ''}
                            <div class="translation-block translation-block--result">
                                <div class="translation-label">
                                    <span><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Bản dịch AI (${escapeHtml(data.targetLang)}):</span>
                                    <button class="tts-btn dict-tts-btn tts-vi" id="btn-speak-translated" data-tooltip="Nghe phát âm" aria-label="Nghe bản dịch">
                                        <i class="fa-solid fa-volume-high" aria-hidden="true"></i>
                                    </button>
                                </div>
                                <div class="translation-text">${escapeHtml(data.translatedText)}</div>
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

                if (window.authSession.isSignedIn()) {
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
                                <h3 class="word-title ds-kanji" lang="ja">${escapeHtml(data.vocab.kanji || '')}</h3>
                                <button type="button" class="tts-btn dict-tts-btn tts-ja" id="btn-speak-vocab" data-tooltip="Nghe phát âm" aria-label="Nghe phát âm">
                                    <i class="fa-solid fa-volume-high" aria-hidden="true"></i>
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
                    <div class="vocab-community-section">
                        <div class="community-tabs" role="group" aria-label="Cộng đồng">
                            <button type="button" class="community-tab active" id="tab-comments-btn" aria-controls="panel-comments" aria-pressed="true">Bình luận</button>
                            <button type="button" class="community-tab" id="tab-suggest-btn" aria-controls="panel-suggest" aria-pressed="false">Đóng góp ngữ nghĩa</button>
                        </div>

                        <div class="community-panel" id="panel-comments">
                            <div id="comments-list" class="comments-list">
                                <p class="community-note">Đang tải bình luận...</p>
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
                    const selectCommunityTab = (showComments) => {
                        tabCommentsBtn.classList.toggle('active', showComments);
                        tabCommentsBtn.setAttribute('aria-pressed', String(showComments));
                        tabSuggestBtn.classList.toggle('active', !showComments);
                        tabSuggestBtn.setAttribute('aria-pressed', String(!showComments));
                        panelComments.style.display = showComments ? 'block' : 'none';
                        panelSuggest.style.display = showComments ? 'none' : 'block';
                    };
                    tabCommentsBtn.onclick = () => selectCommunityTab(true);
                    tabSuggestBtn.onclick = () => selectCommunityTab(false);
                }

                // Gọi tải bình luận & form
                loadCommunitySection(data.vocab.id, data.vocab.kanji);

            } else {
                resultCard.innerHTML = `<p class="lookup-message"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> ${escapeHtml(data.message || 'Không tìm thấy từ này!')}</p>`;
            }
        } catch (error) {
            if (!request.signal.aborted) {
                resultCard.innerHTML = '<p class="lookup-message lookup-message--error"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Lỗi mất kết nối! Hãy kiểm tra Server.</p>';
            }
        } finally {
            if (lookupRequest === request) {
                lookupRequest = null;
                resultCard.removeAttribute('aria-busy');
            }
        }
    }

    // Hàm lấy bình luận & vẽ form tương tác cộng đồng
    async function loadCommunitySection(vocabId, kanji) {
        const commentsList = document.getElementById('comments-list');
        const commentFormContainer = document.getElementById('comment-form-container');
        const suggestFormContainer = document.getElementById('suggest-form-container');
        const token = window.authSession.isSignedIn();

        if (!commentsList || !commentFormContainer || !suggestFormContainer) return;

        // 1. Tải bình luận từ API
        try {
            const res = await fetch(`/api/dictionary/vocab/${vocabId}/comments`);
            const cData = await res.json();
            if (cData.success && cData.comments.length > 0) {
                commentsList.innerHTML = cData.comments.map(c => {
                    const avatar = window.safeMediaUrl(c.avatar);
                    const avatarContent = avatar
                        ? `<img class="comment-avatar" src="${escapeHtml(avatar)}" width="32" height="32" alt="">`
                        : `<span class="comment-avatar" aria-hidden="true">${escapeHtml(c.username.charAt(0).toUpperCase())}</span>`;

                    return `
                        <div class="comment-item">
                            ${avatarContent}
                            <div class="comment-bubble">
                                <div class="comment-meta">
                                    <strong>${escapeHtml(c.username)}</strong>
                                    <span>${new Date(c.created_at).toLocaleString('vi-VN')}</span>
                                </div>
                                <div class="comment-text">${escapeHtml(c.content)}</div>
                            </div>
                        </div>
                    `;
                }).join('');
            } else {
                commentsList.innerHTML = `<p class="community-note community-note--empty">Chưa có bình luận nào cho từ vựng này. Hãy thảo luận đầu tiên!</p>`;
            }
        } catch (err) {
            commentsList.innerHTML = `<p class="community-note community-note--error">Lỗi tải bình luận từ hệ thống.</p>`;
        }

        // 2. Điền form dựa trên trạng thái Đăng nhập
        if (token) {
            commentFormContainer.innerHTML = `
                <div class="comment-compose">
                    <input type="text" id="comment-input" class="auth-input" placeholder="Viết bình luận của bạn..." aria-label="Bình luận" autocomplete="off">
                    <button type="button" id="btn-submit-comment" class="btn-fill">Gửi</button>
                </div>
            `;
            suggestFormContainer.innerHTML = `
                <p class="community-note">Đóng góp nghĩa mới, nghĩa chuyên ngành hoặc ngữ cảnh thực tế của từ <strong lang="ja">${escapeHtml(kanji)}</strong>:</p>
                <div class="suggest-compose">
                    <textarea id="suggest-input" class="auth-input" placeholder="Nhập ý nghĩa đóng góp..." aria-label="Ý nghĩa đóng góp"></textarea>
                    <button type="button" id="btn-submit-suggest" class="btn-fill">Gửi đóng góp</button>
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
                <p class="community-login">
                    Vui lòng <a href="#" class="com-login-trigger">Đăng nhập</a> để bình luận hoặc đóng góp ngữ nghĩa.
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
        handwriting?.close(false);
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

            if (handwriting?.isOpen()) return;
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
            if (handwriting?.isOpen()) return;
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
        const token = window.authSession.isSignedIn();
        let historyData = [];

        if (token) {
            try {
                const response = await fetchWithAuth('/api/search-history?limit=30');

                if (response.ok) {
                    historyData = await response.json();
                } else {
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

        if (searchInput.value.trim() || handwriting?.isOpen()) return;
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

            setupHistoryEvents(!!window.authSession.isSignedIn());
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
                    await fetchWithAuth(`/api/search-history/${encodeURIComponent(word)}`, {
                        method: 'DELETE'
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
    let recommendationRevision;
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
        const revision = window.authSession.revision();
        recommendationRequest?.abort();
        recommendationRequest = null;
        if (revision !== recommendationRevision) {
            recommendationRevision = revision;
            renderPractice(practice.buildRecommendations());
        }
        if (!window.authSession.isSignedIn()) {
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
            if (!request.signal.aborted && revision === window.authSession.revision()) {
                renderPractice(recommendation);
            }
        } catch {
            // An interrupted request or unavailable API leaves the current suggestions usable.
        } finally {
            if (recommendationRequest === request) {
                recommendationRequest = null;
                if (revision !== window.authSession.revision()) refreshPracticeRecommendations();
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
        if (event.key === LOCAL_HISTORY_KEY || event.key === null) refreshPracticeRecommendations();
    });
    refreshPracticeRecommendations();

    // BÀI TẬP MỖI NGÀY: chuỗi ngày học và lối vào bài hôm nay (index.html #home-daily). Không tải được thì ẩn cả khối.
    function setupHomeDaily() {
        const block = document.getElementById('home-daily');
        if (!block || !window.NihongoStreak) return;
        const body = document.getElementById('home-daily-streak');
        const go = document.getElementById('home-daily-go');
        let request = 0;

        async function load() {
            const mine = ++request;
            try {
                await window.authSession?.ready;
                let streak = null;
                if (window.authSession?.isSignedIn()) {
                    const response = await window.fetchWithAuth('/api/daily-exercise/streak');
                    if (!response.ok) throw new Error(`Không tải được chuỗi ngày (${response.status}).`);
                    streak = await response.json();
                }
                if (mine !== request) return;
                window.NihongoStreak.render(body, streak, streak ? '' : 'Mỗi bài 10 câu, làm bao nhiêu bài tùy thích. Đăng nhập để có chuỗi ngày học.');
                go.classList.toggle('is-done', Boolean(streak?.doneToday));
                go.firstElementChild.textContent = streak?.doneToday ? 'Làm thêm bài nữa' : 'Làm bài hôm nay';
                block.hidden = false;
                block.removeAttribute('aria-busy');
            } catch {
                if (mine === request) block.hidden = true;
            }
        }
        window.addEventListener('pageshow', event => { if (event.persisted) load(); });
        document.addEventListener('nihongo:auth-changed', load);
        load();
    }
    setupHomeDaily();

    // =========================================================
    // ÔN TẬP HÔM NAY: the desk calendar between the lookup and the tools (index.html #home-review, style.css 2b).
    // The queue comes from Global/review-due.js (shared with the set list); a visitor sees a labelled example.
    // =========================================================
    function setupHomeReview() {
        const block = document.getElementById('home-review');
        if (!block || !window.NihongoReviewDue) return;
        const byId = id => document.getElementById(id);
        const cards = [...block.querySelectorAll('.home-review-card')];
        const seal = block.querySelector('.home-review-seal');
        const sample = block.querySelector('.home-review-sample');
        const number = byId('home-review-number');
        const go = byId('home-review-go');
        const login = byId('home-review-login');
        const sets = byId('home-review-sets');
        const reviewHref = go.getAttribute('href');
        const setsHref = sets.getAttribute('href');
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
        const fx = window.SakugaFX;
        const STAMPED_KEY = 'nihongo.homeReview.stamped';
        const EXAMPLE = [['猫', 'Ví dụ · N5'], ['水', 'Ví dụ · N5'], ['山', 'Ví dụ · N5']];
        let request = 0;
        let shown = false;
        let counting = 0;
        let sparkAt = 0;

        // A card's word: its front sanitized as on review.html, in an inert template, then the first field's text only.
        function frontWord(html) {
            const template = document.createElement('template');
            template.innerHTML = window.safeFlashcardHtml(html || '');
            const root = template.content;
            return (root.firstElementChild?.textContent ?? root.textContent).trim().split(/\s*\n\s*/)[0];
        }
        const sizeOf = word => { const length = Array.from(word).length; return length <= 3 ? '' : length <= 6 ? 'md' : 'sm'; };

        function fill(list) {
            cards.forEach((card, i) => {
                const [word = '', deck = ''] = list[i] || [];
                const face = card.querySelector('.home-review-word');
                face.textContent = word;
                face.dataset.size = sizeOf(word);
                card.querySelector('.home-review-deck').textContent = deck;
            });
        }

        // The number counts up from 0 the first time it appears (the screen reader gets the sentence, not the digits).
        function countTo(target) {
            cancelAnimationFrame(counting);
            const start = performance.now();
            const tick = now => {
                const k = Math.min(1, (now - start) / 700);
                number.textContent = Math.round(target * (1 - (1 - k) ** 3));
                if (k < 1) counting = requestAnimationFrame(tick);
            };
            number.textContent = '0';
            counting = requestAnimationFrame(tick);
        }

        function stampOnce() {
            let stamped = true;
            try { stamped = sessionStorage.getItem(STAMPED_KEY) === '1'; sessionStorage.setItem(STAMPED_KEY, '1'); } catch { /* storage blocked: no stamp */ }
            seal.classList.toggle('is-stamping', !stamped && !reduce.matches);
        }

        function render(state, { due = 0, tomorrow = 0, list = [] } = {}) {
            const minutes = window.NihongoReviewDue.minutes(due);
            const copy = {
                due: { heading: 'Ôn tập hôm nay', number: due, what: 'thẻ đang chờ bạn ôn hôm nay', note: `Ước lượng khoảng ${minutes} phút`,
                    summary: `${due} thẻ cần ôn hôm nay, khoảng ${minutes} phút.`, go: 'Ôn ngay', href: reviewHref },
                done: { heading: 'Đã ôn xong hôm nay', number: tomorrow, what: 'thẻ hẹn ôn vào ngày mai', note: 'Ôn đúng hẹn giúp bạn nhớ lâu hơn.',
                    summary: `Đã ôn xong hôm nay. Ngày mai có ${tomorrow} thẻ cần ôn.`, go: 'Học bộ thẻ mới', href: setsHref },
                // also what a reader sees whose next cards fall after tomorrow: the API counts only today and tomorrow
                empty: { heading: 'Ôn tập hôm nay', number: 0, what: 'thẻ cần ôn hôm nay', note: 'Thẻ bạn học sẽ được hẹn ngày ôn lại, đúng lúc sắp quên.',
                    summary: 'Chưa có thẻ nào cần ôn hôm nay. Thẻ bạn học sẽ được hẹn ngày ôn lại, đúng lúc sắp quên.', go: 'Tạo hoặc học bộ thẻ', href: setsHref },
                guest: { heading: 'Ôn tập hôm nay', number: 12, what: 'thẻ đến hạn, ví dụ minh họa', note: 'Đăng nhập để thẻ bạn học được hẹn ngày ôn.',
                    summary: 'Ví dụ minh họa: 12 thẻ đến hạn. Đăng nhập để ôn tập theo lịch của bạn.' },
                error: { heading: 'Ôn tập hôm nay', number: '–', what: 'Chưa tải được lịch ôn', note: 'Mở trang ôn tập để xem lại.',
                    summary: 'Chưa tải được lịch ôn. Mở trang ôn tập để xem lại.', go: 'Mở trang ôn tập', href: reviewHref }
            }[state];
            const first = !shown;
            const moving = first && !reduce.matches && (state === 'due' || state === 'guest');
            shown = true;
            block.dataset.state = state;
            block.removeAttribute('aria-busy');
            byId('home-review-heading').textContent = copy.heading;
            byId('home-review-what').textContent = copy.what;
            block.querySelector('.home-review-note > span').textContent = copy.note;
            byId('home-review-summary').textContent = copy.summary;
            number.dataset.digits = String(copy.number).length;
            cancelAnimationFrame(counting);
            if (moving && typeof copy.number === 'number') countTo(copy.number);
            else number.textContent = copy.number;
            go.hidden = state === 'guest';
            login.hidden = state !== 'guest';
            if (copy.go) {
                go.firstElementChild.textContent = copy.go;
                go.setAttribute('href', copy.href);
            }
            sets.hidden = state !== 'due' && state !== 'guest';   // one way forward when there is nothing to review, or the queue failed to load
            sample.hidden = state !== 'guest';
            seal.hidden = state !== 'done';
            if (state === 'done') stampOnce();
            fill(state === 'due' ? list : state === 'guest' ? EXAMPLE : state === 'empty' ? [['?', '']] : []);
            block.classList.toggle('is-entering', moving);
            if (first) block.classList.toggle('is-peeking', moving && state === 'due');
        }

        async function load() {
            const mine = ++request;
            try {
                const data = await window.NihongoReviewDue.load(3);
                if (mine !== request) return;
                if (!data.signedIn) return render('guest');
                const list = data.cards.map(card => [frontWord(card.frontHTML), String(card.setTitle ?? '')]);
                render(data.due ? 'due' : data.tomorrow ? 'done' : 'empty', { ...data, list });
            } catch {
                if (mine === request) render('error');
            }
        }

        // A small sakuga glint at the corner of "Ôn ngay" when the pointer or the keyboard reaches it.
        function spark(button) {
            if (!fx || fx.calm || !['due', 'guest'].includes(block.dataset.state)) return;
            const now = performance.now();
            if (now - sparkAt < 1200) return;
            sparkAt = now;
            const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
            Object.assign(fx.P, { fill: token('--ds-surface'), shade: token('--ds-paper-grid'), line: token('--ds-ink'), accent: token('--ds-shu'), ink: token('--ds-ink') });
            const corner = fx.at(button, 1, 0);
            fx.kira(corner.x - 8, corner.y + 4, { r: 9, life: 0.5 });
            fx.ticks(corner.x - 8, corner.y + 4, { n: 3, r: 12, len: 10, dir: -0.8, life: 0.34 });
        }
        for (const button of [go, login]) {
            button.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') spark(button); });
            button.addEventListener('focus', () => { if (button.matches(':focus-visible')) spark(button); });
        }

        login.addEventListener('click', () => window.openAuthModal?.(true));

        // "Ôn ngay": the cards fly into the button, then the review page opens (all within 300 ms).
        go.addEventListener('click', event => {
            if (block.dataset.state !== 'due' || reduce.matches || event.button !== 0
                || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            const target = go.getBoundingClientRect();
            cards.forEach((card, i) => {
                const box = card.getBoundingClientRect();
                const dx = target.left + target.width / 2 - (box.left + box.width / 2);
                const dy = target.top + target.height / 2 - (box.top + box.height / 2);
                card.animate([
                    { transform: getComputedStyle(card).transform },
                    { transform: `translate(${dx}px, ${dy}px) rotate(${12 - i * 8}deg) scale(0.2)` }
                ], { duration: 220, delay: (cards.length - 1 - i) * 20, easing: 'cubic-bezier(0.5, 0, 0.75, 0)', fill: 'forwards' });
            });
            setTimeout(() => {
                if (fx && !fx.calm) {
                    const middle = fx.at(go);
                    fx.ticks(middle.x, middle.y, { n: 4, r: 18, len: 12, dir: -Math.PI / 2, fan: 0.5, life: 0.3 });
                }
            }, 240);
            setTimeout(() => window.location.assign(go.href), 280);
        });

        // Back from the review page: the flown cards come home and the count is fresh.
        window.addEventListener('pageshow', event => {
            if (!event.persisted) return;
            cards.forEach(card => card.getAnimations().forEach(animation => animation.cancel()));
            load();
        });
        document.addEventListener('nihongo:auth-changed', load);
        load();
    }
    setupHomeReview();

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

// NGHE QUA VIDEO: a video a day on the small television (index.html #home-video, style.css 3b).
// Outside the block above because it does not wait for the sign-in.
(() => {
    const block = document.getElementById('home-video');
    if (!block || !window.HananoVideos) return;
    const { load, setTitle, lengthOf, pictureOf } = window.HananoVideos;
    const byId = id => document.getElementById('home-video-' + id);

    load().then(videos => {
        if (!videos.length) return;
        const now = new Date();
        const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);   // turns at the reader's own midnight
        const video = videos[day % videos.length];
        const level = document.createElement('b');
        const youtube = document.createElement('img');
        const picture = pictureOf(video, '20rem');
        level.textContent = video.levels.join(' · ');
        Object.assign(youtube, { src: './VideoUI/youtube.svg', alt: 'YouTube', width: 20, height: 14 });
        picture.addEventListener('load', () => picture.classList.add('is-on'));

        byId('reason').textContent = 'Video hôm nay';
        byId('watch').href = `./VideoUI/video.html?v=${encodeURIComponent(video.youtubeId)}`;
        byId('screen').append(picture);
        byId('meta').append(level, ' ', lengthOf(video));
        setTitle(byId('title'), video.title);
        byId('intro').textContent = video.intro;
        byId('channel').append(youtube, ' ', video.channel);
        if (videos.length > 1) byId('all').firstElementChild.textContent = `Xem cả ${videos.length} video`;
    }).catch(() => { /* the card still opens the page, which says what is wrong */ });
})();
