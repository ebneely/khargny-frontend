import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PageFallback } from '@/components/k/PageFallback';
import { HostBody, MarketPage, MarketView } from '@/components/k/market';
import { SheetRoot } from '@/components/k/landing';
import { localeOf, pageMetadata } from '@/lib/seo';

// A host's profile is client-rendered and not in the sitemap, and any id answers 200: keep it out of the index.
export async function generateMetadata({ params }: { params: Promise<{ lang: string; id: string }> }): Promise<Metadata> {
  const { lang, id } = await params;
  const locale = localeOf(lang);
  return pageMetadata({
    path: `/host/${encodeURIComponent(id)}`, locale, noindex: true,
    title: locale === 'ar' ? 'منظّم رحلات على خرجني' : 'Trip host on 5argny',
    description: locale === 'ar' ? 'رحلات منظّم على سوق خرجني.' : 'A host\'s trips on the 5argny marketplace.',
  });
}

// A host's public profile (spec 002 T025): their trips and the reviews of people who went.
export default async function HostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense fallback={<PageFallback />}><SheetRoot page={<MarketPage><HostBody id={id} /></MarketPage>} base={<MarketView />} /></Suspense>;
}
