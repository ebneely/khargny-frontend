import { describe, expect, it } from 'vitest';
import { en, ar } from '@5argny/core/copy';
import { chatErrorKey, tripMapsLinks } from './trip-errors';
import { getPublicApiBaseUrl } from '@/lib/config';
import { coverSrc } from '@/lib/trips/api';

describe('b47 #7 chat errors', () => {
  it('maps each refusal to its own words', () => {
    expect(chatErrorKey('CHAT_OWN_TRIP')).toBe('ownTrip');
    expect(chatErrorKey('TRIP_NOT_FOUND')).toBe('tripClosed');
    expect(chatErrorKey('NETWORK')).toBe('offline');
    expect(chatErrorKey('SOMETHING_ELSE')).toBe('openFailed');
    expect(chatErrorKey(undefined)).toBe('openFailed');
  });
  it('the words exist in English and Arabic and are the app’s', () => {
    expect(en.chat.ownTrip).toBe('This is your own trip');
    expect(en.chat.tripClosed).toBe('This trip is closed');
    expect(ar.chat.ownTrip).toBe('دي رحلتك إنت');
    expect(ar.chat.tripClosed).toBe('الرحلة دي اتقفلت');
    expect(en.book.errors.ownTrip).toBe('This is your own trip');
    expect(ar.book.errors.ownTrip).toBe('دي رحلتك إنت');
    expect(en.states.offline).toBeTruthy();
  });
});

describe('b47 #9 Open in Maps', () => {
  it('Google is the host’s link, Apple is the destination text, encoded', () => {
    const u = tripMapsLinks({ destination: ' Siwa Oasis ', destinationMapsUrl: 'https://maps.app.goo.gl/abc' });
    expect(u.google).toBe('https://maps.app.goo.gl/abc');
    expect(u.apple).toBe('https://maps.apple.com/?daddr=Siwa%20Oasis');
    expect(tripMapsLinks({ destination: 'دهب', destinationMapsUrl: null })).toEqual({ google: null, apple: `https://maps.apple.com/?daddr=${encodeURIComponent('دهب')}` });
    expect(tripMapsLinks({ destination: '  ', destinationMapsUrl: 'https://x' }).apple).toBeNull();
  });
  it('b47 #10: a picked destination opens its exact pin in both maps', () => {
    expect(tripMapsLinks({ destination: 'دهب', destinationMapsUrl: 'https://maps.app.goo.gl/abc', destinationLat: 28.5, destinationLng: 34.51 })).toEqual({
      google: 'https://www.google.com/maps/search/?api=1&query=28.5,34.51',
      apple: `https://maps.apple.com/?ll=28.5,34.51&q=${encodeURIComponent('دهب')}`,
    });
  });
  it('the label is "Open in Maps" in both languages', () => {
    expect(en.market.openRoute).toBe('Open in Maps');
    expect(ar.market.openRoute).toBe('افتح في الخرايط');
  });
});

describe('b47 #5 cover address', () => {
  it('uses the public API address, never the internal one', () => {
    const before = process.env.API_INTERNAL_URL;
    process.env.API_INTERNAL_URL = 'http://backend:3000';
    try {
      expect(getPublicApiBaseUrl()).not.toContain('backend:3000');
      expect(coverSrc({ coverUrl: '/v1/x.jpg' })).toBe(`${getPublicApiBaseUrl()}/v1/x.jpg`);
      expect(coverSrc({ coverUrl: null })).toBeUndefined();
    } finally { if (before === undefined) delete process.env.API_INTERNAL_URL; else process.env.API_INTERNAL_URL = before; }
  });
  it('same-origin mode goes through the site’s own forwarder', () => {
    expect(getPublicApiBaseUrl({ mode: 'same-origin' })).toBe('/api');
  });
});
