import type { Locale } from '@/i18n/dictionaries';

/**
 * Title and description of the pages that are not built from a place's own facts (S12). One table, used by the pages
 * and by the uniqueness test, so a page cannot get a copy the test never saw. `title` is the page's own words: the brand
 * suffix and the 60-character fit are added by `pageMetadata` (src/lib/seo.ts); the home title is `homeTitle`.
 */
export type StaticPage = 'explorer' | 'trips' | 'marketplace' | 'contact' | 'privacy';

type Copy = { title: string; description: string };

export const STATIC_PAGE_META: Record<StaticPage, Record<Locale, Copy>> = {
  explorer: {
    en: { title: 'Places to go in Egypt: restaurants, cafes, beaches', description: 'Restaurants, cafes, beaches, hotels and landmarks across Egypt, open now, tonight or this weekend.' },
    ar: { title: 'أماكن خروج في مصر: مطاعم وكافيهات وشواطئ', description: 'مطاعم وكافيهات وشواطئ وفنادق ومعالم في كل مصر، مفتوحة دلوقتي أو بالليل أو الويك إند.' },
  },
  trips: {
    en: { title: 'Trips in Egypt from verified travel managers', description: 'Trips from Travel Managers verified by 5argny: Dahab, Siwa, Fayoum and more. Book early and collect 250 EGP cash at the office.' },
    ar: { title: 'رحلات في مصر من مديري رحلات موثّقين', description: 'رحلات من مديري رحلات موثّقين من خرجني: دهب، سيوة، الفيوم وأكتر. احجز بدري وخد ٢٥٠ جنيه كاش من المكتب.' },
  },
  marketplace: {
    en: { title: 'Free marketplace for trips and events in Egypt', description: 'Trips and events from anyone, listed for free on 5argny. Not supervised by 5argny: the deal is between you and the organizer.' },
    ar: { title: 'سوق الرحلات والفعاليات المجاني في مصر', description: 'رحلات وفعاليات من أي حد، معروضة ببلاش على خرجني. مش تحت إشراف خرجني: الاتفاق بينك وبين المنظّم.' },
  },
  contact: {
    en: { title: 'Contact us', description: 'Suggest a place, report something inaccurate, or get in touch with the 5argny team.' },
    ar: { title: 'تواصل معانا', description: 'اقترح مكان، أو بلّغنا عن معلومة غلط، أو كلّم فريق خرجني.' },
  },
  privacy: {
    en: { title: 'Privacy policy', description: 'How 5argny handles your data: what is stored, why, and how you control it.' },
    ar: { title: 'سياسة الخصوصية', description: 'خرجني بيتعامل إزاي مع بياناتك: إحنا بنحفظ إيه، وليه، وإنت بتتحكم فيها إزاي.' },
  },
};

/**
 * The home page (S16 positioning). The title states the name as people type it ("5argny") next to «خرجني»: a search
 * engine cannot read the logo, and while the site wrote only "Khargny" Google treated "5argny" as a typo.
 */
export const HOME_META: Record<Locale, Copy> = {
  en: {
    title: 'The discovery engine for Egypt · 5argny (Khargny)',
    description: '5argny (Khargny) is the discovery engine for Egypt: where to go tonight, what to do this weekend, where to travel and which trips are worth it.',
  },
  ar: {
    title: 'محرك اكتشاف مصر · خرجني (5argny)',
    description: 'خرجني (5argny) محرك اكتشاف مصر: تخرج فين الليلة، تعمل إيه الويك إند، تسافر فين، وأنهي رحلات تستاهل.',
  },
};

/** A team collection (/c/<slug>): "Top rated in Egypt" and the first three places by name. */
export function collectionMeta(
  raw: { title?: string; titleEn?: string | null; places?: { name?: string; nameEn?: string | null }[] },
  locale: Locale,
): Copy {
  const ar = locale === 'ar';
  const title = (ar ? raw.title : raw.titleEn || raw.title) || '';
  const places = raw.places ?? [];
  const names = places.slice(0, 3).map((p) => (ar ? p.name : p.nameEn || p.name)).filter(Boolean).join(ar ? '، ' : ', ');
  return {
    title: ar ? title : `${title} in Egypt`,
    description: ar
      ? `${title}: ${places.length} مكان من اختيار فريق خرجني، منهم ${names}.`
      : `${title}: ${places.length} places picked by the 5argny team, including ${names}.`,
  };
}

/** One trip: its own title and description, or the destination and agency when the text is empty. */
export function tripMeta(
  trip: { title: string; titleEn?: string | null; description?: string | null; destination?: string; agency?: { name?: string } },
  locale: Locale,
): Copy {
  const text = (trip.description ?? '').trim().slice(0, 160);
  // A short or empty description is topped up with where it goes and who runs it, so the snippet is a sentence.
  const where = locale === 'ar'
    ? `رحلة إلى ${trip.destination} مع ${trip.agency?.name} على خرجني.`
    : `Trip to ${trip.destination} with ${trip.agency?.name} on 5argny.`;
  return {
    title: locale === 'en' && trip.titleEn ? trip.titleEn : trip.title,
    description: text.length >= 70 ? text : text ? `${text}. ${where}` : where,
  };
}
