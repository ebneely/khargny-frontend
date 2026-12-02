// Row 215: a paid card says which slot sold it. The list routes add `source`, `campaignId`, `subscriptionId`, `testId`,
// `promotionPlacement` and `promotionScope` to it; the sponsored impression and tap the backend bills and caps on are built
// from those, so a card without them (or with the wrong ones) sends nothing. Pure: the web, the app and the tests share it.
const SOURCES = ['campaign', 'always_on', 'plan', 'shuffle'] as const;
const PLACEMENTS = ['featured', 'top10', 'city', 'area', 'category', 'search', 'section'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Promo = {
  source: (typeof SOURCES)[number];
  campaignId?: string;
  subscriptionId?: string;
  testId?: string;
  placement: (typeof PLACEMENTS)[number];
  scope: string;
};
export type AdEventType = 'impression' | 'tap';

const uuid = (v: unknown): string | undefined => (typeof v === 'string' && UUID.test(v) ? v : undefined);

/** The slot a card was sold for, or null when it is not a paid card or its slot is incomplete. */
export function promoOf(raw: Record<string, unknown>): Promo | null {
  const source = SOURCES.find((s) => s === raw.source);
  const placement = PLACEMENTS.find((p) => p === raw.promotionPlacement);
  const scope = typeof raw.promotionScope === 'string' ? raw.promotionScope.slice(0, 250) : '';
  if (!source || !placement || !scope) return null;
  const campaignId = uuid(raw.campaignId), subscriptionId = uuid(raw.subscriptionId), testId = uuid(raw.testId);
  const ok = source === 'plan' ? !!subscriptionId : source === 'shuffle' ? !!testId : !!campaignId;
  if (!ok) return null;
  return { source, placement, scope, ...(campaignId ? { campaignId } : {}), ...(subscriptionId ? { subscriptionId } : {}), ...(testId ? { testId } : {}) };
}

/** One event of POST /v1/ads/events for a paid card. */
export function adEventOf(promo: Promo, placeId: string, type: AdEventType, at = new Date()) {
  return { ...promo, ...(UUID.test(placeId) ? { placeId } : {}), type, occurredAt: at.toISOString() };
}

/** The same paid card is counted once per window: an impression for 30 min, a tap for 5 s (a double tap is one). */
export function createAdOnce(now: () => number = Date.now) {
  const seen = new Map<string, number>();
  return (promo: Promo, placeId: string, type: AdEventType): boolean => {
    const key = `${type}|${promo.source}|${promo.campaignId ?? promo.subscriptionId ?? promo.testId}|${placeId}|${promo.scope}`;
    const t = now(), last = seen.get(key);
    if (last !== undefined && t - last < (type === 'impression' ? 30 * 60_000 : 5_000)) return false;
    seen.set(key, t);
    return true;
  };
}
