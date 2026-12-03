import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api/client';
import { normalizePlaceFlags } from '@/lib/api/normalize-place';
import { normalizeMenu } from '@/lib/api/normalize-menu';
import type { Place, PlaceDetail, PlaceEvent, PlaceFilters, PlaceMenu } from '@/lib/api/types';
import { normalizePlaceList } from '@/lib/api/normalize-place-list';
export { normalizePlaceList } from '@/lib/api/normalize-place-list';

export const placesKeys = {
  all: ['places'] as const,
  list: (filters?: PlaceFilters) => ['places', 'list', filters ?? {}] as const,
  detail: (slug: string) => ['places', 'detail', slug] as const,
  similar: (id: string) => ['places', 'similar', id] as const,
  events: (id: string) => ['places', 'events', id] as const,
  menu: (slug: string) => ['places', 'menu', slug] as const,
};

/** GET /v1/places. `enabled` gates the query — pass false while a required filter
 *  (e.g. cityId) is still unresolved, so it does NOT fire unscoped and return ALL
 *  places (the "every city shows the same places" bug). */
export function usePlaces(filters?: PlaceFilters, enabled: boolean = true) {
  return useQuery({
    queryKey: placesKeys.list(filters),
    queryFn: async () =>
      normalizePlaceList(
        await apiRequest<unknown>('GET', '/v1/places', {
          params: filters as Record<string, string | number | undefined | null>,
        }),
      ),
    enabled,
    staleTime: Infinity,
  });
}

/**
 * GET /v1/places/:slug
 *
 * NOTE (Modules/places/decisions.md): the response does NOT include hours,
 * amenities, or tags, and reading it does NOT increment viewCount. Do not
 * render UI for those regions as if they work.
 */
export function usePlace(slug: string | null | undefined) {
  return useQuery({
    queryKey: placesKeys.detail(slug ?? ''),
    queryFn: async () => normalizePlaceFlags(await apiRequest<PlaceDetail>('GET', `/v1/places/${slug}`)),
    enabled: Boolean(slug),
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * The same category in the same city, busiest first (GET /v1/places?sort=hype): row 215, the order Explore's "See all" opens and the app's
 * rail uses, with the full card. /v1/places/:id/similar answers newest first on a lean card, so it is not asked here.
 */
export function useSimilarPlaces(place: { id: string; catId: string; cityId: string } | null | undefined) {
  const id = place?.id;
  return useQuery({
    queryKey: placesKeys.similar(id ?? ''),
    queryFn: async (): Promise<Place[]> => normalizePlaceList(await apiRequest<unknown>('GET', '/v1/places', { params: { categoryId: place!.catId || undefined, cityId: place!.cityId || undefined, sort: 'hype', limit: 9 } })).items,
    enabled: Boolean(id),
    staleTime: 5 * 60 * 1000,
  });
}

/** GET /v1/places/:id/events — this place's upcoming events, soonest first. Client-only, never a server prefetch:
 * the section appears after hydration, so the ISR HTML (and the #418 hydration fix) stays exactly as it was. */
export function usePlaceEvents(id: string | null | undefined) {
  return useQuery({
    queryKey: placesKeys.events(id ?? ''),
    queryFn: async () => apiRequest<PlaceEvent[]>('GET', `/v1/places/${id}/events`),
    enabled: Boolean(id),
    staleTime: 60 * 1000,
  });
}

/** GET /v1/places/:id/events/past — this place's events that ended in the last 12 months, newest first, at most 20
 *  (row 10), in the same shape as /events. Client-only for the same reason as the upcoming list. */
export function usePlacePastEvents(id: string | null | undefined) {
  return useQuery({
    queryKey: [...placesKeys.events(id ?? ''), 'past'],
    queryFn: async () => apiRequest<PlaceEvent[]>('GET', `/v1/places/${id}/events/past`),
    enabled: Boolean(id),
    staleTime: 60 * 1000,
  });
}

/** GET /v1/places/:slug/menu — the place's services menu (rows 1 and 12), the same items the app shows. The route
 * answers 404 when nothing is visible, so the queryFn catches every failure and answers null: a place without a menu
 * never draws an empty section. Client-only like the events query, so the ISR HTML stays exactly as it was. */
export function usePlaceMenu(slug: string | null | undefined, hasMenu: boolean) {
  return useQuery({
    queryKey: placesKeys.menu(slug ?? ''),
    queryFn: async (): Promise<PlaceMenu | null> => {
      try {
        return normalizeMenu(await apiRequest<unknown>('GET', `/v1/places/${encodeURIComponent(slug!)}/menu`));
      } catch {
        return null;
      }
    },
    enabled: hasMenu === true && !!slug,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}
