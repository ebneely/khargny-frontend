import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PageFallback } from '@/components/k/PageFallback';
import { ListingBody, ListingFoot, MarketPage, MarketView } from '@/components/k/market';
import { SheetRoot } from '@/components/k/landing';
import { localeOf, pageMetadata } from '@/lib/seo';

// A listing is somebody's own, short-lived post: its page is self-canonical but not for the index (it is not in the
// sitemap, and an id that no longer exists still answers 200 from the client-rendered shell).
export async function generateMetadata({ params }: { params: Promise<{ lang: string; id: string }> }): Promise<Metadata> {
  const { lang, id } = await params;
  const locale = localeOf(lang);
  return pageMetadata({
    path: `/marketplace/${encodeURIComponent(id)}`, locale, noindex: true,
    title: locale === 'ar' ? 'عرض في سوق خرجني' : 'Listing on the 5argny marketplace',
    description: locale === 'ar' ? 'رحلة أو فعالية معروضة في سوق خرجني المجاني.' : 'A trip or event listed on the free 5argny marketplace.',
  });
}

// A Marketplace listing (spec 002 T025): a page on desktop; on a phone, the Marketplace with the listing as a sheet over it.
export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense fallback={<PageFallback />}><SheetRoot page={<MarketPage pin side={<ListingFoot id={id} card />}><ListingBody id={id} /></MarketPage>} base={<MarketView />} /></Suspense>;
}
