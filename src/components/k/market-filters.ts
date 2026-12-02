// The Marketplace's choices and what they ask of GET /v1/tourism/trips: the address (?where= ?cat= ?f=), the price buckets,
// the "When" date ranges (Cairo dates) and the day-trip test. Pure functions, so they are tested without a browser.
import type { Trip } from '@/lib/trips/api';
import type { Lang } from './rules';

export const MARKET_CATS = ['day_trip', 'desert_safari', 'sea_diving', 'nile', 'history', 'camping', 'adventure', 'food'] as const;
export const CAT_ICON: Record<(typeof MARKET_CATS)[number], string> = { day_trip: 'sun', desert_safari: 'compass', sea_diving: 'waves', nile: 'sailboat', history: 'landmark', camping: 'tent', adventure: 'mountain', food: 'utensils' };
export type MWhen = '' | 'weekend' | 'week' | 'month';
export type MLen = '' | 'day' | 'multi';
export type MKind = '' | 'trip' | 'event';
/** where: a city slug; cat: a category key; price: "min-max" (either side may be empty); the rest are the Filters sheet's. */
export type MF = { where: string; cat: string; price: string; when: MWhen; len: MLen; seats: boolean; kind: MKind };
export const NO_MF: MF = { where: '', cat: '', price: '', when: '', len: '', seats: false, kind: '' };

export const loc = (lang: Lang) => (lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
export const tripTitle = (t: Pick<Trip, 'title' | 'titleEn'>, lang: Lang) => (lang === 'en' && t.titleEn) || t.title;
export const tripDate = (t: Pick<Trip, 'startsAt'>, lang: Lang) => new Date(t.startsAt).toLocaleDateString(loc(lang), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' }).replace(/[,،]/, '');

const pick = <T extends string>(v: string | null, ok: readonly T[], none: T): T => (ok.includes(v as T) ? (v as T) : none);
/** The choices an address holds. The filters are one list, ?f=price:500-1499,when:weekend,len:day,seats,kind:event (like Explore's ?f=). */
export function readMF(sp: URLSearchParams): MF {
  const f = Object.fromEntries((sp.get('f') || '').split(',').filter(Boolean).map((x) => { const i = x.indexOf(':'); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]; }));
  return {
    where: sp.get('where') || '', cat: pick(sp.get('cat'), MARKET_CATS, ''), price: /^\d*-\d*$/.test(f.price ?? '') && f.price !== '-' ? f.price : '',
    when: pick(f.when ?? null, ['weekend', 'week', 'month'], ''), len: pick(f.len ?? null, ['day', 'multi'], ''), seats: 'seats' in f, kind: pick(f.kind ?? null, ['trip', 'event'], ''),
  };
}
/** How many choices live inside the Filters sheet (the count on its pill); Where and Category have pills of their own. */
export const nMF = (m: MF) => [m.price, m.when, m.len, m.seats, m.kind].filter(Boolean).length;
export const anyMF = (m: MF) => !!(m.where || m.cat || nMF(m));
/** The address for these choices; `keep` brings along the words that are not choices (q, v). */
export function writeMF(m: MF, keep: URLSearchParams) {
  const q = new URLSearchParams();
  if (m.where) q.set('where', m.where);
  if (m.cat) q.set('cat', m.cat);
  const f = [m.price && `price:${m.price}`, m.when && `when:${m.when}`, m.len && `len:${m.len}`, m.seats && 'seats', m.kind && `kind:${m.kind}`].filter(Boolean);
  if (f.length) q.set('f', f.join(','));
  ['q', 'v'].forEach((k) => { const v = keep.get(k); if (v) q.set(k, v); });
  return q;
}

/** Cairo's calendar day of an instant, as YYYY-MM-DD. */
export const cairoDay = (d: Date | string | number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(d));
const addDays = (day: string, n: number) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
/** The dates a When asks for: this weekend (Friday and Saturday, or what is left of them), the next 7 days, the rest of this month. */
export function whenRange(w: Exclude<MWhen, ''>, now: Date = new Date()): { from: string; to: string } {
  const today = cairoDay(now), [y, m, d] = today.split('-').map(Number), dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (w === 'week') return { from: today, to: addDays(today, 7) };
  if (w === 'month') return { from: today, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
  const fri = addDays(today, dow === 6 ? -1 : (5 - dow + 7) % 7); // on a Saturday only that day is left
  return { from: dow === 6 ? today : fri, to: addDays(fri, 1) };
}
/** A day trip starts and ends on the same Cairo day. */
export const isDayTrip = (t: Pick<Trip, 'startsAt' | 'endsAt'>) => cairoDay(t.startsAt) === cairoDay(t.endsAt);

export type Bucket = { key: string; min?: number; max?: number };
// a round number near x: halves of its own power of ten (1,200 -> 1,000; 380 -> 400; 95 -> 100)
const nice = (x: number) => { const s = 10 ** Math.floor(Math.log10(Math.max(x, 1))) / 2; return Math.max(Math.round(x / s) * s, 1); };
/** Up to 3 price buckets (under a, a to b, b and over) from the facet price range; none when the range is a single price. */
export function priceBuckets(price: { min: number; max: number } | null | undefined): Bucket[] {
  if (!price || !(price.max > price.min)) return [];
  const step = (price.max - price.min) / 3;
  const cuts = [...new Set([nice(price.min + step), nice(price.min + 2 * step)])].filter((x) => x > price.min && x < price.max);
  if (!cuts.length) return [];
  return [{ key: `-${cuts[0] - 1}`, max: cuts[0] - 1 }, ...cuts.slice(1).map((x, i) => ({ key: `${cuts[i]}-${x - 1}`, min: cuts[i], max: x - 1 })), { key: `${cuts[cuts.length - 1]}-`, min: cuts[cuts.length - 1] }];
}
export const priceOf = (key: string): { min?: number; max?: number } => { const [a, b] = key.split('-'); return { ...(a ? { min: Number(a) } : {}), ...(b ? { max: Number(b) } : {}) }; };

/** What GET /v1/tourism/trips (and its facets) is asked for these choices. Length is not here: the backend has no duration param. */
export function tripParams(m: MF, q = '', now: Date = new Date()) {
  const p: Record<string, string> = { level: 'free' };
  if (q) p.q = q;
  if (m.cat) p.category = m.cat;
  if (m.where) p.city = m.where;
  if (m.kind) p.kind = m.kind;
  if (m.seats) p.seats = '1';
  if (m.price) { const { min, max } = priceOf(m.price); if (min != null) p.priceMin = String(min); if (max != null) p.priceMax = String(max); }
  if (m.when) Object.assign(p, whenRange(m.when, now));
  return p;
}
