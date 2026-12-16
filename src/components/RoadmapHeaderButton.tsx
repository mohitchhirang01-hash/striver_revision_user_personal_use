import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useAnimatedItem } from '../hooks/useAnimatedItem';

interface RoadmapHeaderButtonProps {
  index: number;
  className: string;
  progressWidth: number;
  stepNo?: number;
  subStepNo?: number;
  cfSection?: string;
  selected?: boolean;
  id?: string;
  onClick: () => void;
  children: ReactNode;
}

export function RoadmapHeaderButton({
  index,
  className,
  progressWidth,
  stepNo,
  subStepNo,
  cfSection,
  selected = false,
  id,
  onClick,
  children,
}: RoadmapHeaderButtonProps) {
  const { ref, inView, delay } = useAnimatedItem(index);

  const classes = [
    className,
    'animated-list-item',
    inView ? 'animated-in-view' : '',
    selected ? 'animated-selected' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style = {
    '--progress-width': `${progressWidth}%`,
    '--animated-delay': `${delay}s`,
  } as CSSProperties;

  return (
    <button
      ref={ref}
      type="button"
      id={id}
      className={classes}
      style={style}
      data-step={stepNo}
      data-substep={subStepNo}
      data-cf-section={cfSection}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

interface CollapsibleContentProps {
  open: boolean;
  className: string;
  children: ReactNode;
}

export function CollapsibleContent({ open, className, children }: CollapsibleContentProps) {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;

    const measure = () => setHeight(inner.scrollHeight);
    measure();

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(inner);
    } else {
      window.addEventListener('resize', measure);
    }

    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(measure);
    }

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  return (
    <div className={className} style={{ maxHeight: open ? `${height}px` : '0px' }}>
      <div ref={innerRef} className="collapsible-inner">
        {children}
      </div>
    </div>
  );
}
