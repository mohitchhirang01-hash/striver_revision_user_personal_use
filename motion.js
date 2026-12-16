/* ============================================================
   Motion — Lenis smooth scroll + simple GSAP page entrance
   - Lenis handles smooth wheel scrolling
   - GSAP runs a short fade/slide-in once the roadmap renders
   - Gracefully no-ops if either library fails to load
   ============================================================ */
(function () {
    'use strict';

    let lenis = null;

    /* ---------- Lenis smooth scrolling ---------- */

    function initLenis() {
        if (typeof window.Lenis === 'undefined') return;

        try {
            lenis = new window.Lenis({
                duration: 1.1,
                smoothWheel: true
            });

            // Let GSAP's ticker drive Lenis when GSAP is available.
            if (typeof window.gsap !== 'undefined') {
                window.gsap.ticker.add((time) => {
                    lenis.raf(time * 1000);
                });
                window.gsap.ticker.lagSmoothing(0);
            } else {
                const raf = (time) => {
                    lenis.raf(time);
                    window.requestAnimationFrame(raf);
                };
                window.requestAnimationFrame(raf);
            }

            window.lenis = lenis;
            window.__lenis = lenis;

            // Allow normal scrolling inside open dialogs and pause page scroll.
            const overlays = Array.from(document.querySelectorAll('.solution-modal-overlay'));
            overlays.forEach((overlay) => {
                const dialog = overlay.querySelector('.solution-modal');
                if (dialog) dialog.setAttribute('data-lenis-prevent', '');
            });

            const syncModalScrollLock = () => {
                if (overlays.some((overlay) => !overlay.hidden)) {
                    lenis.stop();
                } else {
                    lenis.start();
                }
            };

            overlays.forEach((overlay) => {
                new MutationObserver(syncModalScrollLock).observe(overlay, {
                    attributes: true,
                    attributeFilter: ['hidden']
                });
            });
            syncModalScrollLock();

            lenis.scrollTo(0, { immediate: true });
        } catch (error) {
            console.warn('Lenis setup warning:', error);
            lenis = null;
        }
    }

    /* ---------- Simple GSAP entrance ---------- */

    function playEntrance() {
        const gsap = window.gsap;
        if (!gsap) return;

        const reduceMotion = window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduceMotion) return;

        const container = document.getElementById('roadmap-container');
        const appBar = document.getElementById('app-bar');
        if (!container) return;

        const header = container.querySelector('.roadmap-header');
        const title = header ? header.querySelector('h1') : null;
        const toggle = header ? header.querySelector('.toggle-all-btn') : null;
        const extras = container.querySelectorAll('.cf-subtitle, .cf-summary');

        const tl = gsap.timeline({ defaults: { duration: 0.45, ease: 'power2.out' } });

        if (appBar) {
            tl.from(appBar, { opacity: 0, y: -14, clearProps: 'transform,opacity' }, 0);
        }
        if (header) {
            tl.from(header, { opacity: 0, y: 16, clearProps: 'transform,opacity' }, 0.08);
        }
        if (title) {
            tl.from(title, { opacity: 0, x: -10, clearProps: 'transform,opacity' }, '-=0.25');
        }
        if (toggle) {
            tl.from(toggle, { opacity: 0, scale: 0.92, clearProps: 'transform,opacity' }, '-=0.35');
        }
        extras.forEach((el) => {
            tl.from(el, { opacity: 0, y: 10, clearProps: 'transform,opacity' }, '-=0.3');
        });
    }

    function watchRoadmap() {
        const container = document.getElementById('roadmap-container');
        if (!container) return;

        let played = false;

        const maybeAnimate = () => {
            if (played || !container.querySelector('.roadmap-header')) return;
            played = true;
            window.requestAnimationFrame(playEntrance);
        };

        maybeAnimate();

        const observer = new MutationObserver(() => {
            if (container.querySelector('.roadmap-header')) {
                observer.disconnect();
                maybeAnimate();
            }
        });
        observer.observe(container, { childList: true });
    }

    function initMotion() {
        initLenis();
        watchRoadmap();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMotion);
    } else {
        initMotion();
    }
})();
