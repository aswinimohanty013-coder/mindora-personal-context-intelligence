import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * Returns a normalized scroll alignment score in [-1, 1] where 0 means the element
 * sits centered in the viewport, used for scroll-driven 3D perspective depth.
 */
export function useScrollDepth(ref: RefObject<HTMLElement | null>): number {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motionQuery?.matches) {
      setOffset(0);
      return undefined;
    }

    let raf = 0;

    const measure = () => {
      raf = 0;
      const node = ref.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const viewMid = window.innerHeight * 0.5;
      const elMid = rect.top + rect.height * 0.5;
      const raw = (elMid - viewMid) / Math.max(window.innerHeight, 1);
      const clamped = Math.max(-1, Math.min(1, raw));
      setOffset((prev) => (Math.abs(prev - clamped) < 0.008 ? prev : clamped));
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [ref]);

  return offset;
}
