import { Suspense } from 'react';
import { ExploreFallback } from '@/components/k/explore-fallback';
import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { STATIC_PAGE_META } from '@/lib/page-meta';
import { ExploreView } from '@/components/k/explore';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';

// Explore (spec 002 T023): the location bar, Filters, the results. Everything it shows is read from the URL.
// The language comes from the [lang] segment, so this page (and its metadata) renders once per language and is cached.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/explorer', locale, ...STATIC_PAGE_META.explorer[locale] });
}

export default async function ExplorePage({ params }: { params: Promise<{ lang: string }> }) {
  const locale = localeOf((await params).lang);
  return <><BreadcrumbJsonLd locale={locale} name={locale === 'ar' ? 'استكشف' : 'Explore'} path="/explorer" /><Suspense fallback={<ExploreFallback />}><ExploreView /></Suspense></>;
}
