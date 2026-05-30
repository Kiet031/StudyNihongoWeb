/* =========================================================
   SCRIPT.JS - LOGIC ĐẶC THÙ (TỪ ĐIỂN, TÌM KIẾM, LỊCH SỬ)
   Ghi chú: Đảm bảo file này được nhúng SAU global-util.js
========================================================= */

document.addEventListener('DOMContentLoaded', () => {
    // =========================================================
    // 1. TABS NAVIGATION (CHUYỂN TRANG)
    // =========================================================
    const navItems = document.querySelectorAll('.nav-item[data-target]');
    const viewSections = document.querySelectorAll('.view-section');
    const sidebar = document.getElementById('app-sidebar');
    const sidebarOverlay = document.getElementById('sidebar-overlay');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            navItems.forEach(nav => nav.classList.remove('active'));
            viewSections.forEach(view => view.classList.remove('active'));
            item.classList.add('active');
            
            const targetId = item.getAttribute('data-target');
            document.getElementById(targetId).classList.add('active');

            // Đóng sidebar trên mobile
            if (sidebar) sidebar.classList.remove('show');
            if (sidebarOverlay) sidebarOverlay.classList.remove('show');
        });
    });

    // =========================================================
    // 2. KHAI BÁO BIẾN TÌM KIẾM
    // =========================================================
    const searchBtn = document.querySelector('.search-btn');
    const searchInput = document.querySelector('.search-input');
    const resultCard = document.querySelector('.result-card');
    const clearBtn = document.querySelector('.clear-btn');
    const searchIcon = document.querySelector('.search-icon');
    
    const suggestDropdown = document.getElementById('suggest-dropdown');
    const suggestList = document.getElementById('suggest-list');
    const historyDropdown = document.getElementById('history-dropdown');
    const historyListContainer = document.getElementById('history-list');

    let suggestTimer; 
    let currentFocus = -1; 

    if(resultCard) resultCard.style.display = 'none';

    // =========================================================
    // 3. LOGIC TÌM KIẾM TỪ ĐIỂN
    // =========================================================
    async function performSearch() {
        const query = searchInput.value.trim();
        if (!query) return;

        if (historyDropdown) historyDropdown.style.display = 'none';
        if (suggestDropdown) suggestDropdown.style.display = 'none';
        
        resultCard.style.display = 'block';
        resultCard.innerHTML = '<p>Đang tra cứu...</p>';

        const token = localStorage.getItem('token');
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        try {
            const response = await fetchWithAuth(`http://localhost:3000/api/dictionary/search?q=${encodeURIComponent(query)}`, { headers });
            const data = await response.json();

            if (response.ok) {
                let displayCount = 1;

                if (token) {
                    displayCount = data.history ? data.history.search_count : 1;
                } else {
                    saveToLocalHistory(data.vocab.kanji); 
                    const localHistory = JSON.parse(localStorage.getItem('local_search_history')) || [];
                    const localItem = localHistory.find(item => item.search_key === data.vocab.kanji);
                    displayCount = localItem ? localItem.search_count : 1;
                }

                resultCard.innerHTML = `
                    <div class="furigana">${data.vocab.reading || ''}</div>
                    <div class="word-header">
                        <h3 class="word-title">${data.vocab.kanji}</h3>
                        <span class="tag-level">${data.vocab.type || 'Từ vựng'}</span>
                    </div>
                    <div class="word-details">
                        <p><strong>Hán Việt:</strong> ${data.vocab.hanviet || 'Không có'}</p>
                        <p><strong>Ý nghĩa:</strong> ${data.vocab.meaning}</p>
                        <hr style="border: 0; border-top: 1px dashed #dfe4ea; margin: 20px 0;">
                        <p style="color: #747d8c; font-size: 0.9em; line-height: 1.5;">
                            📊 Bạn đã tra từ này <strong>${displayCount}</strong> lần.
                        </p>
                    </div>
                `;
            } else {
                resultCard.innerHTML = `<p style="color: #eb4d4b; font-weight: 500;">${data.message || 'Không tìm thấy từ này!'}</p>`;
            }
        } catch (error) {
            resultCard.innerHTML = '<p style="color: #eb4d4b;">Lỗi mất kết nối! Hãy kiểm tra Server.</p>';
        }
    }

    if(searchBtn) searchBtn.addEventListener('click', performSearch);
    if(searchIcon) searchIcon.addEventListener('click', performSearch);

    // =========================================================
    // 4. GỢI Ý (SUGGEST) VÀ BÀN PHÍM
    // =========================================================
    if (searchInput) {
        searchInput.addEventListener('keydown', function(e) {
            let items = [];
            const isSuggestOpen = suggestDropdown && suggestDropdown.style.display === 'block';
            const isHistoryOpen = historyDropdown && historyDropdown.style.display === 'block';
            
            if (isSuggestOpen) items = suggestList.querySelectorAll('.suggest-item');
            else if (isHistoryOpen) items = historyListContainer.querySelectorAll('.history-item');
            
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
                } else if (e.key === 'Enter') {
                    if (currentFocus > -1) {
                        e.preventDefault(); 
                        items[currentFocus].click(); 
                    } else {
                        performSearch();
                    }
                }
            } else if (e.key === 'Enter') {
                performSearch();
            }
        });

        function setActiveItem(items) {
            items.forEach(item => item.classList.remove('active-suggest'));
            if (currentFocus >= 0 && currentFocus < items.length) {
                const activeItem = items[currentFocus];
                activeItem.classList.add('active-suggest');
                activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }

        searchInput.addEventListener('input', (e) => {
            currentFocus = -1; 
            const query = e.target.value.trim();
            
            clearBtn.style.display = query.length > 0 ? 'flex' : 'none';

            if (query.length === 0) {
                clearTimeout(suggestTimer); 
                if (suggestDropdown) suggestDropdown.style.display = 'none'; 
                window.loadSearchHistory(); // Đã đẩy lên Object Window để gọi từ đâu cũng được
                return;
            }

            if (historyDropdown) historyDropdown.style.display = 'none';

            clearTimeout(suggestTimer);
            suggestTimer = setTimeout(async () => {
                if (searchInput.value.trim().length === 0) return;
                try {
                    const res = await fetchWithAuth(`http://localhost:3000/api/dictionary/suggest?q=${encodeURIComponent(query)}`);
                    const data = await res.json();

                    if (data.length > 0 && searchInput.value.trim().length > 0) {
                        if (historyDropdown) historyDropdown.style.display = 'none'; 
                        
                        suggestDropdown.style.display = 'block';
                        suggestList.innerHTML = data.map(item => `
                            <div class="suggest-item" data-word="${item.kanji}">
                                <span class="s-icon">🔍</span>
                                <div class="s-content">
                                    <div class="s-header">
                                        <span class="s-kanji">${item.kanji}</span>
                                        <span class="s-reading">${item.reading || ''}</span>
                                    </div>
                                    <div class="s-meaning">${item.meaning}</div>
                                </div>
                            </div>
                        `).join('');

                        document.querySelectorAll('.suggest-item').forEach(el => {
                            el.addEventListener('click', () => {
                                searchInput.value = el.getAttribute('data-word');
                                suggestDropdown.style.display = 'none';
                                performSearch();
                            });
                        });
                    } else {
                        suggestDropdown.style.display = 'none';
                    }
                } catch (err) { console.error("Lỗi gợi ý:", err); }
            }, 300);
        });

        searchInput.addEventListener('focus', () => {
            const query = searchInput.value.trim();
            if (query.length === 0) {
                if (suggestDropdown) suggestDropdown.style.display = 'none';
                window.loadSearchHistory(); 
            }
        });
    }

    if(clearBtn) {
        clearBtn.addEventListener('click', () => {
            searchInput.value = '';            
            clearBtn.style.display = 'none';    
            searchInput.focus();                
            if (suggestDropdown) suggestDropdown.style.display = 'none';
            if (historyDropdown) historyDropdown.style.display = 'none';
        });
    }

    // =========================================================
    // 5. LỊCH SỬ TÌM KIẾM
    // =========================================================
    const LOCAL_HISTORY_KEY = 'local_search_history';
    const EXPIRY_DAYS = 7;

    // Biến loadSearchHistory thành biến global để global-util có thể gọi khi đăng xuất
    window.loadSearchHistory = async function() {
        const token = localStorage.getItem('token');
        let historyData = [];

        if (token) {
            try {
                const response = await fetchWithAuth('http://localhost:3000/api/history', {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                
                if (response.ok) {
                    historyData = await response.json();
                } else {
                    // Xử lý token hết hạn (xóa dữ liệu ảo và dùng offline)
                    localStorage.removeItem('token');
                    localStorage.removeItem('username');
                    localStorage.removeItem('avatar');
                    if(typeof checkLoginStatus === 'function') checkLoginStatus();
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

        if (!historyData || historyData.length === 0) {
            if (historyDropdown) historyDropdown.style.display = 'none'; 
            return; 
        }

        try {
            historyListContainer.innerHTML = historyData.map(item => `
                <div class="history-item" data-word="${item.search_key}">
                    <div>
                        <span class="history-icon"><i class="fa-solid fa-clock-rotate-left"></i></span>
                        <span class="history-word">${item.search_key}</span>
                    </div>
                    <div class="history-actions">
                        <span class="history-count">${item.search_count} lần</span>
                        <span class="delete-history-btn" data-word="${item.search_key}" title="Xóa lịch sử">✕</span>
                    </div>
                </div>
            `).join('');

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
        document.querySelectorAll('.history-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (e.target.classList.contains('delete-history-btn')) return;
                searchInput.value = item.getAttribute('data-word');
                historyDropdown.style.display = 'none'; 
                clearBtn.style.display = 'flex';        
                performSearch();
            });
        });

        document.querySelectorAll('.delete-history-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const word = btn.getAttribute('data-word');

                if (isLoggedIn) {
                    await fetchWithAuth(`http://localhost:3000/api/history/${encodeURIComponent(word)}`, {
                        method: 'DELETE',
                        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
                    });
                } else {
                    deleteLocalHistoryItem(word);
                }
                window.loadSearchHistory(); 
            });
        });
    }

    function saveToLocalHistory(word) {
        let history = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY)) || [];
        const now = Date.now();
        const existingIndex = history.findIndex(item => item.search_key === word);

        if (existingIndex > -1) {
            history[existingIndex].search_count += 1;
            history[existingIndex].last_searched = now;
        } else {
            history.unshift({ search_key: word, search_count: 1, last_searched: now });
        }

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

    // Xử lý ẩn bảng khi nhấp ra ngoài (Áp dụng chung)
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.search-box')) {
            if (historyDropdown) historyDropdown.style.display = 'none';
            if (suggestDropdown) suggestDropdown.style.display = 'none';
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