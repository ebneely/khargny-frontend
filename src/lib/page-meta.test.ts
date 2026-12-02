import { describe, expect, it } from 'vitest';
import type { Locale } from '@/i18n/dictionaries';
import {
  landingDescription,
  landingTitle,
  pageTitleSuffix,
  type LandingFacts,
  type LandingType,
} from './landing';
import { buildPlaceFacts, placeDescription, placeTitle } from './place-seo';
import { collectionMeta, HOME_META, STATIC_PAGE_META, tripMeta } from './page-meta';
import { clampDescription, fitTitle, titleSuffix } from './seo-text';

/**
 * S12: every page in the sitemap has its own title and meta description, in both languages, inside the limits
 * (title 60, description 155, both as published: brand suffix and clamp included). The pages are built here from
 * fixtures with the same functions the routes call; the numbers mirror the live landing index of 2026-12-02.
 */

type Page = { id: string; locale: Locale; title: string; description: string };
const LOCALES: Locale[] = ['en', 'ar'];

const CITY = {
  cairo: { name: 'القاهرة', nameEn: 'Cairo', slug: 'cairo' },
  giza: { name: 'الجيزة', nameEn: 'Giza', slug: 'giza' },
  ismailia: { name: 'الإسماعيلية', nameEn: 'Ismailia', slug: 'ismailia' },
  alexandria: { name: 'الإسكندرية', nameEn: 'Alexandria', slug: 'alexandria' },
  'port-said': { name: 'بورسعيد', nameEn: 'Port Said', slug: 'port-said' },
  'red-sea': { name: 'البحر الأحمر', nameEn: 'Red Sea', slug: 'red-sea' },
};
const CATEGORY = {
  restaurants: { name: 'مطاعم', nameEn: 'Restaurants', slug: 'restaurants' },
  cafes: { name: 'مقاهي', nameEn: 'Cafés', slug: 'cafes' },
};
const AREA = {
  'new-cairo': { name: 'التجمع', nameEn: 'New Cairo', slug: 'new-cairo' },
  'rehab-city': { name: 'الرحاب', nameEn: 'Rehab City', slug: 'rehab-city' },
  zamalek: { name: 'الزمالك', nameEn: 'Zamalek', slug: 'zamalek' },
  mohandessin: { name: 'المهندسين', nameEn: 'Mohandessin', slug: 'mohandessin' },
  '6th-of-october-city': { name: 'السادس من أكتوبر', nameEn: '6th of October City', slug: '6th-of-october-city' },
  'el-sheikh-zayed': { name: 'الشيخ زايد', nameEn: 'El Sheikh Zayed', slug: 'el-sheikh-zayed' },
  'ismailia-city-centre': { name: 'وسط مدينة الإسماعيلية', nameEn: 'Ismailia City Centre', slug: 'ismailia-city-centre' },
  temsah: { name: 'التمساح', nameEn: 'Temsah', slug: 'temsah' },
};

type Combo = [LandingType, keyof typeof CITY | null, keyof typeof AREA | null, keyof typeof CATEGORY | null, number];
const COMBOS: Combo[] = [
  ['category', null, null, 'restaurants', 58],
  ['category', null, null, 'cafes', 50],
  ['city', 'cairo', null, null, 44],
  ['city', 'ismailia', null, null, 24],
  ['city', 'giza', null, null, 23],
  ['city', 'alexandria', null, null, 5],
  ['city', 'port-said', null, null, 5],
  ['city', 'red-sea', null, null, 5],
  ['city-category', 'cairo', null, 'restaurants', 24],
  ['city-category', 'cairo', null, 'cafes', 19],
  ['city-category', 'giza', null, 'cafes', 13],
  ['city-category', 'ismailia', null, 'restaurants', 12],
  ['city-category', 'ismailia', null, 'cafes', 11],
  ['city-category', 'giza', null, 'restaurants', 9],
  ['area', 'cairo', 'new-cairo', null, 19],
  ['area', 'cairo', 'rehab-city', null, 13],
  ['area', 'ismailia', 'el-sheikh-zayed', null, 11],
  ['area', 'cairo', 'zamalek', null, 10],
  ['area', 'giza', '6th-of-october-city', null, 9],
  ['area', 'giza', 'mohandessin', null, 9],
  ['area', 'ismailia', 'ismailia-city-centre', null, 8],
  ['area', 'ismailia', 'temsah', null, 5],
  ['area-category', 'cairo', 'new-cairo', 'restaurants', 13],
  ['area-category', 'cairo', 'rehab-city', 'cafes', 8],
  ['area-category', 'ismailia', 'el-sheikh-zayed', 'cafes', 7],
  ['area-category', 'giza', '6th-of-october-city', 'cafes', 6],
  ['area-category', 'giza', 'mohandessin', 'restaurants', 6],
  ['area-category', 'ismailia', 'ismailia-city-centre', 'restaurants', 6],
  ['area-category', 'cairo', 'new-cairo', 'cafes', 5],
  ['area-category', 'cairo', 'rehab-city', 'restaurants', 5],
  ['area-category', 'cairo', 'zamalek', 'cafes', 5],
  ['area-category', 'cairo', 'zamalek', 'restaurants', 5],
];

const landingFacts = ([type, city, area, category, count]: Combo): LandingFacts => ({
  type,
  city: city ? CITY[city] : null,
  area: area ? AREA[area] : null,
  category: category ? CATEGORY[category] : null,
  count,
  openNow: Math.floor(count / 3),
  updatedAt: null,
  topCategories: [],
  topAreas: [],
});

/** What landing-page.tsx publishes (brand suffix, optional "- page 2"), then fitted like pageMetadata does. */
function landingPages(): Page[] {
  return COMBOS.flatMap((combo) =>
    LOCALES.flatMap((locale) => {
      const facts = landingFacts(combo);
      const brand = locale === 'ar' ? 'خرجني' : '5argny';
      const page = (n: number): Page => ({
        id: `landing ${combo.slice(0, 4).join('/')} p${n}`,
        locale,
        title: fitTitle(`${landingTitle(facts, locale)}${pageTitleSuffix(n, locale)} | ${brand}`, locale),
        description: clampDescription(landingDescription(facts, locale, n)),
      });
      // the longest lists have a page 2 of their own (S5): same description, its own title
      return combo[4] > 24 ? [page(1), page(2)] : [page(1)];
    }),
  );
}

const PLACES = [
  { slug: 'luuma', name: 'لوما', nameEn: 'Luuma', cat: ['cafes', 'مقاهي'], area: ['Zamalek', 'الزمالك'], hasMenu: true },
  { slug: 'zooba-zamalek', name: 'زوبا', nameEn: 'Zooba', cat: ['restaurants', 'مطاعم'], area: ['Zamalek', 'الزمالك'], hasMenu: true },
  { slug: 'zooba-maadi', name: 'زوبا', nameEn: 'Zooba', cat: ['restaurants', 'مطاعم'], area: ['Maadi', 'المعادي'], hasMenu: false },
  { slug: 'pablo-and-abdo', name: 'بابلو وعبده', nameEn: 'Pablo and Abdo', cat: ['restaurants', 'مطاعم'], area: ['Rehab City', 'الرحاب'], hasMenu: false },
  { slug: 'egyptian-museum', name: 'المتحف المصري', nameEn: 'Egyptian Museum', cat: ['museums', 'متاحف'], area: ['Downtown', 'وسط البلد'], hasMenu: false },
] as const;

function placePages(): Page[] {
  return PLACES.flatMap((place) =>
    LOCALES.map((locale) => {
      const ar = locale === 'ar';
      const facts = buildPlaceFacts({
        place: { name: place.name, nameEn: place.nameEn, hasMenu: place.hasMenu },
        locale,
        city: ar ? 'القاهرة' : 'Cairo',
        area: place.area[ar ? 1 : 0],
        categorySlug: place.cat[0],
        categoryName: place.cat[ar ? 1 : 0],
        priceRangeLabel: null,
        url: `https://www.5argny.com/explorer/cairo/${place.slug}/`,
      });
      return { id: `place ${place.slug}`, locale, title: placeTitle(facts, locale), description: placeDescription(facts, locale) };
    }),
  );
}

function otherPages(): Page[] {
  const fitted = (title: string, description: string, locale: Locale) => ({
    title: fitTitle(title, locale),
    description: clampDescription(description),
  });
  const collections = [
    { slug: 'top-rated', title: 'الأعلى تقييماً', titleEn: 'Top rated' },
    { slug: 'best-of-cairo', title: 'الأفضل في القاهرة', titleEn: 'Best of Cairo' },
    { slug: 'by-the-sea', title: 'على البحر', titleEn: 'By the sea' },
  ].map((c) => ({ ...c, places: [{ name: 'لوما', nameEn: 'Luuma' }, { name: 'زوبا', nameEn: 'Zooba' }, { name: 'بابلو', nameEn: 'Pablo' }] }));
  const trips = [
    { id: 'siwa', title: 'سيوة يومين', titleEn: 'Siwa in two days', description: 'Two days in Siwa: the oasis, the salt lakes and the dunes.', destination: 'Siwa', agency: { name: 'A' } },
    { id: 'dahab', title: 'دهب ويك إند', titleEn: 'Dahab weekend', description: '', destination: 'Dahab', agency: { name: 'Blue Sea Tours' } },
  ];
  return LOCALES.flatMap((locale) => [
    { id: 'home', locale, title: HOME_META[locale].title, description: clampDescription(HOME_META[locale].description) },
    ...(Object.keys(STATIC_PAGE_META) as (keyof typeof STATIC_PAGE_META)[]).map((key) => ({
      id: key,
      locale,
      ...fitted(STATIC_PAGE_META[key][locale].title, STATIC_PAGE_META[key][locale].description, locale),
    })),
    ...collections.map((c) => {
      const meta = collectionMeta(c, locale);
      return { id: `collection ${c.slug}`, locale, ...fitted(meta.title, meta.description, locale) };
    }),
    ...trips.map((t) => {
      const meta = tripMeta(t, locale);
      return { id: `trip ${t.id}`, locale, ...fitted(meta.title, meta.description, locale) };
    }),
  ]);
}

const ALL = [...landingPages(), ...placePages(), ...otherPages()];

describe('titles and descriptions across the sitemap (S12)', () => {
  it('covers every page kind in both languages', () => {
    expect(ALL.length).toBeGreaterThan(100);
    for (const kind of ['home', 'explorer', 'trips', 'marketplace', 'contact', 'privacy', 'landing', 'place', 'collection', 'trip'])
      for (const locale of LOCALES) expect(ALL.some((p) => p.id.startsWith(kind) && p.locale === locale), `${kind} ${locale}`).toBe(true);
  });

  it('gives every page its own title', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const page of ALL) {
      const key = `${page.locale}|${page.title}`;
      if (seen.has(key)) clashes.push(`${page.locale}: "${page.title}" on ${seen.get(key)} and ${page.id}`);
      else seen.set(key, page.id);
    }
    expect(clashes).toEqual([]);
  });

  it('gives every page its own description', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const page of ALL) {
      const key = `${page.locale}|${page.description}`;
      if (seen.has(key)) clashes.push(`${page.locale}: "${page.description}" on ${seen.get(key)} and ${page.id}`);
      else seen.set(key, page.id);
    }
    expect(clashes).toEqual([]);
  });

  it('keeps titles within 60 characters and descriptions within 155', () => {
    const long = ALL.filter((p) => p.title.length > 60 || p.description.length > 155).map(
      (p) => `${p.id} ${p.locale}: title ${p.title.length}, description ${p.description.length}`,
    );
    expect(long).toEqual([]);
  });

  it('never leaves a title or description empty', () => {
    expect(ALL.filter((p) => !p.title.trim() || p.description.trim().length < 20).map((p) => p.id)).toEqual([]);
  });

  it('puts the brand only once in a title', () => {
    const brand = (locale: Locale) => titleSuffix(locale).trim().replace('| ', '');
    const twice = ALL.filter((p) => p.id !== 'home' && p.title.split(brand(p.locale)).length > 2).map((p) => p.id);
    expect(twice).toEqual([]);
  });
});
