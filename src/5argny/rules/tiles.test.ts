import { expect, it } from 'vitest';
import { TILE_POOL, dayBand, pickTiles, splitPhotos, type TileKey } from './tiles.ts';
const t = it, eq = (a: unknown, b: unknown) => expect(a).toEqual(b), ok = (v: unknown, m?: string) => expect(v, m).toBeTruthy();

const all = () => true;
const idx = (k: string) => k.length; // a fixed rank: shorter name first
const KEYS = ['eat', 'coffee', 'fun', 'history', 'stay', 'shop', 'outdoors'];
const ranked = (m: Record<string, number>) => (k: string) => m[k] ?? 9;

t('dayBand follows momentFor: 6, 11, 16, 23', () => {
  eq([5, 6, 10, 11, 15, 16, 22, 23, 0].map(dayBand), ['night', 'morning', 'morning', 'midday', 'midday', 'evening', 'evening', 'night', 'night']);
});
t('always two different tiles from the hour pool, never the lead, whatever the shuffle', () => {
  for (let h = 0; h < 24; h++) for (const lead of ['eat', 'coffee', 'fun', 'outdoors'] as TileKey[]) for (let s = 0; s < 20; s++) {
    const r = KEYS.map(() => Math.random());
    const got = pickTiles(h, lead, all, (k) => r[KEYS.indexOf(k)]!);
    eq(got.length, 2); ok(got[0] !== got[1]); ok(!got.includes(lead));
    ok(got.every((k) => TILE_POOL[dayBand(h)].includes(k)), `${h} ${lead} ${got}`);
  }
});
t('the shuffle decides which two of the pool', () => {
  eq(pickTiles(12, 'eat', all, ranked({ coffee: 3, history: 1, shop: 2 })), ['history', 'shop']);
  eq(pickTiles(12, 'eat', all, ranked({ coffee: 1, history: 2, shop: 3 })), ['coffee', 'history']);
});
t('night is night life, morning has coffee', () => {
  eq([...TILE_POOL.night], ['fun', 'eat', 'coffee']);
  ok(TILE_POOL.morning.includes('coffee'));
});
t('empty intents are skipped, filled from the rest of the pool, then from any other intent', () => {
  eq(pickTiles(8, 'coffee', (k) => k !== 'eat', idx), ['outdoors', 'fun']);
  eq([...pickTiles(8, 'coffee', (k) => k === 'history' || k === 'stay', idx)].sort(), ['history', 'stay']);
});
t('the lead is repeated only when nothing else has places', () => {
  eq(pickTiles(8, 'coffee', (k) => k === 'coffee' || k === 'shop', idx), ['shop', 'coffee']);
  eq(pickTiles(8, 'coffee', (k) => k === 'coffee', idx), ['coffee']);
});

// b45 #3: New Cairo at lunch - the banner is Eat, a tile is Eat (= Restaurants only), and All opens on the busiest category,
// Restaurants. Before the fix the Eat tile and All both opened on r1, and the banner showed r1 too.
t('banner, tiles and All share no photo when Eat = Restaurants', () => {
  const rest = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'], cafe = ['c1', 'c2', 'c3'];
  const banner = rest.slice(0, 4), eat = [...rest], coffee = [...cafe], all = ['r1', 'c1', 'r2', 'c2'];
  const lists = splitPhotos([banner, eat, coffee, all], [4], ['r1', 'x1', 'x2']);
  const seen = lists.flat();
  eq(new Set(seen).size, seen.length); // no URL twice anywhere on the card
  for (let i = 0; i < lists.length; i++) for (let j = i + 1; j < lists.length; j++) ok(!lists[i].some((u) => lists[j].includes(u)), `lists ${i} and ${j} share a photo`);
  lists.forEach((l, i) => ok(l.length > 0, `list ${i} is empty`));
  ok(lists[0].length <= 4);
  ok(lists[3].every((u) => all.includes(u) || u.startsWith('x'))); // All takes only its own unused photos (or an unused spare)
  eq(lists[1][0] === lists[3][0], false); // the Eat tile and All no longer open on the same photo
});
t('a list with nothing unused takes an unused spare, never a used photo', () => {
  eq(splitPhotos([['a'], ['a'], ['a']], [], ['a', 'b']), [['a'], ['b'], []]);
});