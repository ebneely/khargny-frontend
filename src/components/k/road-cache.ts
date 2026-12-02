// The Near-you tour's road answers. A real answer is kept for the session; a failure only for a minute, so one slow or
// broken moment does not leave a place without its road for the rest of the visit.
export const FAILED_ROAD_MS = 60_000;

export function makeRoadCache<T>(now: () => number = Date.now) {
  const map = new Map<string, { value: T; until: number }>();
  return {
    get(key: string): T | undefined {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (hit.until <= now()) { map.delete(key); return undefined; }
      return hit.value;
    },
    set(key: string, value: T, real: boolean) {
      map.set(key, { value, until: real ? Infinity : now() + FAILED_ROAD_MS });
    },
  };
}
