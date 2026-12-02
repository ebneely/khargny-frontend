import 'server-only';
import { cache } from 'react';
import { QueryClient, dehydrate, type QueryKey } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/config';
import { backendHeaders } from '@/lib/backend-headers';
import { ApiError } from '@/lib/api/client';
import { normalizePlaceFlags } from '@/lib/api/normalize-place';
import { normalizePlaceList } from '@/lib/api/normalize-place-list';
import { normalizeMenu } from '@/lib/api/normalize-menu';
import { normalizeFeaturedPlaces, normalizeTopPlaces } from '@/lib/ads/placements';
import { CITY_PAGE_SIZE, cityPageNumber } from '@/lib/city-pagination';
import type { Category, CityWithAreas, Place, PlaceDetail, PlaceFilters, SearchPlacesQuery } from '@/lib/api/types';
import type { HomeSection } from '@/lib/api/hooks/use-home';
import type { Locale } from '@/i18n/dictionaries';
import { browseQueries, readBrowseAddress } from '@/lib/browse-address';
import { catTotals, COVER_PHOTOS } from '@/components/k/data';
import { hasLocalSearchFilters, loadSearchPage } from '@/lib/place-search';
import { isValidSummary, type LandingFacts, type LandingQuery, type LandingSummary, type LandingType } from '@/lib/landing';

export function markPublicError(error: unknown, locale: Locale) {
  const failure = error && typeof error === 'object' ? error : new Error('Public page data unavailable');
  return Object.assign(failure, { digest: `khargny-public-${locale}` });
}

const read = cache(async (path: string, locale?: Locale, source?: Headers | null): Promise<unknown> => {
  try {
    if (!getApiBaseUrl({ browser: false })) throw new ApiError(503, null);
    const response = await fetch(`${getApiBaseUrl({ browser: false })}${path}`, {
      next: { revalidate: 300, tags: ['public-discovery', path.split('?')[0]] },
      signal: AbortSignal.timeout(10000),
      headers: { ...(locale ? { 'Accept-Language': locale } : {}), ...backendHeaders(source) },
    });
    if (!response.ok) throw new ApiError(response.status, null);
    const json = await response.json();
    if (!json || json.success === false || !('data' in json)) throw new ApiError(502, null);
    return json.data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) throw error;
    throw markPublicError(error, locale ?? 'en');
  }
});

function list<Data>(value: unknown): Data[] {
  if (Array.isArray(value)) return value;
  const data = (value as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new ApiError(502, null);
  return data as Data[];
}

function placeList(value: unknown) {
  const payload = value as { items?: unknown; data?: unknown } | null;
  if (!Array.isArray(value) && !Array.isArray(payload?.items) && !Array.isArray(payload?.data)) throw new ApiError(502, null);
  return normalizePlaceList(value);
}

export const getCities = cache(async () => list<CityWithAreas>(await read('/v1/cities')));
export const getCategories = cache(async () => list<Category>(await read('/v1/categories')));
export const getCity = cache(async (slug: string) => {
  const raw = await read(`/v1/cities/${encodeURIComponent(slug)}`) as CityWithAreas & { city?: CityWithAreas };
  const city = raw?.city ?? raw;
  if (!city?.slug || !city.name) throw new ApiError(502, null);
  return city;
});
export const getPlace = cache(async (slug: string) => {
  const place = await read(`/v1/places/${encodeURIComponent(slug)}`) as PlaceDetail;
  if (!place?.slug || !place.name) throw new ApiError(502, null);
  return normalizePlaceFlags(place);
});
export const getCityCount = cache(async (slug: string) => placeList(await read(`/v1/cities/${encodeURIComponent(slug)}/places?limit=1`)));

/**
 * The landing pages (SEO-DIRECTION 4.1): the index of every page that qualifies, and one page's
 * facts plus its places. A page under the thin-content guard answers 404 from the API, which the
 * route turns into a real 404 — never a built empty page.
 */
export const getLandingIndex = cache(async (): Promise<{ data: LandingSummary[]; meta: { count: number; updatedAt: string | null } }> => {
  const raw = await read('/v1/landing/index') as { data?: LandingSummary[]; meta?: { count?: number; updatedAt?: string | null } };
  const data = Array.isArray(raw) ? raw as LandingSummary[] : raw?.data;
  if (!Array.isArray(data)) throw new ApiError(502, null);
  return { data: data.filter(isValidSummary), meta: { count: raw?.meta?.count ?? data.length, updatedAt: raw?.meta?.updatedAt ?? null } };
});

export const getLandingPage = cache(async (type: LandingType, query: LandingQuery) => {
  const params = new URLSearchParams();
  if (query.citySlug) params.set('city', query.citySlug);
  if (query.areaKey) params.set('area', query.areaKey);
  if (query.categorySlug) params.set('category', query.categorySlug);
  params.set('limit', '24');
  if (query.cursor) params.set('cursor', query.cursor);
  else if (query.page && query.page > 1) params.set('page', String(query.page));
  const raw = await read(`/v1/landing/${type}?${params}`) as { facts?: LandingFacts; places?: unknown };
  if (!raw?.facts) throw new ApiError(502, null);
  return { facts: raw.facts, places: placeList(raw.places) };
});

export const getPlaceList = cache(async (cityId: string, page = 1, categoryId = '', limit = CITY_PAGE_SIZE) => {
  const params = new URLSearchParams({ cityId, skip: String((page - 1) * limit), limit: String(limit) });
  if (categoryId) params.set('categoryId', categoryId);
  return placeList(await read(`/v1/places?${params}`));
});

/** A place page's neighbours: one area of one city, any category (SEO Stage 3). */
export const getPlaceListInArea = cache(async (cityId: string, region: string, limit = 6) => {
  const params = new URLSearchParams({ cityId, region, skip: '0', limit: String(limit) });
  return placeList(await read(`/v1/places?${params}`));
});

export const getHomeSections = cache(async () => list<HomeSection>(await read('/v1/home'))
  .map((section) => ({ ...section, places: (section.places ?? []).map(normalizePlaceFlags) })));
/** One collection (the team's, or a public one). A private or unknown slug answers 404, which the caller treats as "not for the server". */
export const getCollection = cache(async (slug: string) => {
  const raw = await read(`/v1/c/${encodeURIComponent(slug)}`) as { id?: string; title?: string; titleEn?: string | null; by?: string; places?: { slug?: string; name?: string; nameEn?: string | null; cityId?: string }[] } | null;
  if (!raw?.id || !Array.isArray(raw.places)) throw new ApiError(502, null);
  return raw;
});
export const getFeatured = cache(async () => normalizeFeaturedPlaces(await read('/v1/home/featured')));
// Every read here is cached for 300 s (tagged, so POST /api/revalidate can refresh one on demand). A fetch with
// `cache: 'no-store'` would turn any page that renders it into a per-request render, which is what kept Home and the
// place pages out of the cache (issue #37). Freshness comes from the revalidate window and the revalidate endpoint.
export const getTopPlaces = cache(async () => normalizeTopPlaces(await read('/v1/home/top-places')));
// Home (spec 002): the pool the blended rows read from, ordered (and promoted) by the server.
export const getHomePool = cache(async () => placeList(await read('/v1/places?limit=40')));
/** How many places each category has Egypt-wide, with one photo each (components/k/data catTotals); hydrated by the (k) layout. */
export const getCategoryTotals = cache(async () => catTotals(await Promise.all((await getCategories()).map(async (c) => [c.slug, await optional(read(`/v1/places?categoryId=${c.id}&limit=${COVER_PHOTOS}`), null)] as [string, unknown]))));
/** GET /v1/places/counts (contracts/api.md): open places per category for a time window. */
export const getPlaceCounts = cache(async (when: 'now' | 'tonight' | 'weekend') => await read(`/v1/places/counts?when=${when}`) as { byCategory: Record<string, number>; total: number });
/**
 * The first page of a text search, for the server render of /explorer/?q= (SEO-DIRECTION 4.5 item 2). Same endpoint,
 * page size and normalisation as the client's own query, so the hydrated page is the page the client would have asked
 * for; the visitor's language and address ride along like every other server read.
 */
export const getSearchFirstPage = cache(async (q: string, locale: Locale, source?: Headers | null, limit = 24) => {
  const params = new URLSearchParams({ q, skip: '0', limit: String(limit), platform: 'web', locale });
  const raw = await read(`/v1/search/places?${params}`, locale, source);
  const page = normalizePlaceList(raw);
  return { items: page.items, total: page.total ?? page.items.length };
});

export const getMenu = cache(async (slug: string) => normalizeMenu(await read(`/v1/places/${encodeURIComponent(slug)}/menu`)));
export const getSimilar = cache(async (id: string) => list<Place>(await read(`/v1/places/${encodeURIComponent(id)}/similar`)).map(normalizePlaceFlags));

export async function optional<Data>(promise: Promise<Data>, fallback: Data): Promise<Data> {
  try { return await promise; } catch { return fallback; }
}

export function publicHydration(entries: [QueryKey, unknown][]) {
  const client = new QueryClient();
  for (const [queryKey, data] of entries) client.setQueryData(queryKey, data);
  return dehydrate(client);
}

export const getCatalog = cache(async () => {
  const [cities, categories] = await Promise.all([getCities(), getCategories()]);
  return { cities, categories };
});

export const getCityPage = cache(async (slug: string, page: number, search = '', requestedLocale?: Locale, source?: Headers | null) => {
  const [city, catalog] = await Promise.all([getCity(slug), getCatalog()]);
  const state = readBrowseAddress(search);
  state.page = page;
  const queries = browseQueries(city.id, state, city.areaKeys);
  const locale = requestedLocale ?? 'en';
  const searching = Boolean(queries.search.q);
  const dataset = hasLocalSearchFilters(queries.local) ? { ...queries.search, skip: 0 } : queries.search;
  const searchQuery = hasLocalSearchFilters(queries.local) ? { ...dataset, limit: Number.MAX_SAFE_INTEGER } : dataset;
  const request = (path: string, params?: SearchPlacesQuery | PlaceFilters) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params ?? {})) {
      if (value !== undefined && value !== null) query.set(key, Array.isArray(value) ? value.join(',') : String(value));
    }
    return read(`${path}${query.size ? `?${query}` : ''}`, searching ? locale : undefined, source);
  };
  const places = searching
    ? await loadSearchPage(searchQuery, queries.local, request)
    : placeList(await request('/v1/places', queries.places));
  const queryKey: QueryKey = searching ? ['search', locale, city.id, dataset, queries.local] : ['places', 'list', queries.places];
  return { ...catalog, city, places, queryKey, searching };
});

export const getPlacePage = cache(async (slug: string) => {
  const [place, catalog] = await Promise.all([getPlace(slug), getCatalog()]);
  const city = catalog.cities.find((item) => item.id === place.cityId);
  if (!city) throw new ApiError(502, null);
  return { ...catalog, city, place };
});

export async function primePublicRoute(path: string, search: string) {
  const parts = path.split('/').filter(Boolean);
  try {
    if (!parts.length || (parts[0] === 'explorer' && parts.length === 1)) await getCities();
    else if (parts[0] === 'explorer' && parts.length === 2) await getCityPage(decodeURIComponent(parts[1]), cityPageNumber(new URLSearchParams(search).get('page')), search);
    else if (parts[0] === 'explorer' && parts.length === 3) await getPlacePage(decodeURIComponent(parts[2]));
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
}
