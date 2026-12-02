import { describe, expect, it } from 'vitest';
import { iconOr } from '@/components/k/icons';
import { tripRoute } from './route';

const trip = {
  destination: 'Dahab',
  departureCity: 'cairo downtown',
  departureCityName: { en: 'Nasr City', ar: 'مدينة نصر' },
};

describe('tripRoute', () => {
  it('names the city in the page language, the arrow pointing the way the line reads', () => {
    expect(tripRoute(trip, 'en', 'From {city}')).toBe('From Nasr City → Dahab');
    expect(tripRoute(trip, 'ar', 'من {city}')).toBe('من مدينة نصر ← Dahab');
  });
  it('falls back to the old free text for a trip saved before the city list', () => {
    expect(tripRoute({ ...trip, departureCityName: null }, 'en', 'From {city}')).toBe('From cairo downtown → Dahab');
    expect(tripRoute({ destination: 'Dahab', departureCity: 'Giza' }, 'ar', 'من {city}')).toBe('من Giza ← Dahab');
  });
  it('is only the destination when no departure is known', () => {
    expect(tripRoute({ destination: 'Dahab', departureCity: '' }, 'en', 'From {city}')).toBe('Dahab');
  });
});

describe('iconOr', () => {
  it('keeps every icon the includes catalogue is seeded with', () => {
    for (const n of [
      'bus',
      'hotel',
      'coffee',
      'utensils',
      'soup',
      'user-round',
      'ticket',
      'ship',
      'camera',
      'shield-check',
      'cup-soda',
    ])
      expect(iconOr(n, 'check')).toBe(n);
  });
  it('draws a check for a name the site does not have', () => {
    expect(iconOr('rocket-launcher', 'check')).toBe('check');
    expect(iconOr('constructor', 'check')).toBe('check');
    expect(iconOr(undefined, 'check')).toBe('check');
  });
});
