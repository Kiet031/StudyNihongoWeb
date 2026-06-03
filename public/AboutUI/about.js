/* =========================================================
   ABOUT.JS - LOGIC XỬ LÝ TRANG GIỚI THIỆU (DYNAMIC ABOUT)
========================================================= */

document.addEventListener('DOMContentLoaded', () => {
    loadSocialLinks();

    async function loadSocialLinks() {
        try {
            const response = await fetch('/api/auth/settings');
            if (response.ok) {
                const data = await response.json();
                const settings = data.settings;

                const githubEl = document.getElementById('about-github');
                const facebookEl = document.getElementById('about-facebook');
                const websiteEl = document.getElementById('about-website');

                if (githubEl && settings.github_url) {
                    githubEl.href = settings.github_url;
                }
                if (facebookEl && settings.facebook_url) {
                    facebookEl.href = settings.facebook_url;
                }
                if (websiteEl && settings.website_url) {
                    websiteEl.href = settings.website_url;
                }
            }
        } catch (error) {
            console.error("Lỗi khi lấy thông tin liên kết giới thiệu:", error);
        }
    }
});
