import { Suspense } from 'react';
import type { Metadata } from 'next';
import { currentLocale, pageMetadata } from '@/lib/seo';
import { TripsClient } from './TripsClient';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  return locale === 'ar'
    ? pageMetadata({
        path: '/trips',
        locale,
        title: 'رحلات من مديري الرحلات',
        description:
          'رحلات من مديري رحلات موثّقين من خرجني: دهب، سيوة، الفيوم وأكتر. احجز بدري وخد ٢٥٠ جنيه كاش من المكتب.',
      })
    : pageMetadata({
        path: '/trips',
        locale,
        title: 'Trips from Travel Managers',
        description:
          'Trips from Travel Managers verified by 5argny: Dahab, Siwa, Fayoum and more. Book early and collect 250 EGP cash at the office.',
      });
}

export default function TripsPage() {
  return (
    <Suspense>
      <TripsClient />
    </Suspense>
  );
}
