import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { whereParams } from './where';

describe('the one where of the places route (row 76)', () => {
  it('Egypt, with or without a device: all of Egypt, no ring', () => {
    expect(whereParams({ cityId: null, area: null })).toEqual({ cityId: undefined, region: undefined });
  });
  it('a city, a city and an area', () => {
    expect(whereParams({ cityId: 'c1', area: null })).toEqual({ cityId: 'c1', region: undefined });
    expect(whereParams({ cityId: 'c1', area: 'Zamalek' })).toEqual({ cityId: 'c1', region: 'Zamalek' });
  });
});

// A count that builds its own location (the old `city` slug and `area` params, no ring) is the bug this row removes.
describe('every /v1/places/counts call takes its location from the one where', () => {
  for (const file of ['filters.tsx', 'home.tsx', 'Shell.tsx']) {
    it(file, () => {
      const lines = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').split('\n').filter((l) => l.includes('apiRequest') && l.includes('/v1/places/counts'));
      for (const l of lines) expect(l, l).toMatch(/whereParams|\.\.\.W\.params|\.\.\.L\.params|cityId/);
      for (const l of lines) expect(l, l).not.toMatch(/params: \{[^}]*\b(city|area):/);
    });
  }
});
