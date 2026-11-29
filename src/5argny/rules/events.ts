import { copy, type Lang } from '../copy/index.ts';

// A place's upcoming events (GET /v1/places/:idOrSlug/events): the when-line and the price text, in Cairo's wall
// clock and the site's digit rule (12-hour time, western digits) — 'Today · 8:00 pm', 'Tomorrow · 8:00 pm',
// 'Fri 5 Dec · 8:00 pm'; '150.00' shows as '150', and null is the copy's Free word.

const loc = (lang: Lang) => (lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'); // Arabic names, western digits
const fmts = new Map<string, Intl.DateTimeFormat>();
const fmt = (l: string, opts: Intl.DateTimeFormatOptions) => {
  const key = l + JSON.stringify(opts);
  let f = fmts.get(key);
  if (!f) { f = new Intl.DateTimeFormat(l, { timeZone: 'Africa/Cairo', ...opts }); fmts.set(key, f); }
  return f;
};

/** Cairo's calendar day of an instant, as plain numbers. Today and Tomorrow compare calendar days, never 24-hour
 *  offsets, so Egypt's DST switches (April forward, October back) cannot mislabel a day. */
const cairoDay = (at: number) => {
  const parts = fmt('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get('year'), m: get('month'), d: get('day') };
};

/** The when-line in Cairo time: Today, Tomorrow or 'Fri 5 Dec', then the 12-hour time. `now` is the instant the
 *  provider clock reads (useK().now.at) — never Date.now(), so the label matches the clock the page already shows. */
export function eventWhen(startsAt: string, lang: Lang, now: number): string {
  const at = Date.parse(startsAt);
  if (!Number.isFinite(at)) return '';
  const utc = (x: { y: number; m: number; d: number }) => Date.UTC(x.y, x.m - 1, x.d);
  const inDays = (utc(cairoDay(at)) - utc(cairoDay(now))) / 86_400_000;
  const when = inDays === 0 ? copy[lang].days.today : inDays === 1 ? copy[lang].days.tomorrow
    : fmt(loc(lang), { weekday: 'short', day: 'numeric', month: 'short' }).format(at).replace(/[,،]/g, '');
  const time = fmt(loc(lang), { hour: 'numeric', minute: '2-digit', hour12: true }).format(at);
  return `${when} · ${time}`;
}

/** The chip's text: the copy's Free word for a free event, otherwise the price without its .00 ('150', '75.50').
 *  The EGP unit is the caller's (units.egp), so the number alone stays testable. */
export function eventPrice(price: string | null, lang: Lang = 'en'): string {
  if (price == null) return copy[lang].place.free;
  const n = Number(price);
  return Number.isFinite(n) ? (Number.isInteger(n) ? String(n) : n.toFixed(2)) : price;
}
