'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { thinCityTarget } from '@/lib/thin-city';

/** A city too small for its own page: send the visitor to Explore on it, keeping area, category and search. */
export default function ThinCityRedirect({ citySlug, prefix }: { citySlug: string; prefix: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(thinCityTarget(citySlug, prefix, window.location.search));
  }, [citySlug, prefix, router]);
  return null;
}
