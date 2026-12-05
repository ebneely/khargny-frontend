// My tickets (row 15) reads GET /v1/tourism/customer/rsvps. b45 #11: an account with no customer profile has no tickets,
// so the server answers [] and the sheet shows its empty state. An older server still answers 409 PROFILE_REQUIRED for the
// same account; that reads as [] too, never as "couldn't load".
import { ApiError } from '@/lib/api/client';
import { tripsRequest } from '@/lib/trips/api';

export type Rsvp = { id: string; eventId: string; checkedInAt: string | null; titleAr: string; titleEn: string | null; startsAt: string; endsAt: string; placeName: string; placeSlug: string };

export async function readRsvps(): Promise<Rsvp[]> {
  try {
    return (await tripsRequest<Rsvp[] | null>('GET', '/customer/rsvps')) ?? [];
  } catch (e) {
    if (e instanceof ApiError && e.code === 'PROFILE_REQUIRED') return [];
    throw e;
  }
}

/** What the tickets sheet shows for its query. */
export function ticketsView(q: { isError: boolean; data?: readonly unknown[] }): 'failed' | 'loading' | 'empty' | 'list' {
  if (q.isError) return 'failed';
  if (!q.data) return 'loading';
  return q.data.length ? 'list' : 'empty';
}
