import { describe, expect, it } from 'vitest';
import { eventPrice, eventWhen } from './events.ts';

// Egypt reads UTC+2 in winter and UTC+3 in its summer time (April to October), so the same UTC instant lands on a
// different Cairo hour in the two halves of the year — the same split nowIn is tested with.
describe('eventWhen, Cairo wall clock', () => {
  it('reads a summer instant under UTC+3', () => {
    expect(eventWhen('2026-07-15T17:00:00Z', 'en', Date.UTC(2026, 6, 1))).toBe('Wed 15 Jul · 8:00 PM');
  });
  it('reads a winter instant under UTC+2', () => {
    expect(eventWhen('2026-01-15T18:00:00Z', 'en', Date.UTC(2025, 11, 1))).toBe('Thu 15 Jan · 8:00 PM');
  });
  it('says Today against the clock it is given', () => {
    expect(eventWhen('2026-01-15T18:00:00Z', 'en', Date.UTC(2026, 0, 15, 10, 30))).toBe('Today · 8:00 PM');
  });
  it('says Tomorrow against the clock it is given', () => {
    expect(eventWhen('2026-01-16T18:00:00Z', 'en', Date.UTC(2026, 0, 15, 10, 30))).toBe('Tomorrow · 8:00 PM');
  });
  it('labels by Cairo day, not UTC day', () => {
    // 21:00Z is already midnight in Cairo's summer time, so it is Tomorrow even though UTC still says Wednesday
    expect(eventWhen('2026-07-15T21:00:00Z', 'en', Date.UTC(2026, 6, 15, 10, 0))).toBe('Tomorrow · 12:00 AM');
  });
  it('keeps Arabic names with western digits', () => {
    expect(eventWhen('2026-01-16T18:00:00Z', 'ar', Date.UTC(2026, 0, 15, 10, 30))).toBe('بكرة · 8:00 PM');
  });
});

describe('eventPrice', () => {
  it('drops the .00 of a whole price', () => {
    expect(eventPrice('150.00')).toBe('150');
  });
  it('keeps the decimals when they are not .00', () => {
    expect(eventPrice('75.50')).toBe('75.50');
  });
  it('null is the copy Free word', () => {
    expect(eventPrice(null, 'en')).toBe('Free');
    expect(eventPrice(null, 'ar')).toBe('مجانًا');
  });
});
