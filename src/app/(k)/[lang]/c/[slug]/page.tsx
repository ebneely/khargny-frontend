import { HydrationBoundary } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { breadcrumbSchema, graph, jsonLdScript, localeOf, pageMetadata, urlFor } from '@/lib/seo';
import { getHomeData } from '@/components/k/home-data';
import { HomeView } from '@/components/k/home';
import { CollectionView } from '@/components/k/collections';
import { SheetRoot } from '@/components/k/landing';
import { getCategories, getCities, getCollection, publicHydration } from '@/lib/server/public-data';
import { isIndexableCollection } from '@/lib/collection-seo';
import type { Locale } from '@/i18n/dictionaries';

// A collection link (spec 002 T024): a page on desktop; on a phone, Home with the collection as a sheet over it.
// A collection the team made (Top rated, Best of Cairo...) is a real page for search: its own title, H1 and the list of
// places as links, from the server. Anyone else's collection stays out of the index (their words, their list), and a
// slug the server cannot read (private, or not there) is left to the client exactly as before.
export const revalidate = 300;
export const dynamic = 'force-static';

type Params = { lang: string; slug: string };

async function teamCollection(slug: string) {
  const raw = await getCollection(slug).catch(() => null);
  return raw && raw.by === '5argny' && raw.places!.length ? raw : null;
}

const heading = (raw: { title?: string; titleEn?: string | null }, locale: Locale) =>
  (locale === 'ar' ? raw.title : raw.titleEn || raw.title) || '';

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug, lang } = await params; const locale = localeOf(lang);
  const raw = await teamCollection(slug);
  if (!raw) return pageMetadata({ path: `/c/${slug}`, locale, title: locale === 'ar' ? 'مجموعة' : 'Collection', description: locale === 'ar' ? 'مجموعة أماكن على خرجني.' : 'A collection of places on 5argny.', noindex: true });
  const title = heading(raw, locale);
  const names = raw.places!.slice(0, 3).map((p) => (locale === 'ar' ? p.name : p.nameEn || p.name)).filter(Boolean).join(locale === 'ar' ? '، ' : ', ');
  const n = raw.places!.length;
  return pageMetadata({
    path: `/c/${slug}`, locale,
    title: locale === 'ar' ? `${title} | خرجني` : `${title} in Egypt | 5argny`,
    description: locale === 'ar' ? `${title}: ${n} مكان من اختيار فريق خرجني، منهم ${names}.` : `${title}: ${n} places picked by the 5argny team, including ${names}.`,
    // Under 5 photographed places the page is thin: reachable for shared links, but out of the index and the sitemap.
    noindex: !isIndexableCollection(raw),
  });
}

export default async function CollectionPage({ params }: { params: Promise<Params> }) {
  const { slug, lang } = await params;
  const locale = localeOf(lang);
  const raw = await teamCollection(slug);
  const [home, cities, categories] = await Promise.all([getHomeData(locale), raw ? getCities() : [], raw ? getCategories() : []]);
  const page = <SheetRoot page={<CollectionView slug={slug} />} base={<HomeView data={home} />} />;
  if (!raw) return page;
  const citySlugById = Object.fromEntries(cities.map((city) => [city.id, city.slug]));
  const path = `/c/${slug}`;
  const itemList = {
    '@type': 'ItemList', '@id': `${urlFor(path, locale)}#places`, name: heading(raw, locale), numberOfItems: raw.places!.length,
    itemListElement: raw.places!.filter((p) => p.slug && p.cityId && citySlugById[p.cityId]).map((p, i) => ({
      '@type': 'ListItem', position: i + 1, url: urlFor(`/explorer/${citySlugById[p.cityId!]}/${p.slug}`, locale), name: locale === 'ar' ? p.name : p.nameEn || p.name,
    })),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(graph(
        breadcrumbSchema([{ name: locale === 'ar' ? 'الرئيسية' : 'Home', path: '/' }, { name: heading(raw, locale), path }], locale), itemList)) }} />
      <HydrationBoundary state={publicHydration([[['c', slug], raw], [['cities'], cities], [['categories'], categories]])}>{page}</HydrationBoundary>
    </>
  );
}
