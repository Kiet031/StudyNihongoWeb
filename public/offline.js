// Service worker trả trang này tại đúng địa chỉ người học định mở, nên tải lại là mở lại trang đó.
(() => {
    const retry = () => {
        if (window.location.pathname === '/offline.html') window.location.replace('/index.html');
        else window.location.reload();
    };
    document.getElementById('offline-retry').addEventListener('click', retry);
    window.addEventListener('online', retry);
})();
