/// <reference types="vite/client" />

interface RubberSegmentOptions {
  value?: string;
  defaultValue?: string;
  onChange?: ((value: string, index: number) => void) | null;
  stretch?: number;
  squash?: number;
  speed?: number;
  glide?: number;
  draggable?: boolean;
  disabled?: boolean;
  radius?: number;
  inset?: number;
  equalSlots?: boolean;
}

interface Window {
  RubberSegment?: new (track: Element, options?: RubberSegmentOptions) => unknown;
  Lenis?: unknown;
  gsap?: unknown;
  A2Z_DATA?: unknown;
  CODEFORCES_DATA?: unknown;
  SUPABASE_CONFIG?: unknown;
  lenis?: unknown;
  __lenis?: unknown;
}
