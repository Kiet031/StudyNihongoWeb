// Shows the contact address an admin set in "Cấu hình hệ thống". Without one, the link stays on the About page.
fetch('/api/auth/settings').then(response => response.json()).then(({ settings }) => {
    if (!settings?.contact_gmail) return;
    const contact = document.getElementById('privacy-contact');
    contact.href = `mailto:${settings.contact_gmail}`;
    contact.textContent = settings.contact_gmail;
}).catch(() => {});
