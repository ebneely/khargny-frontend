// Row 15: a place's live offers (GET /v1/places/:slug/offers). Plain module so Vitest can check the labels.
import { copy, fill, type Lang } from '@5argny/core/copy';

export type PlaceOffer = { id: string; titleAr: string; titleEn: string | null; kind: 'percent' | 'egp'; value: number; startsAt: string; endsAt: string; eventId: string | null };

/** "15% off" / "خصم 15%", "100 EGP off" / "خصم 100 ج.م"; Western digits in both languages. */
export const offerValue = (o: Pick<PlaceOffer, 'kind' | 'value'>, lang: Lang) =>
  fill(o.kind === 'percent' ? copy[lang].place.offPercent : copy[lang].place.offEgp, { n: o.value.toLocaleString('en-US') });

/** "Until Sat 13 Dec" / "لحد السبت 13 ديسمبر": the last day on the Cairo calendar, whatever the device's zone. */
export function offerUntil(endsAt: string, lang: Lang) {
  const parts = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', {
    timeZone: 'Africa/Cairo', weekday: lang === 'en' ? 'short' : 'long', day: 'numeric', month: lang === 'en' ? 'short' : 'long',
  }).formatToParts(new Date(endsAt));
  const part = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return fill(copy[lang].place.until, { date: `${part('weekday')} ${part('day')} ${part('month')}` });
}
