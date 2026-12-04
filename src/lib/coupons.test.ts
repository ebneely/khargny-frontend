import { describe, expect, it } from 'vitest';
import { en, ar } from '@5argny/core/copy';
import { couponCapLine, couponStub, couponTitle, couponUntilLine, couponWhere, proofRefreshIn } from './coupons';

const pct = { valueKind: 'percent' as const, value: 25, capEgp: 200 };
const egp = { valueKind: 'egp' as const, value: 1500, capEgp: null };

describe('coupon labels (same as the app, W63)', () => {
  it('stub: percent with OFF/خصم, fixed EGP in both languages, western digits', () => {
    expect(couponStub(pct, en.coupons)).toEqual({ big: '25%', small: 'OFF' });
    expect(couponStub(pct, ar.coupons)).toEqual({ big: '25%', small: 'خصم' });
    expect(couponStub(egp, en.coupons)).toEqual({ big: '1,500 EGP', small: '' });
    expect(couponStub(egp, ar.coupons)).toEqual({ big: '1,500 ج.م', small: '' });
  });

  it('cap: a percent coupon says it, a fixed one never does', () => {
    expect(couponCapLine(pct, en.coupons)).toBe('Up to 200 EGP');
    expect(couponCapLine(pct, ar.coupons)).toBe('لحد 200 ج.م');
    expect(couponCapLine({ ...pct, capEgp: 2000 }, en.coupons)).toBe('Up to 2,000 EGP');
    expect(couponCapLine(egp, en.coupons)).toBeNull();
    expect(couponCapLine({ ...pct, capEgp: null }, en.coupons)).toBeNull();
  });

  it('title and where in the reading language', () => {
    expect(couponTitle({ titleEn: 'Dinner on us', titleAr: 'العشا علينا' }, 'ar')).toBe('العشا علينا');
    expect(couponTitle({ titleEn: ' ', titleAr: 'العشا علينا' }, 'en')).toBe('العشا علينا');
    const place = { id: 'p', name: 'عون كافيه', nameEn: 'Aoun Cafe', slug: 'aoun' };
    expect(couponWhere({ place, trip: null }, 'en', en.coupons)).toBe('Aoun Cafe');
    expect(couponWhere({ place, trip: null }, 'ar', ar.coupons)).toBe('عون كافيه');
    expect(couponWhere({ place: null, trip: { id: 't', title: 'Siwa 3 days' } }, 'en', en.coupons)).toBe('Siwa 3 days');
    expect(couponWhere({ place: null, trip: null }, 'en', en.coupons)).toBe('Any place on 5argny');
    expect(couponWhere({ place: null, trip: null }, 'ar', ar.coupons)).toBe('أي مكان على خرجني');
  });

  it('valid until: Cairo day, English AM/PM, western digits in Arabic too', () => {
    // 21:59 UTC on Thu 31 Dec 2026 is 23:59 in Cairo (+02:00)
    expect(couponUntilLine('2026-12-31T21:59:00.000Z', 'en', en.coupons)).toBe('Valid until Thu 31 Dec, 11:59 PM');
    expect(couponUntilLine('2026-12-31T21:59:00.000Z', 'ar', ar.coupons)).toBe('صالح لحد الخميس 31 ديسمبر، ⁦11:59 PM⁩');
    // 22:30 UTC is 00:30 on Fri 1 Jan in Cairo; noon is PM
    expect(couponUntilLine('2026-12-31T22:30:00.000Z', 'en', en.coupons)).toBe('Valid until Fri 1 Jan, 12:30 AM');
    expect(couponUntilLine('2027-01-02T10:00:00.000Z', 'en', en.coupons)).toBe('Valid until Sat 2 Jan, 12:00 PM');
  });

  it('proof refresh: just after refreshAt, kept between 1 s and 65 s', () => {
    const now = Date.parse('2026-12-04T20:00:00.000Z');
    expect(proofRefreshIn('2026-12-04T20:00:42.000Z', now)).toBe(42_500);
    expect(proofRefreshIn('2026-12-04T19:59:00.000Z', now)).toBe(1_000);
    expect(proofRefreshIn('2026-12-04T20:10:00.000Z', now)).toBe(65_000);
    expect(proofRefreshIn(null, now)).toBe(60_000);
    expect(proofRefreshIn('nonsense', now)).toBe(60_000);
  });
});
