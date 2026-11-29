import { describe, expect, it } from 'vitest';
import { placesText } from './plural.ts';

describe('placesText', () => {
  it('English: "1 place", otherwise "N places"', () => {
    expect(placesText('en', 0)).toBe('0 places');
    expect(placesText('en', 1)).toBe('1 place');
    expect(placesText('en', 2)).toBe('2 places');
    expect(placesText('en', 3)).toBe('3 places');
    expect(placesText('en', 10)).toBe('10 places');
    expect(placesText('en', 11)).toBe('11 places');
    expect(placesText('en', 100)).toBe('100 places');
  });
  it('Arabic: واحد، مكانين، 3-10 أماكن، 11+ مكان', () => {
    expect(placesText('ar', 0)).toBe('0 مكان');
    expect(placesText('ar', 1)).toBe('مكان واحد');
    expect(placesText('ar', 2)).toBe('مكانين');
    expect(placesText('ar', 3)).toBe('3 أماكن');
    expect(placesText('ar', 10)).toBe('10 أماكن');
    expect(placesText('ar', 11)).toBe('11 مكان');
    expect(placesText('ar', 100)).toBe('100 مكان');
  });
});
