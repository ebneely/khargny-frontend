import { describe, expect, it } from 'vitest';
import { adEventOf, createAdOnce, promoOf } from './promo';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const base = { promotionPlacement: 'city', promotionScope: id(9) };

describe('promoOf (a paid card names the slot it was sold for)', () => {
  it('reads a campaign card', () => {
    expect(promoOf({ ...base, source: 'campaign', campaignId: id(1) })).toEqual({ source: 'campaign', campaignId: id(1), placement: 'city', scope: id(9) });
  });
  it('reads a plan card by its subscription and a shuffle card by its test', () => {
    expect(promoOf({ ...base, source: 'plan', subscriptionId: id(2), campaignId: null })?.subscriptionId).toBe(id(2));
    expect(promoOf({ ...base, source: 'shuffle', testId: id(3) })?.testId).toBe(id(3));
  });
  it('is null for an organic card or an incomplete slot', () => {
    expect(promoOf({})).toBeNull();
    expect(promoOf({ ...base, source: 'campaign' })).toBeNull();
    expect(promoOf({ ...base, source: 'plan', campaignId: id(1) })).toBeNull();
    expect(promoOf({ source: 'campaign', campaignId: id(1), promotionPlacement: 'nowhere', promotionScope: 'x' })).toBeNull();
    expect(promoOf({ source: 'campaign', campaignId: 'nope', promotionPlacement: 'city', promotionScope: 'x' })).toBeNull();
  });
});

describe('adEventOf and createAdOnce', () => {
  const promo = promoOf({ ...base, source: 'campaign', campaignId: id(1) })!;
  it('carries the place and the type', () => {
    const e = adEventOf(promo, id(5), 'impression', new Date('2026-12-02T10:00:00Z'));
    expect(e).toMatchObject({ source: 'campaign', campaignId: id(1), placeId: id(5), placement: 'city', type: 'impression', occurredAt: '2026-12-02T10:00:00.000Z' });
  });
  it('counts an impression once per 30 minutes and a double tap once', () => {
    let t = 0;
    const once = createAdOnce(() => t);
    expect(once(promo, id(5), 'impression')).toBe(true);
    t = 29 * 60_000; expect(once(promo, id(5), 'impression')).toBe(false);
    t = 31 * 60_000; expect(once(promo, id(5), 'impression')).toBe(true);
    expect(once(promo, id(5), 'tap')).toBe(true);
    t += 1000; expect(once(promo, id(5), 'tap')).toBe(false);
    t += 6000; expect(once(promo, id(5), 'tap')).toBe(true);
    expect(once(promo, id(6), 'impression')).toBe(true); // another place is its own card
  });
});
