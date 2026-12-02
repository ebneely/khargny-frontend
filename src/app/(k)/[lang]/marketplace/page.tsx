import { Suspense } from 'react';
import { PageFallback } from '@/components/k/PageFallback';
import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { STATIC_PAGE_META } from '@/lib/page-meta';
import { MarketView } from '@/components/k/market';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';

// The Marketplace (spec 002 T025): free listings from anyone, ID verified or not.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/marketplace', locale, ...STATIC_PAGE_META.marketplace[locale] });
}
// The fallback is what a crawler reads (the list itself loads in the browser): the page's H1 and what it is.
export default async function MarketplacePage({ params }: { params: Promise<{ lang: string }> }) {
  const locale = localeOf((await params).lang);
  const ar = locale === 'ar';
  return <>
    <BreadcrumbJsonLd locale={locale} name={ar ? 'سوق خرجني' : 'Marketplace'} path="/marketplace" />
    <Suspense fallback={<><div className="sr-only"><h1>{STATIC_PAGE_META.marketplace[locale].title}</h1><p>{ar ? 'رحلات وفعاليات من أي حد، معروضة ببلاش. مش تحت إشراف خرجني: الاتفاق بينك وبين المنظّم.' : 'Trips and events from anyone, listed for free. Not supervised by 5argny: the deal is between you and the organizer.'}</p></div><PageFallback /></>}><MarketView /></Suspense>
  </>;
}
