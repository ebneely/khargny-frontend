import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LandingRoute, landingMetadata } from '@/components/landing/landing-page';
import { localeOf } from '@/lib/seo';

export const revalidate = 300;
// On-demand ISR: rendered on the first request, then kept for 5 minutes (revalidate above).
export const dynamic = 'force-static';

type Params = { lang: string; citySlug: string; n: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { lang, citySlug, n } = await params;
  return landingMetadata('city', { citySlug }, localeOf(lang), Number(n));
}

/** Page 2+ of a city's places (the city page itself shows the first 24): real links, so every place is reachable. */
export default async function CityLandingListPage({ params }: { params: Promise<Params> }) {
  const { lang, citySlug, n } = await params;
  const page = Number(n);
  if (!Number.isSafeInteger(page) || page < 2) notFound();
  return <LandingRoute type="city" query={{ citySlug }} page={page} locale={localeOf(lang)} />;
}
