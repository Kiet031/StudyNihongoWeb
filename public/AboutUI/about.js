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
                const gmailEl = document.getElementById('about-gmail');

                const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

                if (githubEl && settings.github_url) {
                    githubEl.href = settings.github_url;
                } else if (githubEl) {
                    githubEl.style.display = 'none';
                }
                if (facebookEl && settings.facebook_url) {
                    facebookEl.href = settings.facebook_url;
                } else if (facebookEl) {
                    facebookEl.style.display = 'none';
                }
                if (websiteEl && settings.website_url) {
                    websiteEl.href = settings.website_url;
                } else if (websiteEl) {
                    websiteEl.style.display = 'none';
                }
                if (gmailEl && settings.contact_gmail) {
                    if (isMobile) {
                        gmailEl.href = `mailto:${settings.contact_gmail}`;
                        gmailEl.removeAttribute('target');
                        gmailEl.style.display = 'flex';
                    } else {
                        gmailEl.href = `https://mail.google.com/mail/?view=cm&fs=1&to=${settings.contact_gmail}`;
                        gmailEl.setAttribute('target', '_blank');
                        gmailEl.style.display = 'flex';
                    }
                } else if (gmailEl) {
                    gmailEl.style.display = 'none';
                }
            }
        } catch (error) {
            console.error("Lỗi khi lấy thông tin liên kết giới thiệu:", error);
        }
    }
});
