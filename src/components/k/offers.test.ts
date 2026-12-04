import { describe, expect, it } from 'vitest';
import { offerUntil, offerValue } from './offers';

describe('offer value label', () => {
  it('percent in English and Arabic', () => {
    expect(offerValue({ kind: 'percent', value: 15 }, 'en')).toBe('15% off');
    expect(offerValue({ kind: 'percent', value: 15 }, 'ar')).toBe('خصم 15%');
  });
  it('EGP in English and Arabic, Western digits with grouping', () => {
    expect(offerValue({ kind: 'egp', value: 100 }, 'en')).toBe('100 EGP off');
    expect(offerValue({ kind: 'egp', value: 100 }, 'ar')).toBe('خصم 100 ج.م');
    expect(offerValue({ kind: 'egp', value: 1500 }, 'ar')).toBe('خصم 1,500 ج.م');
  });
});

describe('offer Until date (Cairo calendar)', () => {
  it('a plain day, EN and AR', () => {
    expect(offerUntil('2025-12-13T18:00:00.000Z', 'en')).toBe('Until Sat 13 Dec');
    expect(offerUntil('2025-12-13T18:00:00.000Z', 'ar')).toBe('لحد السبت 13 ديسمبر');
  });
  it('the day is Cairo\'s, not UTC\'s (UTC+2 in December)', () => {
    expect(offerUntil('2025-12-12T21:59:00.000Z', 'en')).toBe('Until Fri 12 Dec'); // 23:59 Cairo
    expect(offerUntil('2025-12-12T22:30:00.000Z', 'en')).toBe('Until Sat 13 Dec'); // 00:30 Cairo next day
    expect(offerUntil('2025-12-12T22:30:00.000Z', 'ar')).toBe('لحد السبت 13 ديسمبر');
  });
});
