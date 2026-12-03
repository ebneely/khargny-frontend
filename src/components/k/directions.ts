// The road to a place: Apple Directions first (MapKit JS), then our own route service with today's one retry. Answers are kept
// for the session (a failure for 60 s); the exact position is only ever used for the ask and is never logged or stored (the
// cache key rounds it to ~100 m).
import { apiRequest } from '@/lib/api/client';
import { makeRoadCache } from './road-cache';
import { askRoad } from './road-retry';
import { westernDigits } from './map-math';

export type Step = { text: string; m: number };
export type Road = { km: number; min: number | null; line: [number, number][]; steps: Step[] };
type Pt = { lat: number; lng: number };

/** Apple's route as ours: km, minutes (driving), the line as [lng, lat], and the turn-by-turn text in Western digits. */
export function fromApple(r: { distance: number; expectedTravelTime: number; path: { latitude: number; longitude: number }[][]; steps?: { instructions?: string; distance?: number }[] }): Road | null {
  const line = r.path.flat().map((c): [number, number] => [c.longitude, c.latitude]);
  if (line.length < 2) return null;
  return {
    km: r.distance / 1000, min: Math.max(1, Math.round(r.expectedTravelTime / 60)), line,
    steps: (r.steps ?? []).map((s) => ({ text: westernDigits((s.instructions ?? '').trim()), m: s.distance ?? 0 })).filter((s) => s.text),
  };
}

const TIMEOUT_MS = 8000;
function apple(from: Pt, to: Pt, lang: string): Promise<Road | null> {
  const mk = (typeof window === 'undefined' ? undefined : window.mapkit) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!mk?.Directions) return Promise.resolve(null);
  return new Promise((done) => {
    const t = setTimeout(() => done(null), TIMEOUT_MS);
    const end = (r: Road | null) => { clearTimeout(t); done(r); };
    try {
      new mk.Directions({ language: lang }).route({ origin: new mk.Coordinate(from.lat, from.lng), destination: new mk.Coordinate(to.lat, to.lng), transportType: mk.Directions.Transport.Automobile },
        (err: unknown, data: { routes?: Parameters<typeof fromApple>[0][] }) => end(err || !data?.routes?.[0] ? null : fromApple(data.routes[0])));
    } catch { end(null); }
  });
}

const cache = makeRoadCache<Road | null>();
const key = (from: Pt, id: string, lang: string) => `${from.lat.toFixed(3)},${from.lng.toFixed(3)}|${id}|${lang}`;

/** The driving road from `from` to the place, or null when both Apple and our service fail. `fresh` (Try again) skips the cache.
 *  `gone()` ends the ask early once nobody wants the answer. */
export async function getRoad(from: Pt, to: Pt & { id: string }, lang: string, o: { fresh?: boolean; gone?: () => boolean } = {}): Promise<Road | null> {
  const k = key(from, to.id, lang);
  const hit = o.fresh ? undefined : cache.get(k);
  if (hit !== undefined) return hit;
  let road = await apple(from, to, lang);
  if (!road && !o.gone?.()) {
    const r = await askRoad(() => {
      if (o.gone?.()) return Promise.reject(new Error('gone'));
      const a = new AbortController(), timer = setTimeout(() => a.abort(), TIMEOUT_MS);
      return apiRequest<{ km: number; min: number | null; line: [number, number][] | null }>('POST', '/v1/places/route', { body: { lat: from.lat, lng: from.lng, placeId: to.id }, signal: a.signal }).finally(() => clearTimeout(timer));
    });
    road = r ? { km: r.km, min: r.min, line: r.line as [number, number][], steps: [] } : null;
  }
  if (!o.gone?.()) cache.set(k, road, !!road);
  return road;
}
