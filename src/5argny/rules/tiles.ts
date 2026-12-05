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

type Url = string | null | undefined;

/**
 * b45 #3: the photo lists of the "5argny!... where?" card (banner, the two tiles, All, in that order) share no photo. Photos are
 * dealt round by round, one per list per round, each list taking its next own photo no other list has taken yet, so every
 * list gets its first photo before any gets a second; All, last in each round, only ever gets unused ones. `caps` bounds a
 * list (the banner shows 4). A list left with nothing takes an unused photo from `spare` (any place on the page), never a
 * used one: an empty tile is better than the same photo twice.
 */
export function splitPhotos(lists: readonly (readonly Url[])[], caps: readonly (number | undefined)[] = [], spare: readonly Url[] = []): string[][] {
  const used = new Set<string>();
  const own = lists.map((l) => l.filter((u): u is string => !!u));
  const out = lists.map(() => [] as string[]);
  const at = lists.map(() => 0);
  for (let moved = true; moved;) {
    moved = false;
    own.forEach((l, i) => {
      if (out[i].length >= (caps[i] ?? Infinity)) return;
      while (at[i] < l.length) {
        const u = l[at[i]++];
        if (!used.has(u)) { used.add(u); out[i].push(u); moved = true; return; }
      }
    });
  }
  out.forEach((o) => {
    if (o.length) return;
    const u = spare.find((x): x is string => !!x && !used.has(x));
    if (u) { used.add(u); o.push(u); }
  });
  return out;
}
