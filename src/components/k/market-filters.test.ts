import { describe, expect, it } from 'vitest';
import { anyMF, isDayTrip, nMF, priceBuckets, readMF, tripDate, tripParams, whenRange, writeMF } from './market-filters';

describe('market filters', () => {
  it('a trip date is the Cairo day, whatever zone the browser is in', () => {
    // 22:30 UTC on Thursday 3 Dec is already Friday 4 Dec in Cairo (UTC+2)
    expect(tripDate({ startsAt: '2026-12-03T22:30:00Z' }, 'en')).toBe('Fri 4 Dec');
  });
  it('price buckets: about 3, round numbers, none for a single price', () => {
    expect(priceBuckets({ min: 300, max: 3000 })).toEqual([{ key: '-999', max: 999 }, { key: '1000-1999', min: 1000, max: 1999 }, { key: '2000-', min: 2000 }]);
    expect(priceBuckets({ min: 100, max: 160 }).length).toBeGreaterThan(0);
    expect(priceBuckets({ min: 500, max: 500 })).toEqual([]);
    expect(priceBuckets(null)).toEqual([]);
  });
  it('When dates are Cairo dates (the weekend is Friday and Saturday)', () => {
    // 2026-11-29 is a Sunday; 23:30 UTC on the 28th is already the 29th in Cairo (UTC+2)
    expect(whenRange('weekend', new Date('2026-11-28T23:30:00Z'))).toEqual({ from: '2026-12-04', to: '2026-12-05' });
    expect(whenRange('weekend', new Date('2026-12-04T10:00:00Z'))).toEqual({ from: '2026-12-04', to: '2026-12-05' });
    expect(whenRange('weekend', new Date('2026-12-05T10:00:00Z'))).toEqual({ from: '2026-12-05', to: '2026-12-05' });
    expect(whenRange('week', new Date('2026-11-28T23:30:00Z'))).toEqual({ from: '2026-11-29', to: '2026-12-06' });
    expect(whenRange('month', new Date('2026-11-28T23:30:00Z'))).toEqual({ from: '2026-11-29', to: '2026-11-30' });
  });
  it('a day trip starts and ends on the same Cairo day', () => {
    expect(isDayTrip({ startsAt: '2026-12-04T05:00:00Z', endsAt: '2026-12-04T15:00:00Z' })).toBe(true);
    expect(isDayTrip({ startsAt: '2026-12-04T05:00:00Z', endsAt: '2026-12-05T15:00:00Z' })).toBe(false);
    expect(isDayTrip({ startsAt: '2026-12-04T21:30:00Z', endsAt: '2026-12-04T23:00:00Z' })).toBe(false); // 23:30 Fri to 01:00 Sat in Cairo
  });
  it('the address round-trips and becomes the API question', () => {
    const m = readMF(new URLSearchParams('where=cairo&cat=nile&f=price:1000-1999,when:week,seats,kind:event&v=1'));
    // b47 #6: an old link with kind:event is read, but kind is ignored (not kept, not counted, not sent)
    expect(m).toEqual({ where: 'cairo', cat: 'nile', price: '1000-1999', when: 'week', len: '', seats: true, kind: '' });
    expect(nMF(m)).toBe(3);
    expect(writeMF(m, new URLSearchParams('v=1&q=x')).toString()).toBe('where=cairo&cat=nile&f=price%3A1000-1999%2Cwhen%3Aweek%2Cseats&q=x&v=1');
    const p = tripParams(m, '', new Date('2026-11-28T23:30:00Z'));
    expect(p).toMatchObject({ level: 'free', category: 'nile', city: 'cairo', seats: '1', priceMin: '1000', priceMax: '1999', from: '2026-11-29', to: '2026-12-06' });
    expect(p).not.toHaveProperty('kind');
    expect(anyMF(readMF(new URLSearchParams('f=kind:event')))).toBe(false);
    expect(readMF(new URLSearchParams('cat=bogus&f=price:-,when:never')).cat).toBe('');
  });
});
