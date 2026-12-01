// Row 201: one open thing app-wide (a card's achievement chip OR its expanded plate). Anything else the person does folds it:
// scrolling anything more than 8 px, a tap anywhere outside the open card, leaving the screen (history, hidden tab), opening a
// sheet. The card's own unmount and its leaving the viewport also fold it (place.tsx). The listeners live only while something is open.
let openId: string | null = null;
const subs = new Set<() => void>();
let detach: (() => void) | null = null;
const SCROLL_PX = 8, GRACE_MS = 350; // the plate's own grow can nudge the page: its first moments are not the person's scroll

export const getOpen = () => openId;
export const subscribeOpen = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const foldAll = () => setOpen(null);

export function setOpen(id: string | null) {
  if (openId === id) return;
  openId = id;
  subs.forEach((f) => f());
  if (id && !detach) detach = attach();
  else if (!id && detach) { detach(); detach = null; }
}

function attach() {
  const at = Date.now();
  const seen = new WeakMap<EventTarget, number>(); // every scroller keeps its own travelled distance since the thing opened
  const last = new WeakMap<EventTarget, number>();
  const pos = (t: EventTarget) => (t === document || t === window ? scrollY : ((t as HTMLElement).scrollTop || 0) + ((t as HTMLElement).scrollLeft || 0));
  last.set(document, scrollY);
  const onScroll = (e: Event) => {
    if (Date.now() - at < GRACE_MS) { last.set(e.target!, pos(e.target!)); return; }
    const t = e.target!, p = pos(t), l = last.get(t);
    last.set(t, p);
    if (l == null) return; // the first reading of a scroller is its baseline
    const d = (seen.get(t) ?? 0) + Math.abs(p - l);
    seen.set(t, d);
    if (d > SCROLL_PX) foldAll();
  };
  const onDown = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('[data-fold-open]')) foldAll(); };
  const onHide = () => { if (document.hidden) foldAll(); };
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  document.addEventListener('pointerdown', onDown, true);
  addEventListener('popstate', foldAll);
  document.addEventListener('visibilitychange', onHide);
  return () => {
    document.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('pointerdown', onDown, true);
    removeEventListener('popstate', foldAll);
    document.removeEventListener('visibilitychange', onHide);
  };
}
