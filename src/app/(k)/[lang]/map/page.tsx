import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { redirect } from 'next/navigation';
import { langPrefix } from '@5argny/core/rules/locale';
import { MapPage } from '@/components/k/map-page';
import { MAP_ON } from '@/components/k/map-on';

// Map (row 119): the full map as a tab. A tool, not content, so never indexed.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/map', locale, title: locale === 'ar' ? 'الخريطة' : 'Map', description: locale === 'ar' ? 'الأماكن القريبة على الخريطة.' : 'Places near you on the map.', noindex: true });
}
// W49 (owner 2026-12-04): the Map is hidden on the web; old links and bookmarks land on Home in their language
export default async function MapRoute({ params }: { params: Promise<{ lang: string }> }) {
  if (!MAP_ON) redirect(`${langPrefix(localeOf((await params).lang))}/`);
  return <MapPage />;
}
