// W52 booking (rows 13 + 14): the party, its price and what each answer of POST /tourism/customer/bookings means.
// Pure functions, so the money and the limits are tested without a browser (booking-rules.test.ts).

/** The server refuses a party above 20 people (400 PARTY_TOO_BIG). */
export const PARTY_MAX = 20;

export type PriceTrip = { priceEgp: number; kidPriceEgp?: number | null };
/** A kid pays the adult price unless the trip has its own kid price (W43). */
export const kidPrice = (t: PriceTrip) => t.kidPriceEgp ?? t.priceEgp;
/** What the booking costs: the same formula the server stores (adults × price + kids × (kidPrice ?? price)). */
export const partyTotal = (t: PriceTrip, adults: number, kids: number) => adults * t.priceEgp + kids * kidPrice(t);

/** The adults stepper's top: never more than the seats left or 20 people in all, after the kids; never below 1. */
export const adultsMax = (seatsLeft: number, kids: number) => Math.max(1, Math.min(PARTY_MAX, seatsLeft) - kids);
/** The kids stepper's top: never more than the seats left or 20 people in all, after the adults; never below 0. */
export const kidsMax = (seatsLeft: number, adults: number) => Math.max(0, Math.min(PARTY_MAX, seatsLeft) - adults);
/** The party brought back inside the limits (seats changed under it): kids give way first, one adult always stays. */
export function clampParty(adults: number, kids: number, seatsLeft: number, kidsAllowed = true) {
  const room = Math.max(1, Math.min(PARTY_MAX, seatsLeft));
  const a = Math.min(Math.max(1, adults), room);
  return { adults: a, kids: kidsAllowed ? Math.max(0, Math.min(kids, room - a)) : 0 };
}

/** Western digits with thousands commas in both languages: 1250 -> "1,250". */
export const egpNumber = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });

/** The listing foot: a Book button, a disabled Full one, or nothing (the trip started or is not live). */
export type BookState = 'open' | 'full' | 'none';
export function bookState(t: { status: string; startsAt: string; seatsLeft: number }, now: number): BookState {
  if (t.status !== 'live' || Date.parse(t.startsAt) <= now) return 'none';
  return t.seatsLeft > 0 ? 'open' : 'full';
}

/** What a refused booking means for the sheet (never a raw code). */
export type BookProblem = 'seats' | 'already' | 'closed' | 'disclaimer' | 'signin' | 'ownTrip' | 'other';
export function bookProblem(e: unknown): BookProblem {
  const x = (e && typeof e === 'object' ? e : {}) as { status?: number; code?: string };
  if (x.status === 401) return 'signin';
  switch (x.code) {
    case 'NOT_ENOUGH_SEATS': return 'seats';
    case 'ALREADY_BOOKED': return 'already';
    case 'TRIP_NOT_FOUND': return 'closed';
    case 'DISCLAIMER_REQUIRED': return 'disclaimer';
    case 'OWN_TRIP':
    case 'CHAT_OWN_TRIP': return 'ownTrip';
    default: return 'other';
  }
}

/** "7:00 AM" in Cairo, English AM/PM and Western digits in both languages (owner decision). */
export const tripTime = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });

/** A past (or cancelled) booking's trailing status. */
export type PastStatus = 'ended' | 'cancelled' | 'cancelledByHost';
export const pastStatus = (b: { status: string; trip: { status: string } }): PastStatus =>
  b.trip.status === 'cancelled' ? 'cancelledByHost' : b.status === 'cancelled' ? 'cancelled' : 'ended';

/** The words for a party: "2 adults + 1 kid"; kids are left out when there are none. */
export type PartyWords = { adultOne: string; adultsN: string; kidOne: string; kidsN: string; plus: string };
export function partyLine(w: PartyWords, adults: number, kids: number) {
  const n = (s: string, v: number) => s.replace('{n}', String(v));
  const a = adults === 1 ? w.adultOne : n(w.adultsN, adults);
  if (!kids) return a;
  return w.plus.replace('{a}', a).replace('{b}', kids === 1 ? w.kidOne : n(w.kidsN, kids));
}
