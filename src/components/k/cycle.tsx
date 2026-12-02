'use client';
// A category's photo that changes to another real place's photo every few seconds, softly cross-faded (round 5, row 44).
// ONE tile changes per tick, in the order the tiles appear (never all together); a tile off screen, a hidden tab and
// reduced motion hold still. The next photo is fetched and decoded before the fade starts, so no frame is ever empty.
import { useEffect, useRef, useState } from 'react';
import { reduce } from './KProvider';

/* eslint-disable @next/next/no-img-element -- photos come from the storage CDN in their sizes, like every card */

type Slot = { on: boolean; step: () => void };
const slots = new Set<Slot>();
let timer: ReturnType<typeof setInterval> | undefined, turn = 0;
const TICK = 1600; // one tile per tick: 6 tiles each change about every 10 s

function run() {
  if (document.hidden || reduce()) return;
  const live = [...slots].filter((s) => s.on);
  if (live.length) live[turn++ % live.length].step();
}

/** Fills its (positioned) parent; the parent holds the size, so nothing moves while photos change. */
export function CycleImg({ urls, w = 320, h = 200, captions }: { urls: string[]; w?: number; h?: number; captions?: Record<string, string> }) {
  const [st, setSt] = useState({ src: [urls[0] ?? '', ''], top: 0 });
  const ref = useRef<HTMLSpanElement>(null);
  const failed = useRef(new Set<string>()); // photos that did not load: the tile moves to one that does, never loops
  const ok = urls.includes(st.src[st.top]), view = ok ? st : { src: [urls[0] ?? '', ''], top: 0 };
  const now = useRef({ urls, view }); now.current = { urls, view };
  const key = urls.join('\n');
  useEffect(() => {
    const el = ref.current;
    if (!el || !key.includes('\n') || reduce()) return;
    let busy = false, dead = false;
    const slot: Slot = { on: !('IntersectionObserver' in window), step: () => {
      if (busy || el.closest('.tm-covered')) return; // Take me out's front holds still while the pick covers it (row 243)
      const { urls: all, view: v } = now.current, rest = all.filter((u) => u !== v.src[v.top]);
      if (!rest.length) return;
      const next = rest[Math.floor(Math.random() * rest.length)], bot = 1 - v.top;
      busy = true;
      const im = new Image(); im.src = next;
      (im.decode ? im.decode() : Promise.resolve()).then(() => {
        if (dead) return;
        setSt({ src: v.top ? [next, v.src[1]] : [v.src[0], next], top: v.top }); // the new photo takes the hidden layer…
        requestAnimationFrame(() => { if (!dead) setSt((s) => ({ ...s, top: bot })); }); // …then fades in over the old one
      }, () => {}).finally(() => { busy = false; });
    } };
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(([e]) => { slot.on = !!e?.isIntersecting; }) : null;
    io?.observe(el);
    slots.add(slot); timer ??= setInterval(run, TICK);
    return () => { dead = true; io?.disconnect(); slots.delete(slot); if (!slots.size) { clearInterval(timer); timer = undefined; } };
  }, [key]);
  // row 99: the photo can name what it shows (All on the Surprise block: which kind of place); the caption follows the photo
  const cap = captions?.[view.src[view.top]];
  return <span ref={ref} className="cyc" aria-hidden="true">{cap ? <b key={cap} className="cyc-cap">{cap}</b> : null}{view.src.map((u, i) => u ? <img key={i} className={i === view.top ? 'on' : undefined} decoding="async" src={u} alt="" width={w} height={h} loading={i ? undefined : 'lazy'} onError={() => { failed.current.add(u); const next = urls.find((x) => !failed.current.has(x)); if (next) setSt({ src: [next, ''], top: 0 }); }} /> : null)}</span>;
}
