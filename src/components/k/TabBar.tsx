'use client';
// The phone tab bar (owner 2026-12-02): Animate UI's BottomNavigation on the 5argny glass. Items press to 0.97 on a spring,
// labels always show, the bar never hides on scroll. The highlight pill (glide.ts) is moved by transform only, as
// Animate UI's selection spring played on the compositor: it answers on the press, before the page arrives, and React
// never re-renders it per frame. Dragging along the bar moves the pill 1:1 with the finger and flings it to the tab its
// momentum projects (Apple's projection), then opens that tab. Under reduced motion the pill jumps. A tap on Map while
// on the map still resets it (map-view.tsx catches the /map/ link click at the document).
import { memo, useRef } from 'react';
import Link from 'next/link';
import {
  BottomNavigation, BottomNavigationItem, BottomNavigationLabel,
} from '@animate-ui/react/primitives/bottom-navigation';
import { Ic } from './icons';
import { haptic } from './KProvider';
import { usePill } from './glide';

type Item = { key: string; href: string; label: string; icon: Parameters<typeof Ic>[0]['n'] };

// The bar does not set the tab on a press (that re-rendered the whole frame in the tap's frame, holding the pill's first
// frame back): the pill moves on its own, and the tab follows when the page arrives, as before.
export const TabBar = memo(function TabBar({ items, current, label, dir }: { items: Item[]; current: string; label: string; dir: 'ltr' | 'rtl' }) {
  const { box: nav, pill, go, set, slots, at } = usePill('.bnav-item', Math.max(0, items.findIndex((i) => i.key === current)), 'x');
  const drag = useRef<{ id: number; x0: number; grab: number; moved: boolean; last: number; t: number; v: number } | null>(null);
  const swallowClick = useRef(false);
  const tabs = () => [...(nav.current?.querySelectorAll<HTMLAnchorElement>('.bnav-item') ?? [])];

  const onDown = (e: React.PointerEvent) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('.bnav-item'), i = tabs().indexOf(a as HTMLAnchorElement);
    if (i < 0) return;
    haptic();
    drag.current = { id: e.pointerId, x0: e.clientX, grab: e.clientX - (slots.current[i] ?? 0), moved: false, last: e.clientX, t: e.timeStamp, v: 0 };
    go(i); // the press answers at once, on the compositor
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    if (!g.moved && Math.abs(e.clientX - g.x0) < 8) return;
    if (!g.moved) { g.moved = true; nav.current?.setPointerCapture(e.pointerId); }
    const dt = Math.max(1, e.timeStamp - g.t); g.v = 0.8 * ((e.clientX - g.last) / dt) + 0.2 * g.v; g.last = e.clientX; g.t = e.timeStamp;
    const xs = slots.current, min = Math.min(...xs), max = Math.max(...xs);
    let x = e.clientX - g.grab;
    if (x < min) x = min - Math.sqrt(min - x) * 2; else if (x > max) x = max + Math.sqrt(x - max) * 2; // rubber band at the ends
    set(x);
  };
  const onUp = (e: React.PointerEvent) => {
    const g = drag.current; drag.current = null; if (!g || g.id !== e.pointerId || !g.moved) return;
    swallowClick.current = true;
    // where the fling would come to rest (deceleration 0.998 per ms), then the tab nearest to it
    const projected = at() + (g.v * 0.998) / (1 - 0.998);
    let i = 0; slots.current.forEach((s, k) => { if (Math.abs(s - projected) < Math.abs(slots.current[i] - projected)) i = k; });
    haptic(); go(i);
    const a = tabs()[i]; if (a && a.getAttribute('aria-current') !== 'page') a.click();
  };

  return <BottomNavigation ref={nav} value={current} scrollBehavior="none" className="bnav" aria-label={label} dir={dir}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
    onPointerCancel={() => { if (drag.current?.moved) go(Math.max(0, items.findIndex((i) => i.key === current))); drag.current = null; }}
    onClickCapture={(e) => { if (swallowClick.current && e.isTrusted) { swallowClick.current = false; e.preventDefault(); e.stopPropagation(); } }}>
    <span ref={pill} className="bnav-pill" aria-hidden="true" />
    <ul className="bnav-row">
      {items.map((it) => <li key={it.key}>
        <BottomNavigationItem value={it.key} asChild tapScale={0.97}>
          <Link href={it.href} prefetch className="bnav-item" draggable={false}>
            <Ic n={it.icon} /><BottomNavigationLabel show="always" className="bnav-label">{it.label}</BottomNavigationLabel>
          </Link>
        </BottomNavigationItem>
      </li>)}
    </ul>
  </BottomNavigation>;
});
