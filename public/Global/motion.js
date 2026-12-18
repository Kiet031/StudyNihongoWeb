/* Genkō shared motion helpers. Pair with Global/motion.css (imported by nihongo.css).
   Load with <script src="../Global/motion.js" defer></script>.
   - Reveals [data-reveal] and [data-reveal-stagger] children once, as they scroll into view,
     including elements rendered later by page scripts.
   - NihongoMotion.show / hide / toggle animate elements that use the `hidden` attribute.
   - NihongoMotion.skeleton(count) returns loading placeholder markup. */
(function () {
    'use strict';

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const REVEAL_SELECTOR = '[data-reveal], [data-reveal-stagger] > *';

    function cssNumber(name, fallback) {
        const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
        return Number.isFinite(value) ? value : fallback;
    }

    function revealNow(el) {
        el.classList.add('is-revealed');
    }

    let observer = null;

    function track(el) {
        if (el.classList.contains('is-revealed') || el.dataset.dsTracked) return;
        el.dataset.dsTracked = '';
        const group = el.parentElement && el.parentElement.closest('[data-reveal-stagger]');
        if (group && el.parentElement === group) {
            const max = cssNumber('--ds-stagger-max', 8);
            el.style.setProperty('--ds-i', String(Math.min([...group.children].indexOf(el), max)));
        }
        if (observer) observer.observe(el);
        else revealNow(el);
    }

    function scan(root) {
        if (root.nodeType !== Node.ELEMENT_NODE) return;
        if (root.matches(REVEAL_SELECTOR)) track(root);
        root.querySelectorAll(REVEAL_SELECTOR).forEach(track);
    }

    function startReveal() {
        if (!('IntersectionObserver' in window)) return; // shortcut: old browsers just show content, no animation
        observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                revealNow(entry.target);
                observer.unobserve(entry.target);
            });
        }, { threshold: 0 }); // any inset or ratio can strand the last element on a page that cannot scroll further

        scan(document.body);
        new MutationObserver((records) => {
            records.forEach((record) => record.addedNodes.forEach(scan));
        }).observe(document.body, { childList: true, subtree: true });

        // Hide-before-reveal styles apply only from here on, so a script failure above never hides content.
        document.documentElement.classList.add('ds-motion');
    }

    function finish(el, className, done) {
        let settled = false;
        const end = () => {
            if (settled) return;
            settled = true;
            el.classList.remove(className);
            el.removeEventListener('animationend', onEnd);
            if (done) done();
        };
        const onEnd = (event) => { if (event.target === el) end(); };
        el.addEventListener('animationend', onEnd);
        // Safety net: if no animation runs (display: none parent, reduced motion), still settle.
        setTimeout(end, cssNumber('--ds-duration-slow', 400) + 100);
    }

    function show(el) {
        if (!el || !el.hidden) return;
        el.classList.remove('ds-leaving');
        el.hidden = false;
        if (reducedMotion.matches) return;
        el.classList.add('ds-entering');
        finish(el, 'ds-entering');
    }

    function hide(el) {
        if (!el || el.hidden) return;
        el.classList.remove('ds-entering');
        if (reducedMotion.matches) {
            el.hidden = true;
            return;
        }
        el.classList.add('ds-leaving');
        finish(el, 'ds-leaving', () => { el.hidden = true; });
    }

    function toggle(el, force) {
        const open = typeof force === 'boolean' ? force : el.hidden;
        if (open) show(el); else hide(el);
        return open;
    }

    function skeleton(count = 3, label = 'Đang tải…') {
        const card = '<div class="ds-skeleton-card" aria-hidden="true">'
            + '<span class="ds-skeleton ds-skeleton-title"></span>'
            + '<span class="ds-skeleton ds-skeleton-line"></span>'
            + '<span class="ds-skeleton ds-skeleton-line"></span>'
            + '</div>';
        const safeLabel = String(label).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
        return `<span class="ds-visually-hidden" role="status">${safeLabel}</span>` + card.repeat(Math.max(1, count));
    }

    function stamp(el) {
        if (!el || reducedMotion.matches) return;
        el.classList.remove('ds-stamp-in');
        void el.offsetWidth; // restart the one-shot animation
        el.classList.add('ds-stamp-in');
    }

    window.NihongoMotion = { show, hide, toggle, skeleton, stamp, refresh: () => scan(document.body) };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startReveal, { once: true });
    else startReveal();
}());
