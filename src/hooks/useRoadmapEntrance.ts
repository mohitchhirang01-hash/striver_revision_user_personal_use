import { useLayoutEffect } from 'react';
import gsap from 'gsap';

/**
 * Simple GSAP entrance animation for the roadmap header and app bar.
 * Intentionally limited to fade/slide motion (no ScrollTrigger or 3D tilt).
 */
export function useRoadmapEntrance(ready: boolean, error: string | null): void {
  useLayoutEffect(() => {
    if (!ready || error) return;

    const reduceMotion =
      window.matchMedia &&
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
    extras.forEach((element) => {
      tl.from(element, { opacity: 0, y: 10, clearProps: 'transform,opacity' }, '-=0.3');
    });

    return () => {
      tl.kill();
    };
  }, [ready, error]);
}
