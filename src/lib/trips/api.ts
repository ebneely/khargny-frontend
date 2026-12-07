'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { OwnReview, ReviewState, reviewBody } from '@/components/k/reviews';
import { apiRequest, ApiError, type HttpMethod } from '@/lib/api/client';
import { fetchApi } from '@/lib/api/transport';
import { getPublicApiBaseUrl } from '@/lib/config';

export type Bilingual = { ar: string; en: string };
export type TripAgency = {
  id: string;
  name: string;
  kind: string;
  verified: boolean;
  rating: number | null;
  ratingCount: number;
};
export type Trip = {
  id: string;
  kind: 'trip' | 'event';
  title: string;
  titleEn: string | null;
  destination: string;
  departureCity: string;
  startsAt: string;
  endsAt: string;
  priceEgp: number;
  /** W43: what a kid pays (null = the adult price); whether kids may come at all. Older servers send neither. */
  kidPriceEgp?: number | null;
  kidsAllowed?: boolean;
  seatsTotal: number;
  seatsBooked: number;
  seatsLeft: number;
  monitored: boolean;
  level: 'free' | 'monitored';
  status: string;
  likeCount: number;
  viewCount: number;
  ratingCount: number;
  rating: number | null;
  liked: boolean;
  coverUrl: string | null;
  /** Row 11: the cover's frame (older servers send none); read through focusOf before drawing. */
  focus?: unknown;
  /** Row 263: one optional video beside the cover ({ url, posterUrl }; older servers send none). */
  video?: { url: string; posterUrl: string } | null;
  agency: TripAgency;
  disclaimer: Bilingual | null;
  earlyBird: number | null;
  description?: string;
  includes?: string | null;
  /** day_trip, desert_safari, sea_diving, nile, history, camping, adventure or food (older servers send none). */
  category?: string | null;
  destinationCityId?: string | null;
  /** Row 250/252 (older servers and old trips send none or null): the departure city from the Egypt list, the route link, the catalogue includes. */
  departureCitySlug?: string | null;
  departureCityName?: Bilingual | null;
  destinationMapsUrl?: string | null;
  /** b47 #10: the dashboard destination picked for the trip (null on old trips and older servers). */
  destinationId?: string | null;
  destinationNameEn?: string | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  includeIds?: string[];
  includeItems?: TripInclude[];
};
export type TripInclude = { id: string; slug: string; nameEn: string; nameAr: string; icon: string };
export type Rating = { id: string; stars: number; comment: string | null; name: string; createdAt: string };
export type Lister = {
  id: string;
  name: string;
  kind: string;
  city: string | null;
  verified: boolean;
  metrics: {
    trips: number;
    likeCount: number;
    viewCount: number;
    ratingCount: number;
    rating: number | null;
    seatsBooked: number;
  };
  trips: Trip[];
  // W47 (row 21): missing on a backend before release 2
  hostRating?: RatingSummary;
  tripRating?: RatingSummary;
  distribution?: Record<'1' | '2' | '3' | '4' | '5', number>;
  topTags?: { tag: string; count: number }[];
};
export type RatingSummary = { count: number; avg: number | null };
/** A public review (row 21, W47): first name only, the organizer's reply nested; lists that mix trips name the trip. */
export type Review = {
  id: string; tripId: string; name: string; tripStars: number | null; tripText: string | null; hostStars: number | null; hostTags: string[]; hostText: string | null;
  reply: { text: string; at: string } | null; createdAt: string; tripTitle?: string; tripTitleEn?: string | null;
};
export type Booking = {
  id: string;
  seats: number;
  /** W43 party (older servers send none). */
  adults?: number;
  kids?: number;
  totalEgp?: number | null;
  status: 'booked' | 'cancelled';
  createdAt: string;
  trip: {
    id: string;
    title: string;
    titleEn: string | null;
    destination: string;
    startsAt: string;
    priceEgp: number;
    monitored: boolean;
  };
  agency: { id: string; name: string };
};
export type RewardStatus = 'waiting' | 'cash_given' | 'confirmed' | 'disputed' | 'reimbursed';
export type Reward = {
  id: string;
  kind: 'early_bird' | 'invite_welcome' | 'invite_bonus';
  amountEgp: number;
  status: RewardStatus;
  sourceBookingId: string | null;
  agencyName: string | null;
  cashGivenAt: string | null;
  answeredAt: string | null;
};
export type Me = {
  user: { id: string; name: string; email: string; kind: string; phone: string };
  /** b47 #8: every customer has one; the site never reads or shows an ID. `invited` is true once an invite code was applied (older servers send none). */
  profile: { inviteCode: string; invited?: boolean } | null;
  bookings: Booking[];
  rewards: Reward[];
  invites: { code: string; friendsJoined: number; rewardsEarned: number; cap: number; amountEgp: number } | null;
};
export type Message = { id: string; sender: 'customer' | 'agency'; body: string; masked: boolean; createdAt: string };

// The tourism bearer token. shortcut: kept in localStorage like any bearer-token SPA; move to an
// httpOnly cookie on the website's own origin if the site ever ships third-party scripts.
const TOKEN_KEY = 'khg.trips.token';
const INVITE_KEY = 'khg.trips.invite';
const listeners = new Set<() => void>();
const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {}
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const tripsToken = () => (typeof window === 'undefined' ? null : read(TOKEN_KEY));
/** b47 #8: a customer page sends the visitor to sign-in only when signed out or refused; having no profile (no national ID) is fine. */
export const signInNeeded = (token: string | null | undefined, isError: boolean) => token === null || isError;
/** b47 #8: an invite code is the only thing the profile call is still for (terms were accepted at sign-up; the server insists on the flag). */
export const applyInviteCode = (code: string) =>
  tripsRequest('POST', '/customer/profile', { inviteCode: code.trim().toUpperCase(), acceptTerms: true });
export const savedInvite =() => (typeof window === 'undefined' ? null : read(INVITE_KEY));
export const saveInvite = (code: string) => write(INVITE_KEY, code.trim().toUpperCase());

/** `undefined` until the browser has read storage, so pages don't flash the signed-out state. */
export function useTripsToken(): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => tripsToken(),
    () => undefined,
  );
}

export function tripsRequest<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const token = tripsToken();
  return apiRequest<T>(method, `/v1/tourism${path}`, {
    body,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

/** Better Auth routes answer unwrapped JSON ({ token, user } or { code, message }). */
async function auth(path: string, body: unknown) {
  const res = await fetchApi(`/v1/tourism/auth/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    // offline or unreachable: its own message, never "something went wrong"
    throw new ApiError(0, { success: false, error: { code: 'NETWORK', message: '' }, timestamp: '' });
  });
  const json = await res.json().catch(() => null);
  // the bearer plugin may send the token only as a header
  const token: string | null = json?.token ?? res.headers.get('set-auth-token');
  if (!res.ok || !token)
    throw new ApiError(res.status, {
      success: false,
      error: { code: json?.code ?? 'UNKNOWN_ERROR', message: json?.message ?? '' },
      timestamp: '',
    });
  write(TOKEN_KEY, token);
  return json;
}

export function signIn(email: string, password: string) {
  // One 5argny account (P1): `kind` is no longer a permission, so a lister signs in here too.
  return auth('sign-in/email', { email, password });
}
/** Row 244: `phoneProof` is what POST /v1/auth/phone/check gave for this exact phone; no account is made without it. */
export const signUp = (input: { name: string; email: string; phone: string; password: string; phoneProof: string }) =>
  auth('sign-up/email', { ...input, kind: 'customer' });
export async function signOut() {
  const token = tripsToken();
  write(TOKEN_KEY, null);
  if (token)
    await fetchApi('/v1/tourism/auth/sign-out', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
}
/** Row 22: the account is gone (the server revoked every session); this device forgets the token too. */
export async function deleteAccount() { await tripsRequest('POST', '/me/delete', { confirm: 'DELETE' }); write(TOKEN_KEY, null); }

export const coverSrc = (trip: Pick<Trip, 'coverUrl'>) =>
  trip.coverUrl ? `${getPublicApiBaseUrl()}${trip.coverUrl}` : undefined;

export function useMe(refetchInterval?: number) {
  const token = useTripsToken();
  const query = useQuery({
    queryKey: ['trips', 'me', token],
    queryFn: async () => {
      try {
        return await tripsRequest<Me>('GET', '/customer/me');
      } catch (error) {
        // An expired or foreign (lister) token: forget it so the visitor can sign in again.
        // (an unverified phone is 403 PHONE_NOT_VERIFIED: the account is fine, the verify screen takes over)
        if (error instanceof ApiError && (error.status === 401 || (error.status === 403 && error.code !== 'PHONE_NOT_VERIFIED'))) write(TOKEN_KEY, null);
        throw error;
      }
    },
    enabled: Boolean(token),
    refetchInterval,
    retry: false,
  });
  return { token, ...query };
}

/** Row 239: GET /v1/me answers for an unverified account too; every other account route is 403 PHONE_NOT_VERIFIED until an SMS code confirms the phone. */
export type PhoneMe = { id: string; name: string; email: string; kind: string; phone: string; phoneVerified: boolean };
export const phoneRequest = <T>(method: HttpMethod, path: string, body?: unknown) => {
  const token = tripsToken();
  return apiRequest<T>(method, `/v1${path}`, { body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
};
/** The SMS code routes live under /test (no /v1), so a real SMS provider can later take their place without touching /v1. */
export const phoneTestRequest = <T>(method: HttpMethod, path: string, body?: unknown) => {
  const token = tripsToken();
  return apiRequest<T>(method, `/test${path}`, { body, headers: token ? { Authorization: `Bearer ${token}` } : {} });
};
/** Who is signed in and whether the phone is verified. A dead token is forgotten. */
export function usePhoneMe() {
  const token = useTripsToken();
  const query = useQuery({
    queryKey: ['phone', 'me', token],
    enabled: Boolean(token),
    retry: false,
    queryFn: async () => {
      try {
        return await phoneRequest<PhoneMe>('GET', '/me');
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) write(TOKEN_KEY, null);
        throw error;
      }
    },
  });
  return { token, ...query };
}

/** The question the list and its facets share (all optional; a server that does not know a param ignores it). */
export type TripQuery = Record<string, string | undefined>;
const tripQs = (params: TripQuery) => new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
export const useTrips = (params: TripQuery) =>
  useQuery({
    queryKey: ['trips', 'list', params],
    queryFn: () => tripsRequest<Trip[]>('GET', `/trips?${tripQs(params)}`),
    placeholderData: (previous) => previous,
  });
export type TripFacets = {
  categories: { key: string; trips: number }[];
  cities: { cityId: string; slug: string; name: string; nameEn: string | null; trips: number }[];
  price: { min: number; max: number } | null;
  total: number;
};
/** Counts for the pickers; each dimension ignores its own filter. null while loading, and when the server has no facets yet (404). */
export const useTripFacets = (params: TripQuery) =>
  useQuery({
    queryKey: ['trips', 'facets', params],
    queryFn: () => tripsRequest<TripFacets>('GET', `/trips/facets?${tripQs(params)}`).catch(() => null),
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  }).data ?? null;
export const useTrip = (id: string) =>
  useQuery({
    queryKey: ['trips', 'one', id],
    queryFn: () => tripsRequest<Trip>('GET', `/trips/${encodeURIComponent(id)}`),
  });
export const useRatings = (id: string) =>
  useQuery({
    queryKey: ['trips', 'ratings', id],
    queryFn: () => tripsRequest<Rating[]>('GET', `/trips/${encodeURIComponent(id)}/ratings`),
  });
export const useLister = (id: string) =>
  useQuery({
    queryKey: ['trips', 'lister', id],
    queryFn: () => tripsRequest<Lister>('GET', `/listers/${encodeURIComponent(id)}`),
  });

// ---------- Ratings (row 21, W47 API) ----------
/** The newest few reviews: `path` is `/trips/:id/ratings` or `/listers/:id/reviews`. Asked only when `enabled` (after the main content). */
export const useReviews = (path: string, limit: number, enabled = true) =>
  useQuery({ queryKey: ['trips', 'reviews', path, limit], enabled, retry: 1, queryFn: () => tripsRequest<Review[]>('GET', `${path}?limit=${limit}`) });
/** A review list, 20 a page (skip/limit), newest first; the next page is asked only while a page came back full. */
export const REVIEW_PAGE = 20;
export const useReviewPages = (path: string) =>
  useInfiniteQuery({
    queryKey: ['trips', 'reviews', path, 'pages'], initialPageParam: 0, staleTime: 30_000,
    queryFn: ({ pageParam }) => tripsRequest<Review[]>('GET', `${path}?skip=${pageParam}&limit=${REVIEW_PAGE}`),
    getNextPageParam: (last, all) => (last.length < REVIEW_PAGE ? undefined : all.length * REVIEW_PAGE),
  });
const bk = (id: string) => `/customer/bookings/${encodeURIComponent(id)}`;
export const reviewState = (bookingId: string) => tripsRequest<ReviewState>('GET', `${bk(bookingId)}/review-state`);
/** POST the first time, PATCH an edit (48 h). */
export const saveReview = (bookingId: string, body: Exclude<ReturnType<typeof reviewBody>, 'empty'>, edit: boolean) =>
  tripsRequest<OwnReview>(edit ? 'PATCH' : 'POST', `${bk(bookingId)}/review`, body);
export const deleteReview = (bookingId: string) => tripsRequest('DELETE', `${bk(bookingId)}/review`);
export const reportReview = (reviewId: string, reason: string) => tripsRequest('POST', `/customer/reviews/${encodeURIComponent(reviewId)}/report`, { reason });

/** The error's code in the visitor's language, falling back to the server's own words. */
export function useErrorText() {
  return useCallback((error: unknown, t: (key: string) => string) => {
    const code = error instanceof ApiError ? error.code : 'UNKNOWN_ERROR';
    const known = t(`tripsErrors.${code}`);
    return known.startsWith('tripsErrors.') ? t('tripsErrors.UNKNOWN_ERROR') : known;
  }, []);
}
