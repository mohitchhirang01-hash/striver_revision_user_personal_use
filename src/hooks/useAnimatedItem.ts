import { useEffect, useRef, useState } from 'react';

/**
 * React port of the AnimatedList viewport observer.
 * Roadmap accordion headers fade/scale in when at least half of the item is
 * visible, and reset when scrolled out of view.
 */
export function useAnimatedItem(index: number) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setInView(true);
          } else {
            setInView(false);
          }
        });
      },
      { threshold: 0.5 },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const delay = Math.min(Math.max(Number(index) || 0, 0) * 0.04, 0.32);

  return { ref, inView, delay };
}
