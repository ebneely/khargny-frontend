'use client';
// The phone tab bar (owner 2026-12-02): Animate UI's BottomNavigation on the 5argny glass. Items press to 0.97 on a spring,
// the label shows only on the active tab (Animate UI's show="active", but compositor-only: every label is laid out once, only
// its opacity and a small transform change, and the active icon lifts by a transform to make room), the bar never hides on scroll. The highlight pill (glide.ts, useFluidPill) hugs the active label's
// width, as Animate UI's BottomNavigationHighlight does, and moves by transform only, as Animate UI's selection spring
// played on the compositor: it answers on the press, before the page arrives, and React never re-renders it per frame.
// Dragging along the bar moves the pill 1:1 with the finger and flings it to the tab its momentum projects (Apple's
// projection, tab-gesture.ts), then opens that tab. Under reduced motion the pill jumps. A tap on Map while on the map
// still resets it (map-view.tsx catches the /map/ link click at the document).
import { memo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BottomNavigation, BottomNavigationItem,
} from '@animate-ui/react/primitives/bottom-navigation';
import { Ic } from './icons';
import { haptic } from './KProvider';
import { useFluidPill } from './glide';
import { isDrag, isSwallowing, isStale, restingTab, settleTo, swallowUntil } from './tab-gesture';

type Item = { key: string; href: string; label: string; icon: Parameters<typeof Ic>[0]['n'] };

// The bar does not set the tab on a press through React (that re-rendered the whole frame in the tap's frame, holding the
// pill's first frame back): the pill moves on its own and the pressed tab takes the accent colour straight on the DOM
// (mark), and React sets the real tab when the page arrives.
export const TabBar = memo(function TabBar({ items, current, label, dir }: { items: Item[]; current: string; label: string; dir: 'ltr' | 'rtl' }) {
  const cur = Math.max(0, items.findIndex((i) => i.key === current));
  const { box: nav, pill, go, set, centers, at } = useFluidPill('.bnav-item', '.bnav-label', cur);
  const drag = useRef<{ id: number; i: number; x0: number; grab: number; moved: boolean; last: number; t: number; v: number } | null>(null);
  const swallow = useRef(0); // until when (timeStamp) the click that follows a drag is eaten
  const pending = useRef<{ i: number; at: number } | null>(null); // the tab a tap is opening, until its page arrives
  const router = useRouter();
  const intended = useRef<{ key: string; tries: number; at: number } | null>(null); // the newest tapped tab: it wins over any older push
  const tabs = () => [...(nav.current?.querySelectorAll<HTMLAnchorElement>('.bnav-item') ?? [])];
  const mark = (i: number | null) => {
    tabs().forEach((a, k) => a.classList.toggle('is-next', k === i));
    if (i == null) nav.current?.removeAttribute('data-next'); else nav.current?.setAttribute('data-next', '');
  };
  useEffect(() => {
    // the real tab arrived. If the router committed an older push after the newest tap, send the newest again (replace: no
    // in-between tabs in the history); the pressed tab stays marked until it is the real one.
    const want = intended.current && !isStale(intended.current.at, performance.now()) ? intended.current : null, to = settleTo(want?.key ?? null, current, want?.tries ?? 0), it = items.find((x) => x.key === to);
    if (want && it) { want.tries++; router.replace(it.href); return; }
    intended.current = null; mark(null); pending.current = null;
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  // While a page change runs, the browser hit-tests the transition's layers and a tap on the bar lands on the page behind it
  // (measured r80: the second tap of a quick pair hit .shell, not the tab). Such a tap is sent to the tab under it.
  useEffect(() => {
    const through = (e: MouseEvent) => {
      const bar = nav.current, vt = (document as unknown as { activeViewTransition?: unknown }).activeViewTransition;
      if (!e.isTrusted || !bar || !vt || (e.target instanceof Node && bar.contains(e.target))) return;
      const r = bar.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      const a = tabs().find((t) => { const b = t.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right; });
      if (!a) return;
      e.preventDefault(); e.stopPropagation(); mark(tabs().indexOf(a)); go(tabs().indexOf(a)); a.click();
    };
    document.addEventListener('click', through, true);
    return () => document.removeEventListener('click', through, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onDown = (e: React.PointerEvent) => {
    swallow.current = 0; // every press starts clean: a flag left over from a drag can never eat this tap
    const a = (e.target as Element).closest<HTMLAnchorElement>('.bnav-item'), i = tabs().indexOf(a as HTMLAnchorElement);
    if (i < 0) return;
    haptic();
    drag.current = { id: e.pointerId, i, x0: e.clientX, grab: e.clientX - (centers.current[i] ?? 0), moved: false, last: e.clientX, t: e.timeStamp, v: 0 };
    mark(i); go(i); // the press answers at once, on the compositor
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    if (!g.moved) {
      if (!isDrag(e.clientX - g.x0)) return;
      g.moved = true; g.last = e.clientX; g.t = e.timeStamp; // capture only now: a tap never has it, so its click lands on its own link
      nav.current?.setPointerCapture(e.pointerId);
    }
    const dt = Math.max(1, e.timeStamp - g.t); g.v = 0.8 * ((e.clientX - g.last) / dt) + 0.2 * g.v; g.last = e.clientX; g.t = e.timeStamp;
    const xs = centers.current, min = Math.min(...xs), max = Math.max(...xs);
    let c = e.clientX - g.grab;
    if (c < min) c = min - Math.sqrt(min - c) * 2; else if (c > max) c = max + Math.sqrt(c - max) * 2; // rubber band at the ends
    set(c);
  };
  const onUp = (e: React.PointerEvent) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    if (!g.moved) return; // a tap: the browser's own click on the link opens the tab
    swallow.current = swallowUntil(e.timeStamp);
    const i = restingTab(centers.current, g.i, at(), g.v);
    haptic(); go(i);
    const a = tabs()[i];
    if (a && a.getAttribute('aria-current') !== 'page') { mark(i); a.click(); } else mark(null);
  };
  const onCancel = (e: React.PointerEvent) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    drag.current = null; mark(null); go(cur); // the browser took the gesture (a vertical pan): back to the real tab
  };

  return <BottomNavigation ref={nav} value={current} scrollBehavior="none" className="bnav" aria-label={label} dir={dir}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel} onLostPointerCapture={(e) => { if (e.target === e.currentTarget) onCancel(e); }}
    onClickCapture={(e) => {
      // the click after a drag is eaten; so is a second tap on the tab that is already opening (every extra push re-renders the page
      // again while it is still arriving). A tap on any other tab is never dropped: the newest target wins.
      const i = tabs().indexOf((e.target as Element).closest('.bnav-item') as HTMLAnchorElement), p = pending.current;
      if (e.isTrusted && (isSwallowing(swallow.current, e.timeStamp) || (p && p.i === i && !isStale(p.at, e.timeStamp)))) { e.preventDefault(); e.stopPropagation(); }
      else {
        pending.current = i >= 0 && i !== cur ? { i, at: e.timeStamp } : null;
        if (i >= 0) { intended.current = i === cur && !p ? null : { key: items[i].key, tries: 0, at: performance.now() }; (document as unknown as { activeViewTransition?: { skipTransition(): void } }).activeViewTransition?.skipTransition(); }
      }
      swallow.current = 0;
    }}>
    <span ref={pill} className="bnav-pill" aria-hidden="true"><span /><span /><span /></span>
    <ul className="bnav-row">
      {items.map((it) => <li key={it.key}>
        <BottomNavigationItem value={it.key} asChild tapScale={0.97}>
          <Link href={it.href} prefetch className="bnav-item" draggable={false} aria-label={it.label}>
            <Ic n={it.icon} /><span className="bnav-label">{it.label}</span>
          </Link>
        </BottomNavigationItem>
      </li>)}
    </ul>
  </BottomNavigation>;
});
