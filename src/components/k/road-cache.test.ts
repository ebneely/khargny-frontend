import { describe, expect, it } from 'vitest';
import { FAILED_ROAD_MS, makeRoadCache } from './road-cache';

describe('road cache', () => {
  it('should keep a real answer for the session', () => {
    let t = 0;
    const cache = makeRoadCache<string>(() => t);
    cache.set('a', 'road', true);
    t = 24 * 3600_000;
    expect(cache.get('a')).toBe('road');
  });

  it('should forget a failure after a minute so the place is asked again', () => {
    let t = 0;
    const cache = makeRoadCache<string>(() => t);
    cache.set('a', 'none', false);
    t = FAILED_ROAD_MS - 1;
    expect(cache.get('a')).toBe('none');
    t = FAILED_ROAD_MS;
    expect(cache.get('a')).toBeUndefined();
  });
});
