// const fetch = require('node-fetch').default || global.fetch; // Đảm bảo dùng fetch chuẩn

// Helper trích xuất thẻ XML đơn giản không cần thư viện ngoài
function extractTag(xml, tagName) {
    const regex = new RegExp(`<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
    const match = xml.match(regex);
    if (match) {
        let content = match[1];
        return content.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
    }
    return '';
}

// Xử lý làm sạch chuỗi HTML
function cleanText(str) {
    if (!str) return '';
    return str
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/<[^>]*>/g, '') // loại bỏ các thẻ HTML để lấy văn bản thuần
        .trim();
}

// Giữ lại cấu trúc HTML gốc (bóc tách CDATA) để Frontend tự xử lý hiển thị an toàn
function keepHTML(str) {
    if (!str) return '';
    return str
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .trim();
}

// ==========================================
// LÕI 1: BỘ PHÂN TÍCH RSS CHO NHK EASIER (N5, N4)
// (GIỮ NGUYÊN 100% CODE CỦA BẠN ĐỂ ĐẢM BẢO HOẠT ĐỘNG TỐT)
// ==========================================
function parseRSS(xmlString) {
    const items = [];
    const isAtom = xmlString.includes('<entry>');
    const entries = isAtom
        ? xmlString.match(/<entry>([\s\S]*?)<\/entry>/g)
        : xmlString.match(/<item>([\s\S]*?)<\/item>/g);

    if (entries) {
        for (const entryXml of entries) {
            let title = extractTag(entryXml, 'title');
            let link = '';

            // Bắt buộc tìm link trỏ đến bài báo gốc (rel="alternate"), bỏ qua link rác
            if (isAtom) {
                const linkMatch = entryXml.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/i) || entryXml.match(/<link[^>]*href="([^"]+)"/i);
                if (linkMatch) link = linkMatch[1];
            } else {
                link = extractTag(entryXml, 'link');
            }

            // Quét thêm thẻ content:encoded để không bỏ sót nội dung/ảnh bị giấu
            let description = isAtom
                ? (extractTag(entryXml, 'summary') || extractTag(entryXml, 'content'))
                : (extractTag(entryXml, 'content:encoded') || extractTag(entryXml, 'description'));

            let pubDate = isAtom
                ? (extractTag(entryXml, 'updated') || extractTag(entryXml, 'published'))
                : (extractTag(entryXml, 'pubDate') || extractTag(entryXml, 'dc:date') || extractTag(entryXml, 'date'));

            // 1. TRÍCH XUẤT HÌNH ẢNH (Làm trước để làm cơ sở lấy Audio)
            let imageUrl = '';
            const imageRegex = /\.(jpg|jpeg|png|gif|webp)(?:\?.*)?$/i;

            const enclosureMatchImg = entryXml.match(/<enclosure[^>]*url=["']([^"']+)["']/i) || entryXml.match(/<enclosure[^>]*href=["']([^"']+)["']/i);
            if (enclosureMatchImg && imageRegex.test(enclosureMatchImg[1])) {
                imageUrl = enclosureMatchImg[1];
            }

            if (!imageUrl) {
                const mediaMatch = entryXml.match(/<media:thumbnail[^>]*url=["']([^"']+)["']/i) ||
                    entryXml.match(/<media:content[^>]*url=["']([^"']+)["']/i);
                if (mediaMatch && imageRegex.test(mediaMatch[1])) {
                    imageUrl = mediaMatch[1];
                }
            }

            if (!imageUrl && description) {
                const imgMatch = description.match(/<img[^>]*src=["']([^"']+)["']/i);
                if (imgMatch && imageRegex.test(imgMatch[1])) {
                    imageUrl = imgMatch[1];
                }
            }

            if (!imageUrl) {
                const anyUrlMatch = entryXml.match(/https?:\/\/[^"\s>]+\.(?:jpg|jpeg|png|gif|webp)/i);
                if (anyUrlMatch) {
                    imageUrl = anyUrlMatch[0];
                }
            }

            // 2. TRÍCH XUẤT ÂM THANH BẰNG TUYỆT CHIÊU SUY LUẬN
            let audioUrl = '';

            // Bước 2.1: Quét bạo lực (Brute-force) tìm đuôi mp3 trong toàn bộ XML (Đề phòng báo khác có)
            const mp3Match = entryXml.match(/["']([^"']*\.mp3(?:[?#][^"']*)?)["']/i);
            if (mp3Match) {
                audioUrl = mp3Match[1];
            }

            // Bước 2.2: TUYỆT CHIÊU HACK NHK EASIER
            if (!audioUrl && imageUrl && (link.includes('nhkeasier') || imageUrl.includes('nhkeasier'))) {
                audioUrl = imageUrl.replace('/jpg/', '/mp3/').replace(/\.(jpg|jpeg|png)$/i, '.mp3');
            }

            // Bước 2.3: Vá lỗi thiếu tên miền
            if (audioUrl) {
                if (audioUrl.startsWith('/')) {
                    audioUrl = 'https://nhkeasier.com' + audioUrl;
                } else if (!audioUrl.startsWith('http')) {
                    audioUrl = 'https://nhkeasier.com/media/mp3/' + audioUrl.split('/').pop();
                }
            }

            items.push({
                title: cleanText(title),
                link: link.trim(),
                description: keepHTML(description),
                pubDate: cleanText(pubDate),
                imageUrl: imageUrl || '',
                audioUrl: audioUrl || '' // Trả về link Audio hoàn hảo!
            });
        }
    }
    return items;
}

// Fallback an toàn: Lấy trực tiếp từ JSON API của NHK Easy News
async function fetchNHKEasyJSONFallback() {
    try {
        console.log("⚠️ Đang sử dụng phương án dự phòng lấy tin NHK Easy từ JSON API...");
        const response = await fetch('https://www3.nhk.or.jp/news/easy/news-list.json');
        if (!response.ok) throw new Error("Không thể tải NHK Easy JSON");

        const data = await response.json();

        let articles = [];
        if (Array.isArray(data)) {
            articles = data;
        } else if (data && typeof data === 'object') {
            const keys = Object.keys(data).sort().reverse();
            for (const key of keys) {
                if (Array.isArray(data[key])) {
                    articles = articles.concat(data[key]);
                }
            }
        }

        return articles.slice(0, 15).map(item => {
            const newsId = item.news_id;
            const imgUri = item.news_web_image_uri;
            const voiceUri = item.news_web_voice_uri;

            const imageUrl = imgUri && imgUri.startsWith('http')
                ? imgUri
                : (imgUri ? `https://www3.nhk.or.jp/news/easy/${newsId}/${imgUri}` : '');

            const audioUrl = voiceUri && voiceUri.startsWith('http')
                ? voiceUri
                : (voiceUri ? `https://www3.nhk.or.jp/news/easy/${newsId}/${voiceUri}` : '');

            const link = `https://www3.nhk.or.jp/news/easy/${newsId}/${newsId}.html`;

            return {
                title: item.title || '',
                link: link,
                description: item.title_with_ruby || 'Đọc báo tiếng Nhật đơn giản giúp cải thiện từ vựng và ngữ pháp.',
                pubDate: item.news_prearranged_time || '',
                imageUrl: imageUrl,
                audioUrl: audioUrl
            };
        });
    } catch (err) {
        console.error("Lỗi khi tải dự phòng NHK Easy JSON:", err.message);
        return [];
    }
}

// ==========================================
// LÕI 2: BỘ XỬ LÝ GNEWS API (CHO N3 - N1 THEO CHUYÊN MỤC)
// ==========================================
async function fetchGNewsAPI(category) {
    const apiKey = process.env.GNEWS_API_KEY;

    if (!apiKey) {
        throw new Error("Chưa cấu hình GNEWS_API_KEY trong biến môi trường (.env)");
    }

    const allowedCategories = ['entertainment', 'business', 'nation', 'technology'];
    let finalCategory = category ? category.toLowerCase() : 'entertainment';
    if (!allowedCategories.includes(finalCategory)) {
        finalCategory = 'entertainment';
    }

    // 🛠️ ĐÃ SỬA: Chỉnh max=10 để tuân thủ tuyệt đối luật của gói GNews Free, tránh bị chặn API
    const url = `https://gnews.io/api/v4/top-headlines?category=${finalCategory}&lang=ja&country=jp&max=10&apikey=${apiKey}`;

    console.log(`📡 Đang tải GNews API cho chuyên mục: ${finalCategory}...`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Lỗi GNews HTTP ${response.status}`);

    const data = await response.json();

    if (data.articles && data.articles.length > 0) {
        return data.articles.map(item => ({
            title: item.title,
            link: item.url,
            description: `<p>${item.description}</p>`,
            pubDate: item.publishedAt,
            imageUrl: item.image || '',
            audioUrl: ''
        }));
    }
    return [];
}


// ==========================================
// BỘ ĐỊNH TUYẾN CHÍNH (MAIN CONTROLLER)
// ==========================================
exports.getRSSNews = async (req, res) => {
    const level = req.query.level ? req.query.level.toUpperCase() : 'N5-N4';

    // 🔴 NHÁNH 1: DÀNH CHO NHÓM N3 - N1 HOẶC TƯƠNG THÍCH CŨ (SỬ DỤNG GNEWS API THEO CATEGORY)
    if (level === 'N3-N1' || ['N3', 'N2', 'N1'].includes(level)) {
        const category = req.query.category || 'entertainment';
        try {
            const gnewsItems = await fetchGNewsAPI(category);
            if (gnewsItems.length > 0) {
                return res.json({ success: true, level, category, source: `GNews API (Google News Japan - ${category})`, items: gnewsItems });
            } else {
                return res.status(500).json({ success: false, error: `Không có dữ liệu trả về từ GNews cho chuyên mục ${category}.` });
            }
        } catch (err) {
            console.error(`❌ Lỗi GNews cho chuyên mục ${category}:`, err.message);
            return res.status(500).json({ success: false, error: "Không thể kết nối đến máy chủ tin tức GNews." });
        }
    }

    // 🟢 NHÁNH 2: DÀNH CHO N5, N4 (SỬ DỤNG RSS NHK EASIER HOÀN TOÀN NHƯ CŨ)
    const rssUrl = 'https://nhkeasier.com/feed/';
    try {
        console.log(`📡 Đang tải RSS Feed cho cấp độ ${level}: ${rssUrl}`);
        const response = await fetch(rssUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            timeout: 8000
        });

        if (!response.ok) {
            throw new Error(`Lỗi kết nối RSS (${response.status})`);
        }

        const xmlString = await response.text();
        const newsItems = parseRSS(xmlString);

        // 🛠️ ĐÃ SỬA: Bổ sung 'N5-N4' vào điều kiện kích hoạt Fallback
        if (newsItems.length === 0 && (level === 'N5-N4' || level === 'N5' || level === 'N4')) {
            const fallbackItems = await fetchNHKEasyJSONFallback();
            return res.json({ success: true, level, source: 'NHK Easy JSON API', items: fallbackItems });
        }

        res.json({ success: true, level, source: rssUrl, items: newsItems });
    } catch (err) {
        console.error(`❌ Lỗi khi tải RSS cho cấp độ ${level}:`, err.message);

        // 🛠️ ĐÃ SỬA: Bổ sung 'N5-N4' vào điều kiện kích hoạt Fallback
        if (level === 'N5-N4' || level === 'N5' || level === 'N4') {
            const fallbackItems = await fetchNHKEasyJSONFallback();
            if (fallbackItems.length > 0) {
                return res.json({ success: true, level, source: 'NHK Easy JSON API (Fallback)', items: fallbackItems });
            }
        }

        res.status(500).json({
            success: false,
            error: `Không thể kết nối hoặc phân tích nguồn tin RSS cấp độ ${level}. Vui lòng thử lại sau.`
        });
    }
};