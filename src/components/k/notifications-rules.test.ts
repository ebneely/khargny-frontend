import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { notificationTarget, notificationTime, prefGroups, savePref } from './notifications-rules';

const tz = 'Africa/Cairo';
const now = new Date('2026-12-13T18:00:00+02:00'); // Sunday 13 Dec, 8 PM in Cairo
const en = { today: 'Today', yesterday: 'Yesterday' };
const ar = { today: 'النهارده', yesterday: 'امبارح' };

describe('notificationTime', () => {
  it('says Today with English AM/PM', () => {
    expect(notificationTime('2026-12-13T19:30:00+02:00', now, 'en', en, tz)).toBe('Today · 7:30 PM');
  });
  it('says Yesterday for the calendar day before, even under 24 hours ago', () => {
    expect(notificationTime('2026-12-12T21:05:00+02:00', now, 'en', en, tz)).toBe('Yesterday · 9:05 PM');
    expect(notificationTime('2026-12-12T09:05:00+02:00', now, 'en', en, tz)).toBe('Yesterday · 9:05 AM');
  });
  it('counts days in the given time zone, not UTC (00:30 Cairo is still the previous day in UTC)', () => {
    expect(notificationTime('2026-12-13T00:30:00+02:00', now, 'en', en, tz)).toBe('Today · 12:30 AM');
  });
  it('gives the weekday and date further back', () => {
    expect(notificationTime('2026-12-06T07:00:00+02:00', now, 'en', en, tz)).toBe('Sun 6 Dec · 7:00 AM');
    expect(notificationTime('2026-12-11T07:00:00+02:00', now, 'en', en, tz)).toBe('Fri 11 Dec · 7:00 AM');
  });
  it('Arabic: its own words, English AM/PM, Western digits only', () => {
    expect(notificationTime('2026-12-13T19:30:00+02:00', now, 'ar', ar, tz)).toBe('النهارده · 7:30 PM');
    expect(notificationTime('2026-12-12T09:05:00+02:00', now, 'ar', ar, tz)).toBe('امبارح · 9:05 AM');
    const older = notificationTime('2026-12-06T07:00:00+02:00', now, 'ar', ar, tz);
    expect(older).toMatch(/الأحد/);
    expect(older).toMatch(/ديسمبر/);
    expect(older).toMatch(/\b6\b/);
    expect(older).toMatch(/· 7:00 AM$/);
    expect(older).not.toMatch(/[٠-٩۰-۹]/); // no Arabic-Indic digits
  });
});

describe('notificationTarget', () => {
  // WEBREL2: booking -> that booking in My trips (W52), chat -> its thread (W62), coupon -> its page (W66)
  it('booking -> that booking in My trips, chat -> its thread, coupon -> its page, place -> place page, anything else -> nothing', () => {
    expect(notificationTarget('/trips/booking/b1', 'en')).toBe('/account/trips/?booking=b1');
    expect(notificationTarget('/trips/booking/b1/chat', 'ar')).toBe('/ar/account/trips/?booking=b1');
    expect(notificationTarget('/chats/c9', 'en')).toBe('/marketplace/?tab=chat&chat=c9');
    expect(notificationTarget('/chats/c9', 'ar')).toBe('/ar/marketplace/?tab=chat&chat=c9');
    expect(notificationTarget('/account/coupons/k7', 'ar')).toBe('/ar/account/coupons/k7/');
    expect(notificationTarget('/explorer/cairo/zooba', 'ar')).toBe('/ar/explorer/cairo/zooba/');
    expect(notificationTarget('/agency/chats/c9', 'en')).toBeNull();
    expect(notificationTarget('/agency/bookings', 'en')).toBeNull();
    expect(notificationTarget(null, 'en')).toBeNull();
  });
});

describe('prefGroups', () => {
  it('groups by audience in a fixed order and drops keys the catalogue does not know', () => {
    expect(prefGroups({ chat_message: true, booking_confirmed: false, made_up: true, kyc_decided: true })).toEqual([
      { audience: 'customer', keys: ['booking_confirmed'] },
      { audience: 'agency', keys: ['chat_message', 'kyc_decided'] },
    ]);
  });
});

describe('savePref', () => {
  const key = ['account', 'notification-prefs', 't'];
  it('shows the new value at once and keeps what the server answered', async () => {
    const qc = new QueryClient();
    qc.setQueryData(key, { booking_confirmed: true, chat_message: true });
    let seen: unknown;
    const ok = await savePref(qc, key, 'booking_confirmed', false, async (body) => { seen = qc.getQueryData(key); expect(body).toEqual({ booking_confirmed: false }); return { booking_confirmed: false, chat_message: true }; });
    expect(ok).toBe(true);
    expect(seen).toEqual({ booking_confirmed: false, chat_message: true });
    expect(qc.getQueryData(key)).toEqual({ booking_confirmed: false, chat_message: true });
  });
  it('rolls back only its own key when the PUT fails', async () => {
    const qc = new QueryClient();
    qc.setQueryData(key, { booking_confirmed: true, chat_message: true });
    const ok = await savePref(qc, key, 'booking_confirmed', false, async () => {
      expect(qc.getQueryData(key)).toEqual({ booking_confirmed: false, chat_message: true });
      qc.setQueryData(key, (cur: Record<string, boolean>) => ({ ...cur, chat_message: false })); // another switch moved meanwhile
      throw new Error('500');
    });
    expect(ok).toBe(false);
    expect(qc.getQueryData(key)).toEqual({ booking_confirmed: true, chat_message: false });
  });
});
