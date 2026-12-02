import { describe, expect, it } from 'vitest';
import { thinCityTarget } from './thin-city';

describe('thinCityTarget', () => {
  it('should go to Explore on the city when nothing was chosen', () => {
    expect(thinCityTarget('siwa', '', '')).toBe('/explorer/?city=siwa');
    expect(thinCityTarget('siwa', '/ar', '?page=2&price=2')).toBe('/ar/explorer/?city=siwa');
  });

  it('should keep the area, category and search', () => {
    expect(thinCityTarget('siwa', '', '?area=oasis&category=c1&q=cafe%20x')).toBe(
      '/explorer/?city=siwa&area=oasis&cat=c1&q=cafe+x',
    );
    expect(thinCityTarget('siwa', '/ar', '?region=oasis')).toBe('/ar/explorer/?city=siwa&area=oasis');
  });
});
