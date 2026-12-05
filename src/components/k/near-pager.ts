// Home's Near you pager (b45 #1): one place per page, swiped sideways like the app. The pager's scroll is read only once it
// settles, never per frame; a swipe sets the same index the auto-advance does and holds the auto-advance for 10 s.
export const HOLD_MS = 5000;
export const SWIPE_PAUSE_MS = 10_000;
/** No scroll event for this long = the swipe (or the snap after it) has come to rest, where `scrollend` is missing. */
export const SETTLE_MS = 120;

/** The page a pager rests on. RTL pagers scroll to negative offsets, so the distance from the start is the absolute value. */
export function pageAt(scrollLeft: number, width: number, count: number): number {
  if (!(width > 0) || count < 1) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(Math.abs(scrollLeft) / width)));
}

/** The scroll offset that shows page `i` (negative in RTL). */
export const offsetOf = (i: number, width: number, rtl: boolean) => (rtl ? -1 : 1) * i * width;

/** How long the current place holds before the auto-advance moves on: the normal hold, or longer while a swipe's pause runs. */
export const holdFor = (now: number, pausedUntil: number) => Math.max(HOLD_MS, pausedUntil - now);
