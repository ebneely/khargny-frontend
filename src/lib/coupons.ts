// Row 19 (W66): coupons from 5argny on the website. The shapes of the live backend (GET /v1/me/coupons, /v1/me/coupons/:id) and
// the pure label rules, the same as the app's lib/coupons/coupons.ts (W63): value, cap, where, valid until, proof refresh.
type Lang = 'en' | 'ar';
export type CouponValueKind = 'percent' | 'egp';
export type CouponStatus = 'active' | 'used' | 'expired';
/** GET /me/coupons?status= (one item). */
export type Coupon = {
  id: string; scopeType: 'place' | 'trip' | 'any_place';
  place: { id: string; name: string; nameEn: string | null; slug: string } | null; trip: { id: string; title: string } | null;
  valueKind: CouponValueKind; value: number; capEgp: number | null; validFrom: string; validUntil: string;
  usesTotal: number; usesLeft: number; titleEn: string; titleAr: string; state: CouponStatus | 'revoked';
};
/** The rotating proof: QR and C-XXXX-XXXX code, both good for this 60 s window (and the one before). */
export type CouponProof = { qr: string; code: string; refreshAt: string };
/** GET /me/coupons/:id. The proof is null once the coupon cannot be used. */
export type CouponDetail = Coupon & { proof: CouponProof | null };

type Words = { off: string; egp: string; upTo: string; validUntil: string; anyPlace: string };
const fillN = (s: string, n: string) => s.replace('{n}', n);
/** Western digits everywhere (owner rule), thousands with a comma. */
const num = (n: number) => Math.round(n).toLocaleString('en-US');

/** The stub: "25%" over "OFF" / "خصم"; a fixed coupon reads "150 EGP" / "150 ج.م" with nothing under it. */
export const couponStub = (c: { valueKind: CouponValueKind; value: number }, w: Pick<Words, 'off' | 'egp'>) =>
  c.valueKind === 'percent' ? { big: `${num(c.value)}%`, small: w.off } : { big: fillN(w.egp, num(c.value)), small: '' };
/** A percent coupon always says its cap: "Up to 200 EGP" / "لحد 200 ج.م". */
export const couponCapLine = (c: { valueKind: CouponValueKind; capEgp: number | null }, w: Pick<Words, 'upTo'>) =>
  c.valueKind === 'percent' && c.capEgp != null ? fillN(w.upTo, num(c.capEgp)) : null;
/** The title in the reading language (the other one when it is missing). */
export const couponTitle = (c: { titleEn: string; titleAr: string }, lang: Lang) =>
  (lang === 'en' ? c.titleEn?.trim() || c.titleAr : c.titleAr?.trim() || c.titleEn) ?? '';
/** Where it works: the place (its English name in English), the trip, or any place on 5argny. */
export const couponWhere = (c: Pick<Coupon, 'place' | 'trip'>, lang: Lang, w: Pick<Words, 'anyPlace'>) =>
  c.place ? (lang === 'en' && c.place.nameEn?.trim() ? c.place.nameEn : c.place.name) : c.trip ? c.trip.title : w.anyPlace;

const DAYS = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ar: ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'] };
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
};
const cairo = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });

/** "Valid until Thu 31 Dec, 11:59 PM" / "صالح لحد الخميس 31 ديسمبر، 11:59 PM": the Cairo clock, English AM/PM and Western digits in both languages. */
export function couponUntilLine(iso: string, lang: Lang, w: Pick<Words, 'validUntil'>) {
  const p: Record<string, number> = {};
  for (const x of cairo.formatToParts(new Date(iso))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  const h = p.hour % 24, month = MONTHS[lang][p.month - 1], dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  const day = `${DAYS[lang][dow]} ${p.day} ${lang === 'en' ? month.slice(0, 3) : month}`;
  const time = `${h % 12 || 12}:${String(p.minute).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  // Arabic: the time sits in an LTR isolate (U+2066..U+2069), or the RTL line shows "PM 11:59"
  return w.validUntil.replace('{date}', lang === 'ar' ? `${day}، ⁦${time}⁩` : `${day}, ${time}`);
}

/** Milliseconds until the next proof: just after `refreshAt` (a little late so the server is in the new window), 1 s to 65 s. */
export function proofRefreshIn(refreshAt: string | null | undefined, now = Date.now()) {
  const at = refreshAt ? Date.parse(refreshAt) : NaN;
  if (Number.isNaN(at)) return 60_000;
  return Math.min(65_000, Math.max(1_000, at - now + 500));
}
