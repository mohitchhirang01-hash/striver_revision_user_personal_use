import { memo, useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import { getCpRoadmapUrl, getMainRoadmapUrl } from '../lib/roadmap';
import '../lib/rubber-segment.js';

interface SheetSwitcherProps {
  isCp: boolean;
  onSwitch: (nextIsCp: boolean) => void;
}

interface RubberSegmentInstance {
  setValue: (value: string, options?: { silent?: boolean }) => void;
}

interface RubberSegmentNav extends HTMLElement {
  _rubberSegment?: RubberSegmentInstance;
}

export const SheetSwitcher = memo(function SheetSwitcher({ isCp, onSwitch }: SheetSwitcherProps) {
  const switcherRef = useRef<HTMLElement | null>(null);
  const dsaRef = useRef<HTMLAnchorElement | null>(null);
  const cpRef = useRef<HTMLAnchorElement | null>(null);
  const initialIsCpRef = useRef(isCp);
  const onSwitchRef = useRef(onSwitch);

  onSwitchRef.current = onSwitch;

  // Instantiate the physics control once so route changes never rebuild the top bar.
  useEffect(() => {
    const switcher = switcherRef.current as RubberSegmentNav | null;
    const RubberSegmentCtor = window.RubberSegment;

    if (switcher && RubberSegmentCtor && !switcher._rubberSegment) {
      switcher._rubberSegment = new RubberSegmentCtor(switcher, {
        defaultValue: initialIsCpRef.current ? 'cp' : 'dsa',
        speed: 1.3,
        stretch: 100,
        squash: 3,
        draggable: true,
        equalSlots: true,
        onChange: (_value, index) => {
          onSwitchRef.current(index === 1);
        },
      }) as RubberSegmentInstance;
    }
  }, []);

  // Keep the thumb in sync when the route changes from outside the switcher
  // (browser back/forward or the brand/back links).
  useEffect(() => {
    const switcher = switcherRef.current as RubberSegmentNav | null;
    switcher?._rubberSegment?.setValue(isCp ? 'cp' : 'dsa', { silent: true });
  }, [isCp]);

  const preventActiveNavigation = (active: boolean) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (active) event.preventDefault();
  };

  return (
    <nav
      ref={switcherRef}
      className="rubber-segment"
      id="sheet-switcher"
      role="radiogroup"
      aria-label="Choose sheet"
      data-equal=""
      data-draggable=""
    >
      <a
        ref={dsaRef}
        className={`rubber-segment__item${!isCp ? ' active' : ''}`}
        id="sheet-dsa"
        data-value="dsa"
        href={getMainRoadmapUrl()}
        role="radio"
        aria-checked={!isCp}
        aria-current={!isCp ? 'page' : undefined}
        tabIndex={!isCp ? 0 : -1}
        onClick={preventActiveNavigation(!isCp)}
      >
        DSA
      </a>
      <a
        ref={cpRef}
        className={`rubber-segment__item${isCp ? ' active' : ''}`}
        id="sheet-cp"
        data-value="cp"
        href={getCpRoadmapUrl()}
        role="radio"
        aria-checked={isCp}
        aria-current={isCp ? 'page' : undefined}
        tabIndex={isCp ? 0 : -1}
        onClick={preventActiveNavigation(isCp)}
      >
        CP
      </a>
      <span className="rubber-segment__thumb" aria-hidden="true">
        <span className="rubber-segment__item rubber-segment__copy">DSA</span>
        <span className="rubber-segment__item rubber-segment__copy">CP</span>
      </span>
    </nav>
  );
});
