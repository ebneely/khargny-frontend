import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { MyTripsView } from '@/components/k/booking';

// Account > My trips (W52, row 14): the trips this account booked, Upcoming and Past. Personal, so never indexed.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/account/trips', locale, title: locale === 'ar' ? 'رحلاتي' : 'My trips', description: locale === 'ar' ? 'الرحلات اللي حجزتها.' : 'The trips you booked.', noindex: true });
}
export default function MyTripsPage() { return <MyTripsView />; }
