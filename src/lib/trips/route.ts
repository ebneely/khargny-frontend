import type { Trip } from './api';

/**
 * "From Nasr City → Dahab": the departure city in the page language (a trip saved before the Egypt city list still
 * has its free text), then the destination. The arrow points the way the line reads, so it is "←" in Arabic.
 */
export function tripRoute(
  trip: Pick<Trip, 'destination' | 'departureCity' | 'departureCityName'>,
  lang: 'ar' | 'en',
  from: string,
): string {
  const city = trip.departureCityName?.[lang] || trip.departureCity;
  return city ? `${from.replace('{city}', city)} ${lang === 'ar' ? '←' : '→'} ${trip.destination}` : trip.destination;
}
