import { useEffect, useRef } from 'react';
import Lenis from 'lenis';
import gsap from 'gsap';

/**
 * Lenis smooth scrolling driven by GSAP's ticker. Scrolling is paused while
 * any modal overlay is open, and restored when the last dialog closes.
 */
export function useSmoothScroll(locked: boolean): void {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    let lenis: Lenis | null = null;
    let tickerFn: ((time: number) => void) | null = null;

    try {
      lenis = new Lenis({
        duration: 1.1,
        smoothWheel: true,
      });

      tickerFn = (time: number) => {
        lenis?.raf(time * 1000);
      };
      gsap.ticker.add(tickerFn);
      gsap.ticker.lagSmoothing(0);

      lenisRef.current = lenis;
      window.lenis = lenis;
      window.__lenis = lenis;
      window.gsap = gsap;

      lenis.scrollTo(0, { immediate: true });
    } catch (error) {
      console.warn('Lenis setup warning:', error);
      lenis = null;
      lenisRef.current = null;
    }

    return () => {
      if (tickerFn) gsap.ticker.remove(tickerFn);
      lenis?.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (locked) {
      lenis.stop();
    } else {
      lenis.start();
    }
  }, [locked]);
}
