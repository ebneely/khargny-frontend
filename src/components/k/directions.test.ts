import { describe, expect, it } from 'vitest';
import { fromApple } from './directions';

describe('fromApple', () => {
  const route = { distance: 4600, expectedTravelTime: 331, path: [[{ latitude: 30, longitude: 31 }, { latitude: 30.01, longitude: 31.01 }], [{ latitude: 30.02, longitude: 31.02 }]],
  };
  it('turns the route into km, minutes, and a [lng,lat] line', () => {
    expect(fromApple(route)).toEqual({ km: 4.6, min: 6, line: [[31, 30], [31.01, 30.01], [31.02, 30.02]] });
  });
  it('has no road without a line', () => {
    expect(fromApple({ ...route, path: [[{ latitude: 30, longitude: 31 }]] })).toBeNull();
  });
});
