import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { MapPage } from '@/components/k/map-page';

// Map (row 119): the full map as a tab. A tool, not content, so never indexed.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/map', locale, title: locale === 'ar' ? 'الخريطة' : 'Map', description: locale === 'ar' ? 'الأماكن القريبة على الخريطة.' : 'Places near you on the map.', noindex: true });
}
export default function MapRoute() { return <MapPage />; }
