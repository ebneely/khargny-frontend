import { describe, expect, it } from 'vitest';
import { HOLD_MS, SWIPE_PAUSE_MS, holdFor, offsetOf, pageAt } from './near-pager';

describe('Near you pager (b45 #1)', () => {
  it('reads the resting page in LTR and RTL (negative offsets)', () => {
    expect(pageAt(0, 340, 5)).toBe(0);
    expect(pageAt(340 * 2, 340, 5)).toBe(2);
    expect(pageAt(-340 * 3, 340, 5)).toBe(3);
    expect(pageAt(340 * 1.4, 340, 5)).toBe(1); // a snap still in flight rounds to the nearest page
  });
  it('never leaves the list and survives an unmeasured pager', () => {
    expect(pageAt(340 * 9, 340, 5)).toBe(4);
    expect(pageAt(100, 0, 5)).toBe(0);
    expect(pageAt(100, 340, 0)).toBe(0);
  });
  it('page offsets mirror in RTL and round-trip', () => {
    expect(offsetOf(2, 340, false)).toBe(680);
    expect(offsetOf(2, 340, true)).toBe(-680);
    for (const rtl of [false, true]) for (let i = 0; i < 5; i++) expect(pageAt(offsetOf(i, 340, rtl), 340, 5)).toBe(i);
  });
  it('a swipe holds the auto-advance 10 s, then the normal 5 s hold returns', () => {
    const t = 1_000_000;
    expect(holdFor(t, t + SWIPE_PAUSE_MS)).toBe(10_000);
    expect(holdFor(t + 4_000, t + SWIPE_PAUSE_MS)).toBe(6_000);
    expect(holdFor(t + 20_000, t + SWIPE_PAUSE_MS)).toBe(HOLD_MS);
    expect(holdFor(t, 0)).toBe(HOLD_MS);
  });
});
