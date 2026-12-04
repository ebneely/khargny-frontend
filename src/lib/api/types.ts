/**
 * REST API types — hand-mirrored from the vault contracts (source of truth):
 *   khargny-obsidian/Modules/places/contract.ts
 *   khargny-obsidian/Modules/cities/contract.ts
 *   khargny-obsidian/Modules/categories/contract.ts
 *   khargny-obsidian/Modules/search/contract.ts
 *
 * Only the PUBLIC (visitor) shapes are declared here — this app owns the explorer
 * surface only. Admin/mutation shapes live in khargny-dashboard.
 */

import type { Focus } from '@/lib/photo-frame';
import type { PriceLevel } from '@/lib/price-bands';
import type { PlaceFlags } from './normalize-place';

// ── Response envelope (matches AllExceptionsFilter / ResponseInterceptor) ──────
export interface ApiSuccess<T> {
  success: true;
  data: T;
  timestamp: string;
}

export interface ApiErrorBody {
  success: false;
  error: { code: string; message: string; retryAfter?: number };
  timestamp: string;
  requestId?: string;
}

// ── Categories ─────────────────────────────────────────────────────────────
export type CategoryStatus = 'active' | 'draft';

export interface Category {
  id: string;
  nameAr: string;
  nameEn: string | null;
  slug: string;
  icon: string | null;
  parentId: string | null;
  sortOrder: number;
  status: CategoryStatus;
  createdAt: string;
  updatedAt: string;
}

// GET /v1/categories/:slug/places
export interface PlaceListByCategory {
  items: unknown[]; // → Place summary, see below
  total?: number;
  skip: number;
  limit: number;
}

// ── Cities ───────────────────────────────────────────────────────────────────
export type CityStatus = 'active' | 'draft';

export interface City {
  redirectedFrom?: string;
  id: string;
  name: string;
  nameEn: string | null;
  slug: string;
  region: string | null;
  /** Dashboard-curated list of area (region) keys for this city. Null/empty = not curated. */
  areaKeys?: string[] | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  lat: number | null;
  lng: number | null;
  featured: boolean;
  status: CityStatus;
  /** Admin-uploaded cover photo (WebP, optimized). */
  imageUrl?: string | null;
  /** Row 11: the cover's frame; null when never framed (older servers send none). */
  focus?: Focus | null;
  parentCityId: string | null;
  /** Places shown on the site in this city (GET /v1/cities), so the city sheet needs no count requests. */
  visiblePlacesCount?: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  deletedAt: string | null;
}

export interface CityWithAreas extends City {
  areas?: City[];
}

// GET /v1/cities/:slug/places
export interface PlaceListByCity {
  items: Place[];
  skip: number;
  limit: number;
  /** How many the city has in total, which is not how many this page returned. */
  total?: number;
}

// ── Places ───────────────────────────────────────────────────────────────────
export type PlaceStatus = 'active' | 'draft';

export interface Place extends PlaceFlags {
  matchedOn?: string[];
  redirectedFrom?: string;
  id: string;
  cityId: string;
  categoryId: string;
  name: string;
  slug: string;
  nameEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  address: string | null;
  /** Area inside the city ("Zamalek"), from the dashboard catalog. What visitors browse by. */
  region: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  website: string | null;
  mapsUrl: string | null;
  instagram: string | null;
  facebook: string | null;
  tiktok: string | null;
  priceRange: PriceLevel | null;
  rating: number;
  viewCount: number;
  saveCount?: number;
  likeCount?: number;
  directionsCount?: number;
  featured: boolean;
  status: PlaceStatus;
  /** Card cover — small WebP variant of the first image, from the public list. */
  coverImage?: string | null;
  gallery?: { total: number; images: { url: string; width: number | null; height: number | null; focus?: Focus | null }[] };
  /** Row 11: the cover's frame; null when never framed (older servers send none). */
  focus?: Focus | null;
  coverImageDimensions?: { width: number; height: number } | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
  deletedAt: string | null;
}

// A place's opening hours row — mirrors Modules/place-hours PlaceHourItemDto.
// dayOfWeek: 0=Sunday … 6=Saturday. Times are "HH:mm" (24h) or null. isClosed
// true = the place is shut that day.
export interface PlaceHour {
  placeId?: string;
  dayOfWeek: number;
  openTime: string | null;
  closeTime: string | null;
  isClosed: boolean;
}

export interface PlaceAmenity {
  id: string;
  name: string;
  nameEn: string | null;
  icon: string | null;
}

export interface PlaceTag {
  id: string;
  name: string;
  nameEn: string | null;
  slug: string;
}

// GET /v1/places/:slug — the real aggregation now returns images + videos AND
// placeHours + amenities + tags (verified against the backend 2026-07-19).
// The earlier "hours/amenities/tags do not exist" note is STALE — they are live.
export interface PlaceDetail extends Place {
  images: unknown[]; // → Modules/media/contract.ts TransformedImage
  videos: unknown[]; // → Modules/media/contract.ts TransformedVideo
  placeHours?: PlaceHour[];
  amenities?: PlaceAmenity[];
  tags?: PlaceTag[];
}

// GET /v1/places/:idOrSlug/events — this place's upcoming published events, soonest first, at most 20; a hidden
// place answers []. `price` is a decimal string in EGP ("150.00"), null = free.
export interface PlaceEvent {
  id: string;
  titleAr: string;
  titleEn: string | null;
  description: string | null;
  startsAt: string;
  endsAt: string;
  imageUrl: string | null;
  price: string | null;
  bookingUrl: string | null;
  bookingPhone: string | null;
  /** row 8: the event's own video; the public API sends it only once approved (older backends: absent) */
  video?: { url: string; posterUrl: string | null } | null;
}

export interface MenuImage {
  url: string | null;
  thumb: string | null;
  small: string | null;
  medium: string | null;
  /** Row 11: the item photo's frame; null when never framed. */
  focus?: Focus | null;
}

// GET /v1/places/:slug/menu — the place's services menu. `price` is a decimal string in EGP ("500.00");
// the route answers 404 when no item is visible, which reads as "no menu". `description` is the
// dashboard's own line for the item, shown or not by the surface that draws it.
export interface PlaceMenuItem {
  id: string;
  nameAr: string;
  nameEn: string | null;
  description: string | null;
  price: string;
  available: boolean;
  image: MenuImage | null;
  /** Optional dish video (row 263): poster first, the file only loads when tapped. */
  video?: { url: string; posterUrl: string } | null;
}

export interface PlaceMenuSection {
  id: string | null;
  nameAr: string | null;
  nameEn: string | null;
  items: PlaceMenuItem[];
}

export interface PlaceMenu {
  redirectedFrom?: string;
  placeId: string;
  slug: string;
  currency: 'EGP';
  updatedAt: string;
  sections: PlaceMenuSection[];
}

export interface PlaceList {
  items: Place[];
  skip: number;
  limit: number;
  /** How many match the filter in total, which is not how many were returned. */
  total?: number;
}

export interface PlaceFilters {
  cityId?: string;
  categoryId?: string;
  /** Area inside the city — exact match against the dashboard catalog value. */
  region?: string;
  status?: PlaceStatus;
  // visitor filters (comma-joined for the query string)
  priceRange?: string;
  featured?: boolean;
  amenityIds?: string;
  tagIds?: string;
  skip?: number;
  limit?: number;
}

// ── Search ───────────────────────────────────────────────────────────────────
export interface SearchPlacesQuery {
  q?: string;
  cityId?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  categoryIds?: string[];
  ratingMin?: number;
  ratingMax?: number;
  skip?: number;
  limit?: number;
}

export interface SearchPlacesResult {
  items: Place[];
  skip?: number;
  limit?: number;
  total?: number;
  hasMore: boolean;
  otherCities: Place[];
}
