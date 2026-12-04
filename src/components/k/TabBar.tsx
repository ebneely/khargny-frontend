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
import { isDrag, isSwallowing, isStale, PENDING_MS, restingTab, settleTo, shouldRevert, swallowUntil, TAP_MS } from './tab-gesture';

type Item = { key: string; href: string; label: string; icon: Parameters<typeof Ic>[0]['n'] };

// The bar does not set the tab on a press through React (that re-rendered the whole frame in the tap's frame, holding the
// pill's first frame back): the pill moves on its own and the pressed tab takes the accent colour straight on the DOM
// (mark), and React sets the real tab when the page arrives.
export const TabBar = memo(function TabBar({ items, current, label, dir }: { items: Item[]; current: string; label: string; dir: 'ltr' | 'rtl' }) {
  const cur = Math.max(0, items.findIndex((i) => i.key === current));
  const { box: nav, pill, go, set, centers, at } = useFluidPill('.bnav-item', '.bnav-label', cur);
  const drag = useRef<{ id: number; i: number; x0: number; grab: number; moved: boolean; last: number; t: number; v: number } | null>(null);
  const swallow = useRef(0); // until when (timeStamp) the click that follows a drag is eaten
  // W50 (owner 2026-12-04, "the mobile nav is fake"): the pill answers on the press, before any navigation exists, so it may only
  // stay where Link really started one (onNavigate). A press whose click never reaches the link (eaten, lifted off the bar) goes
  // back after TAP_MS; a navigation that never arrives goes back after PENDING_MS, by a timer, not on the next event.
  const pending = useRef<{ i: number; at: number } | null>(null); // the tab a navigation really started for, until its page arrives
  const real = useRef(cur); // the real current tab, for timers (a closure would hold an old one)
  const watchT = useRef<ReturnType<typeof setTimeout>>(undefined), dueT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const router = useRouter();
  const intended = useRef<{ key: string; tries: number; at: number } | null>(null); // the newest tapped tab: it wins over any older push
  const tabs = () => [...(nav.current?.querySelectorAll<HTMLAnchorElement>('.bnav-item') ?? [])];
  const mark = (i: number | null) => {
    tabs().forEach((a, k) => a.classList.toggle('is-next', k === i));
    if (i == null) nav.current?.removeAttribute('data-next'); else nav.current?.setAttribute('data-next', '');
  };
  // the pill and the mark go to the truth: the tab a navigation is really opening, else the real one
  const settle = () => { const p = pending.current; mark(p ? p.i : null); go(p ? p.i : real.current); };
  const drop = () => { clearTimeout(dueT.current); pending.current = null; intended.current = null; };
  // after a press, give its link TAP_MS to start a navigation to tab i; if none did, the click was eaten
  const watch = (i: number, tappedAt: number) => {
    clearTimeout(watchT.current);
    watchT.current = setTimeout(() => { const p = pending.current; if (shouldRevert({ tappedAt, navigatedAt: p?.i === i ? p.at : null })) settle(); }, TAP_MS);
  };
  // Link calls this only when it is about to navigate (after its own checks: not a modified click, not prevented)
  const clickAt = useRef(0); // the timeStamp of the click Link is handling (onNavigate gets no event)
  const onNavigate = (i: number) => {
    const p = pending.current, now = clickAt.current;
    intended.current = i === real.current && !p ? null : { key: items[i].key, tries: 0, at: now };
    (document as unknown as { activeViewTransition?: { skipTransition(): void } }).activeViewTransition?.skipTransition();
    if (p?.i === i) return; // the same tab again: its first deadline stands
    clearTimeout(dueT.current);
    pending.current = i !== real.current ? { i, at: now } : null;
    if (pending.current) dueT.current = setTimeout(() => { drop(); settle(); }, PENDING_MS);
  };
  useEffect(() => { real.current = cur; });
  useEffect(() => {
    // the real tab arrived. If the router committed an older push after the newest tap, send the newest again (replace: no
    // in-between tabs in the history); the pressed tab stays marked until it is the real one.
    // eslint-disable-next-line react-hooks/purity -- an effect, never render: the compiler misreads it once Link takes the onNavigate closure
    const want = intended.current && !isStale(intended.current.at, performance.now()) ? intended.current : null, to = settleTo(want?.key ?? null, current, want?.tries ?? 0), it = items.find((x) => x.key === to);
    if (want && it) { want.tries++; router.replace(it.href); return; }
    drop(); mark(null);
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Back/Forward drops what a tap was opening, so the newest-tap retry never replaces back to it
    const pop = () => { drop(); settle(); };
    // a press whose finger lifted off the bar has no pointerup here and no click on a tab: the pill goes back (window: after React)
    const lost = (e: PointerEvent) => { const g = drag.current; if (g && g.id === e.pointerId) { drag.current = null; settle(); } };
    addEventListener('popstate', pop); addEventListener('pointerup', lost); addEventListener('pointercancel', lost);
    return () => { removeEventListener('popstate', pop); removeEventListener('pointerup', lost); removeEventListener('pointercancel', lost); clearTimeout(watchT.current); clearTimeout(dueT.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
      const i = tabs().indexOf(a);
      e.preventDefault(); e.stopPropagation(); mark(i); go(i); watch(i, e.timeStamp); a.click();
    };
    document.addEventListener('click', through, true);
    return () => document.removeEventListener('click', through, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onDown = (e: React.PointerEvent) => {
    swallow.current = 0; // every press starts clean: a flag left over from a drag can never eat this tap
    const a = (e.target as Element).closest<HTMLAnchorElement>('.bnav-item'), i = tabs().indexOf(a as HTMLAnchorElement);
    if (i < 0 || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // a modified click opens a new tab: this bar stays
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
    if (!g.moved) { watch(g.i, e.timeStamp); return; } // a tap: the browser's own click on the link opens the tab
    swallow.current = swallowUntil(e.timeStamp);
    const i = restingTab(centers.current, g.i, at(), g.v);
    haptic(); go(i);
    const a = tabs()[i];
    if (a && a.getAttribute('aria-current') !== 'page') { mark(i); watch(i, e.timeStamp); a.click(); } else settle();
  };
  const onCancel = (e: React.PointerEvent) => {
    const g = drag.current; if (!g || g.id !== e.pointerId) return;
    drag.current = null; settle(); // the browser took the gesture (a vertical pan): back to the truth
  };

  return <BottomNavigation ref={nav} value={current} scrollBehavior="none" className="bnav" aria-label={label} dir={dir}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel} onLostPointerCapture={(e) => { if (e.target === e.currentTarget) onCancel(e); }}
    onClickCapture={(e) => {
      // the click after a drag is eaten; so is a second tap on the tab that is already opening (every extra push re-renders the page
      // again while it is still arriving). A tap on any other tab is never dropped: the newest target wins.
      const i = tabs().indexOf((e.target as Element).closest('.bnav-item') as HTMLAnchorElement), p = pending.current;
      if (e.isTrusted && (isSwallowing(swallow.current, e.timeStamp) || (p && p.i === i && !isStale(p.at, e.timeStamp)))) { e.preventDefault(); e.stopPropagation(); }
      swallow.current = 0; clickAt.current = e.timeStamp; // pending and intended are set by onNavigate, only when Link really navigates
    }}>
    <span ref={pill} className="bnav-pill" aria-hidden="true"><span /><span /><span /></span>
    <ul className="bnav-row">
      {items.map((it, k) => <li key={it.key}>
        <BottomNavigationItem value={it.key} asChild tapScale={0.97}>
          <Link href={it.href} prefetch className="bnav-item" draggable={false} aria-label={it.label} onNavigate={() => onNavigate(k)}>
            <Ic n={it.icon} /><span className="bnav-label">{it.label}</span>
          </Link>
        </BottomNavigationItem>
      </li>)}
    </ul>
  </BottomNavigation>;
});
