'use client';
// The selection pill of the phone tab bar and the desktop sidebar (owner 2026-12-02): it moves only with transform, as
// Animate UI's selection spring sampled into plain keyframes on the Web Animations API. So it runs on the compositor,
// starts on the press (never waits for React or the next page) and can be retargeted mid-flight from where it is.
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { spring as springs } from '@animate-ui/react/utils/motion';

// stiffness 300 / damping 30 / mass 1, stepped at 1 ms and sampled every 16 ms until it rests within 0.1 %
const SPRING = (() => {
  const { stiffness: k, damping: c } = springs.selection as { stiffness: number; damping: number };
  let x = 0, v = 0;
  const pts = [0];
  while (pts.length < 120) {
    for (let i = 0; i < 16; i++) { v += (k * (1 - x) - c * v) / 1000; x += v / 1000; }
    pts.push(x);
    if (Math.abs(1 - x) < 0.001 && Math.abs(v) < 0.05) break;
  }
  pts[pts.length - 1] = 1;
  return { pts, ms: (pts.length - 1) * 16 };
})();

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const xy = (x: number, y: number) => `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;

export type Pill = {
  /** the element holding the items, and the pill: attach both */
  box: RefObject<HTMLElement | null>;
  pill: RefObject<HTMLSpanElement | null>;
  /** glide to item i (a press: the pill answers before the page arrives) */
  go: (i: number) => void;
  /** put the pill at x (drag, 1:1 with the finger), on the axis it moves along */
  set: (x: number) => void;
  /** item positions on the pill's axis, measured on mount and resize only */
  slots: RefObject<number[]>;
  /** where the pill is now on its axis */
  at: () => number;
};

/**
 * One pill over the `items` (a selector) of `box` (each item the same size, the pill takes it). `index` is the current
 * item; when it changes from elsewhere (a navigation, back) the pill glides there too. `axis` is the direction they run in.
 */
export function usePill(items: string, index: number, axis: 'x' | 'y'): Pill {
  const box = useRef<HTMLElement>(null), pill = useRef<HTMLSpanElement>(null);
  const slots = useRef<number[]>([]);
  const pos = useRef({ x: 0, y: 0 });
  const anim = useRef<Animation | null>(null);
  const shown = useRef(index);
  const cross = useRef(0); // the pill's position across its axis (the bar's top padding)

  const place = useCallback((v: number) => {
    const p = pill.current; if (!p) return;
    pos.current = axis === 'x' ? { x: v, y: cross.current } : { x: cross.current, y: v };
    p.style.transform = xy(pos.current.x, pos.current.y);
  }, [pill, axis]);

  // mid-flight the pill is where the running animation has it: read once, at the moment it is interrupted
  const now = useCallback(() => {
    const p = pill.current, live = p && anim.current?.playState === 'running' ? new DOMMatrix(getComputedStyle(p).transform) : null;
    return live ? (axis === 'x' ? live.m41 : live.m42) : (axis === 'x' ? pos.current.x : pos.current.y);
  }, [pill, axis]);

  const go = useCallback((i: number) => {
    const p = pill.current, to = slots.current[i], was = shown.current; shown.current = i;
    if (!p) return;
    p.style.visibility = to == null ? 'hidden' : ''; // no item is current (a page outside the tabs): no pill
    if (to == null) return;
    if (slots.current[was] == null) { place(to); return; } // it appears in place, from nowhere it would glide
    const from = now();
    anim.current?.cancel(); anim.current = null;
    place(to);
    if (Math.abs(from - to) < 0.5 || reduceMotion()) return;
    const frame = (v: number) => ({ transform: axis === 'x' ? xy(v, cross.current) : xy(cross.current, v) });
    anim.current = p.animate(SPRING.pts.map((k) => frame(from + (to - from) * k)), { duration: SPRING.ms });
  }, [pill, axis, place, now]);

  // measure once and on resize: the pill takes an item's size, and sits on the current one
  useLayoutEffect(() => {
    const el = box.current, p = pill.current; if (!el || !p) return;
    const measure = () => {
      const list = [...el.querySelectorAll<HTMLElement>(items)];
      if (!list.length) return;
      const first = list[0];
      slots.current = list.map((it) => (axis === 'x' ? it.offsetLeft : it.offsetTop));
      cross.current = axis === 'x' ? first.offsetTop : first.offsetLeft;
      p.style.width = `${first.offsetWidth}px`; p.style.height = `${first.offsetHeight}px`;
      anim.current?.cancel(); anim.current = null;
      const s = slots.current[shown.current]; p.style.visibility = s == null ? 'hidden' : ''; if (s != null) place(s);
    };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [box, pill, items, axis, place]);

  // the current item changed without a press here (a navigation from elsewhere, back): glide to it
  useEffect(() => { if (shown.current !== index) go(index); }, [index, go]);

  const set = useCallback((v: number) => { anim.current?.cancel(); anim.current = null; place(v); }, [place]);
  return { box, pill, go, set, slots, at: now };
}
