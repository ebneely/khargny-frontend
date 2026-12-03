/**
 * Row 76: ONE where for the places route. Every list (Explore, the map, the result count) and every count (tile totals,
 * open-now counts, areas, amenities) takes its location params from here, so a number shown before a list is that list's
 * own total and the two cannot drift. Egypt (no city, no area) means all of Egypt: no ring around the device (owner
 * 2026-12-03). Sort and mood only order a list, they never change who is in it.
 */
export type Where = { cityId?: string | null; area?: string | null };
export const whereParams = (w: Where) => ({ cityId: w.cityId ?? undefined, region: w.area ?? undefined });
