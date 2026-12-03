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

// ---------------------------------------------------------------------------------------------------------------------
// The phone bar's pill (r74, owner 2026-12-03: "not fluid on the width of the text"): it hugs the active label, so its width
// changes from tab to tab and glides while it moves, as Animate UI's BottomNavigationHighlight does (it measures the active
// item and springs x and width to it). That highlight animates width on the main thread; here the capsule is three
// spans that only ever get a transform: two end caps (translate) and a middle (translate + scaleX), so the compositor
// plays it, no layout runs per frame, and a busy main thread (a page swap) cannot hold it back. The group is drawn
// opaque and faded as one, so the overlaps between the parts never show.
const PAD = 14; // px either side of the label's text

export type FluidPill = {
  box: RefObject<HTMLElement | null>;
  pill: RefObject<HTMLSpanElement | null>;
  /** glide to item i (a press: answers before the page arrives) */
  go: (i: number) => void;
  /** drag: put the pill's centre at c; its width follows the two items it is between */
  set: (c: number) => void;
  /** item centres, measured on mount and resize only */
  centers: RefObject<number[]>;
  /** where the pill's centre is now */
  at: () => number;
};

type Extent = { l: number; r: number };

export function useFluidPill(items: string, label: string, index: number): FluidPill {
  const box = useRef<HTMLElement>(null), pill = useRef<HTMLSpanElement>(null);
  const centers = useRef<number[]>([]), widths = useRef<number[]>([]);
  const cur = useRef<Extent>({ l: 0, r: 0 });
  const anims = useRef<Animation[]>([]);
  const shown = useRef(index);
  const geo = useRef({ top: 0, r: 27 }); // the pill's top edge in the bar, and its end caps' radius

  const place = useCallback((e: Extent) => {
    const kids = pill.current?.children; if (!kids || kids.length < 3) return;
    cur.current = e;
    const { top, r } = geo.current;
    (kids[0] as HTMLElement).style.transform = xy(e.l, top);
    (kids[1] as HTMLElement).style.transform = `${xy(e.l + r - 1, top)} scaleX(${Math.max(0, e.r - e.l - 2 * r + 2).toFixed(2)})`;
    (kids[2] as HTMLElement).style.transform = xy(e.r - r, top);
  }, []);

  // mid-flight the pill is where the running animation has it: read once, at the moment it is interrupted
  const now = useCallback((): Extent => {
    const kids = pill.current?.children;
    if (!kids || kids.length < 3 || !anims.current.some((a) => a.playState === 'running')) return cur.current;
    return { l: new DOMMatrix(getComputedStyle(kids[0]).transform).m41, r: new DOMMatrix(getComputedStyle(kids[2]).transform).m41 + geo.current.r };
  }, []);

  const stop = () => { anims.current.forEach((a) => a.cancel()); anims.current = []; };
  const extent = (i: number): Extent => ({ l: centers.current[i] - widths.current[i] / 2, r: centers.current[i] + widths.current[i] / 2 });

  const go = useCallback((i: number) => {
    const p = pill.current, was = shown.current; shown.current = i;
    if (!p) return;
    const to = centers.current[i] == null ? null : extent(i);
    p.style.visibility = to ? '' : 'hidden'; // no item is current (a page outside the tabs): no pill
    if (!to) return;
    if (centers.current[was] == null) { place(to); return; }
    const from = now(); stop(); place(to);
    if (reduceMotion() || (Math.abs(from.l - to.l) < 0.5 && Math.abs(from.r - to.r) < 0.5)) return;
    const { top, r } = geo.current, at = (k: number) => ({ l: from.l + (to.l - from.l) * k, r: from.r + (to.r - from.r) * k });
    const kids = [...p.children] as HTMLElement[];
    const tf = [(e: Extent) => xy(e.l, top), (e: Extent) => `${xy(e.l + r - 1, top)} scaleX(${Math.max(0, e.r - e.l - 2 * r + 2).toFixed(2)})`, (e: Extent) => xy(e.r - r, top)];
    anims.current = kids.map((k, n) => k.animate(SPRING.pts.map((s) => ({ transform: tf[n](at(s)) })), { duration: SPRING.ms }));
  }, [place, now]);

  useLayoutEffect(() => {
    const el = box.current, p = pill.current; if (!el || !p) return;
    const measure = () => {
      const list = [...el.querySelectorAll<HTMLElement>(items)];
      if (!list.length) return;
      const h = list[0].offsetHeight, r = h / 2, max = el.clientWidth;
      geo.current = { top: list[0].offsetTop, r };
      centers.current = list.map((it) => it.offsetLeft + it.offsetWidth / 2);
      widths.current = list.map((it) => Math.min(max, Math.max(2 * r, (it.querySelector<HTMLElement>(label)?.offsetWidth ?? it.offsetWidth) + 2 * PAD)));
      // the two end tabs (r80, owner: Home's pill must mirror Account's): the pill fills the whole slot, so its outer edge sits
      // exactly at the bar's padding, concentric with the bar's rounded end; a wider label still wins. Then keep it inside the bar.
      const pad = Math.min(...list.map((it) => it.offsetLeft)), order = centers.current.map((_, i) => i).sort((a, b) => centers.current[a] - centers.current[b]);
      for (const i of [order[0], order[order.length - 1]]) widths.current[i] = Math.max(widths.current[i], list[i].offsetWidth);
      centers.current = centers.current.map((c, i) => Math.min(max - pad - widths.current[i] / 2, Math.max(pad + widths.current[i] / 2, c)));
      for (const k of p.children) { (k as HTMLElement).style.height = `${h}px`; }
      (p.children[0] as HTMLElement).style.width = (p.children[2] as HTMLElement).style.width = `${r}px`;
      stop();
      const s = centers.current[shown.current]; p.style.visibility = s == null ? 'hidden' : ''; if (s != null) place(extent(shown.current));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el); el.querySelectorAll(label).forEach((l) => ro.observe(l)); // a webfont arriving changes the text's width
    return () => ro.disconnect();
  }, [items, label, place]);

  // the current item changed without a press here (a navigation from elsewhere, back): glide to it
  useEffect(() => { if (shown.current !== index) go(index); }, [index, go]);

  const set = useCallback((c: number) => {
    stop();
    const cs = centers.current, ws = widths.current;
    if (!cs.length) return;
    const order = cs.map((_, i) => i).sort((a, b) => cs[a] - cs[b]);
    const lo = order[0], hi = order[order.length - 1];
    let w = c <= cs[lo] ? ws[lo] : c >= cs[hi] ? ws[hi] : ws[lo];
    for (let k = 0; k < order.length - 1; k++) {
      const a = order[k], b = order[k + 1];
      if (c >= cs[a] && c <= cs[b]) { const t = (c - cs[a]) / (cs[b] - cs[a]); w = ws[a] + (ws[b] - ws[a]) * t; break; }
    }
    place({ l: c - w / 2, r: c + w / 2 });
  }, [place]);

  const at = useCallback(() => { const e = now(); return (e.l + e.r) / 2; }, [now]);
  return { box, pill, go, set, centers, at };
}
