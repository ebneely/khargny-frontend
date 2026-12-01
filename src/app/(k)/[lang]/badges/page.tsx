import { Suspense } from 'react';
import { PageFallback } from '@/components/k/PageFallback';
import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { BadgesView } from '@/components/k/badges';

// Badges (row 176): what the badges around 5argny mean and how each is earned. Public, so indexed.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({
    path: '/badges', locale,
    title: locale === 'ar' ? 'الشارات في خرجني' : 'Badges on 5argny',
    description: locale === 'ar' ? 'يعني إيه شارات خرجني وبتتكسب إزاي وبتفضل قد إيه.' : 'What the badges on 5argny mean, how each is earned and how long it lasts.',
  });
}
export default function BadgesPage() { return <Suspense fallback={<PageFallback />}><BadgesView /></Suspense>; }
