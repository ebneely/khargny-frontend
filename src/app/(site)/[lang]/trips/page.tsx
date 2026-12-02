import { Suspense } from 'react';
import type { Metadata } from 'next';
import { currentLocale, pageMetadata } from '@/lib/seo';
import { STATIC_PAGE_META } from '@/lib/page-meta';
import { TripsClient } from './TripsClient';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  return pageMetadata({ path: '/trips', locale, ...STATIC_PAGE_META.trips[locale] });
}

export default async function TripsPage() {
  const locale = await currentLocale();
  return (
    <>
      <BreadcrumbJsonLd locale={locale} name={locale === 'ar' ? 'رحلات' : 'Trips'} path="/trips" />
      <Suspense>
        <TripsClient />
      </Suspense>
    </>
  );
}
