// The tab bar's gesture rules, pure so Vitest can hold them (r74, measured in r72: a 14 px drift was projected onto a
// neighbour in 63 % of presses, and the click-swallow flag ate 77 % of the next real taps).

/** px a press must travel before it is a drag (was 8: ordinary finger drift on a tap reached it) */
export const DRAG_SLOP = 16;
/** px per ms below which a release is a settle, not a fling (a drifting thumb moves ~0.3) */
export const FLING_MIN_V = 0.5;
/** ms after a drag's release in which the browser's own click is still eaten; after that it is a real tap */
export const SWALLOW_MS = 350;

export const isDrag = (dx: number) => Math.abs(dx) >= DRAG_SLOP;

const nearest = (xs: number[], x: number) => xs.reduce((best, s, k) => (Math.abs(s - x) < Math.abs(xs[best] - x) ? k : best), 0);

/**
 * The tab a drag comes to rest on. `at` is where the pill is (its centre), `v` the finger's speed in px/ms, `pressed` the
 * tab it started on. The fling is projected (deceleration 0.998 per ms) only after the pill travelled more than half a
 * slot AND the finger moves faster than FLING_MIN_V; anything less settles on the tab nearest to where the pill is.
 */
export function restingTab(slots: number[], pressed: number, at: number, v: number): number {
  const gap = Math.min(...slots.slice(1).map((s, k) => Math.abs(s - slots[k])).concat(Infinity));
  const travelled = Math.abs(at - slots[pressed]);
  if (travelled > gap / 2 && Math.abs(v) >= FLING_MIN_V) return nearest(slots, at + (v * 0.998) / (1 - 0.998));
  return nearest(slots, at);
}

/** until when (timeStamp ms) the click that follows a drag is eaten */
export const swallowUntil = (releasedAt: number) => releasedAt + SWALLOW_MS;
export const isSwallowing = (until: number, now: number) => now < until;

/** a tap's page that has not arrived after this long is treated as lost: the same tab may be tapped again */
export const PENDING_MS = 4000;
export const isStale = (since: number, now: number) => now - since > PENDING_MS;

/** ms a plain tap waits for its link to start a navigation (W50); past it the click was eaten and the pill goes back */
export const TAP_MS = 350;
/**
 * W50: the pill moves on the press, before any navigation exists. Once TAP_MS has passed, it goes back unless a navigation
 * to the tapped tab started at or after the tap (`navigatedAt`, from Link's onNavigate; null if none for that tab).
 */
export const shouldRevert = ({ tappedAt, navigatedAt }: { tappedAt: number; navigatedAt: number | null }) =>
  navigatedAt == null || navigatedAt < tappedAt;

/** how many times the bar re-sends the newest tapped tab after the router committed an older one */
export const MAX_SETTLE = 3;
/**
 * Newest tap wins (r80). `intended` is the tab of the latest tap, `current` the tab the router just committed. The router can
 * commit an older, slower push after a newer one, so when they differ the bar sends the newest again (a replace, so the
 * in-between tabs do not fill the history). Returns the tab to send, or null when it is settled or the retries are spent.
 */
export function settleTo(intended: string | null, current: string, tries: number): string | null {
  return intended && intended !== current && tries < MAX_SETTLE ? intended : null;
}
