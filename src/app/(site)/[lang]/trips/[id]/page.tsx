import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getApiBaseUrl } from '@/lib/config';
import { backendHeaders } from '@/lib/backend-headers';
import { currentLocale, pageMetadata } from '@/lib/seo';
import { tripMeta } from '@/lib/page-meta';
import type { Trip } from '@/lib/trips/api';
import { TripClient } from './TripClient';

async function readTrip(id: string): Promise<Trip | null> {
  try {
    const res = await fetch(`${getApiBaseUrl({ browser: false })}/v1/tourism/trips/${encodeURIComponent(id)}`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
      headers: backendHeaders(await headers()),
    });
    return res.ok ? ((await res.json()).data as Trip) : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const [locale, trip] = await Promise.all([currentLocale(), readTrip(id)]);
  const path = `/trips/${encodeURIComponent(id)}`;
  if (!trip)
    return pageMetadata({ path, locale, title: locale === 'ar' ? 'رحلة' : 'Trip', description: '', noindex: true });
  return pageMetadata({ path, locale, ...tripMeta(trip, locale) });
}

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [locale, trip] = await Promise.all([currentLocale(), readTrip(id)]);
  const meta = trip ? tripMeta(trip, locale) : null;
  return <TripClient id={id} seo={meta ? { title: meta.title, text: meta.description } : undefined} />;
}
