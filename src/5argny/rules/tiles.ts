// The two choices under the Home lead (owner 2026-12-03): the card is always the lead tile and exactly three tiles; the first
// two are picked from what suits the hour, the third is always "All". Hour bands are momentFor's (6, 11, 16, 23).
export type TileKey = 'eat' | 'coffee' | 'fun' | 'history' | 'stay' | 'shop' | 'outdoors';
export type DayBand = 'morning' | 'midday' | 'evening' | 'night';

export const dayBand = (hour: number): DayBand => hour >= 6 && hour < 11 ? 'morning' : hour >= 11 && hour < 16 ? 'midday' : hour >= 16 && hour < 23 ? 'evening' : 'night';

/** Intents that suit each band, in no order of weight. */
export const TILE_POOL: Record<DayBand, readonly TileKey[]> = {
  morning: ['coffee', 'eat', 'outdoors'],
  midday: ['eat', 'coffee', 'history', 'shop'],
  evening: ['eat', 'fun', 'coffee', 'outdoors'],
  night: ['fun', 'eat', 'coffee'],
};
const ALL_KEYS: readonly TileKey[] = ['eat', 'coffee', 'fun', 'history', 'stay', 'shop', 'outdoors'];

/**
 * Two different intents for the hour. `rank` is the shuffle (a random number per key, kept for the life of the card so a count
 * arriving never reorders the tiles). Empty intents (`usable` false) are skipped; the lead's own is used only when nothing else is.
 * Order: the band's pool, then any other non-empty intent, then the lead.
 */
export function pickTiles(hour: number, lead: TileKey, usable: (k: TileKey) => boolean, rank: (k: TileKey) => number): TileKey[] {
  const byRank = (l: readonly TileKey[]) => [...l].sort((a, b) => rank(a) - rank(b));
  const pool = TILE_POOL[dayBand(hour)];
  const order = [...byRank(pool.filter((k) => k !== lead)), ...byRank(ALL_KEYS.filter((k) => k !== lead && !pool.includes(k))), lead];
  return order.filter(usable).slice(0, 2);
}
