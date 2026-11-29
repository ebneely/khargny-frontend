import { describe, expect, it } from 'vitest';
import { nowIn } from './rules';

// Egypt runs UTC+2 in winter and UTC+3 under its summer time (April to October), so the same UTC instant reads
// differently in the two halves of the year. `time` (the prototype's ?time=HH:MM) still wins over the clock.
describe('nowIn', () => {
  it('reads the Cairo wall clock for a winter instant', () => {
    const now = nowIn(null, Date.UTC(2026, 0, 15, 10, 30)); // 2026-01-15T10:30Z, Cairo UTC+2
    expect([now.date.getFullYear(), now.date.getMonth(), now.date.getDate(), now.date.getHours(), now.date.getMinutes()]).toEqual([2026, 0, 15, 12, 30]);
    expect([now.h, now.m, now.mins, now.day]).toEqual([12, 30, 750, 4]); // Thursday
  });

  it('reads the Cairo wall clock for a summer instant', () => {
    const now = nowIn(null, Date.UTC(2026, 6, 15, 10, 30)); // 2026-07-15T10:30Z, Cairo UTC+3
    expect([now.date.getFullYear(), now.date.getMonth(), now.date.getDate(), now.date.getHours(), now.date.getMinutes()]).toEqual([2026, 6, 15, 13, 30]);
    expect([now.h, now.m, now.mins, now.day]).toEqual([13, 30, 810, 3]); // Wednesday
  });

  it('lets ?time=HH:MM win over the clock', () => {
    const now = nowIn('23:58', Date.UTC(2026, 0, 15, 10, 30));
    expect([now.h, now.m, now.mins]).toEqual([23, 58, 1438]);
  });
});
