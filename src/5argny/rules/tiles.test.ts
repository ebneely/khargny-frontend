import { expect, it } from 'vitest';
import { TILE_POOL, dayBand, pickTiles, type TileKey } from './tiles.ts';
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
