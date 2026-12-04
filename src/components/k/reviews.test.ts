import { describe, expect, it } from 'vitest';
import { en, ar } from '@5argny/core/copy';
import { averageLabel, distributionRows, draftOf, oneDecimal, reviewAction, reviewBody, reviewErrorKey, type ReviewState } from './reviews';

const NOW = Date.parse('2026-12-04T12:00:00Z');
const state = (o: Partial<ReviewState> = {}): ReviewState => ({ canReview: false, opensAt: '2026-12-01T00:00:00Z', closesAt: '2026-12-15T00:00:00Z', editableUntil: null, review: null, ...o });
const own = (editableUntil: string) => ({ id: 'r1', tripStars: 4, tripText: null, hostStars: null, hostTags: [], hostText: null, reply: null, createdAt: '2026-12-03T00:00:00Z', editableUntil });

describe('review state -> My trips button', () => {
  it('can review: Rate your trip', () => expect(reviewAction(state({ canReview: true }), NOW)).toBe('rate'));
  it('reviewed and still editable: stars + Edit', () => expect(reviewAction(state({ editableUntil: '2026-12-05T00:00:00Z', review: own('2026-12-05T00:00:00Z') }), NOW)).toBe('edit'));
  it('reviewed and the 48 h passed: stars only', () => expect(reviewAction(state({ editableUntil: '2026-12-04T11:59:59Z', review: own('2026-12-04T11:59:59Z') }), NOW)).toBe('closed'));
  it('refused or not loaded: nothing', () => {
    expect(reviewAction(state({ canReview: false, reason: 'REVIEW_WINDOW_CLOSED' }), NOW)).toBeNull();
    expect(reviewAction(undefined, NOW)).toBeNull();
  });
});

describe('submit validation', () => {
  it('neither part rated is refused, whatever text or tags', () => {
    expect(reviewBody(draftOf(null))).toBe('empty');
    expect(reviewBody({ tripStars: 0, tripText: 'great', hostStars: 0, hostTags: ['safe'], hostText: 'x' })).toBe('empty');
  });
  it('the trip part alone: the skipped organizer part goes as null, no tags', () =>
    expect(reviewBody({ tripStars: 5, tripText: '  lovely  ', hostStars: 0, hostTags: ['safe'], hostText: 'kind' })).toEqual({ tripStars: 5, tripText: 'lovely', hostStars: null, hostTags: [], hostText: null }));
  it('the organizer part alone: tags deduplicated, unknown ones dropped, blank text null', () =>
    expect(reviewBody({ tripStars: 0, tripText: 'x', hostStars: 3, hostTags: ['safe', 'safe', 'rude'], hostText: '  ' })).toEqual({ tripStars: null, tripText: null, hostStars: 3, hostTags: ['safe'], hostText: null }));
  it('both parts', () =>
    expect(reviewBody({ tripStars: 4, tripText: '', hostStars: 5, hostTags: ['on_time', 'friendly'], hostText: 'on time' })).toEqual({ tripStars: 4, tripText: null, hostStars: 5, hostTags: ['on_time', 'friendly'], hostText: 'on time' }));
  it('an edit starts from the review given', () => expect(draftOf(own('x'))).toEqual({ tripStars: 4, tripText: '', hostStars: 0, hostTags: [], hostText: '' }));
});

describe('average and distribution', () => {
  it('one decimal, Western digits in EN and AR', () => {
    expect(oneDecimal(4.5, 'en')).toBe('4.5');
    expect(oneDecimal(4, 'en')).toBe('4.0');
    expect(oneDecimal(4.26, 'en')).toBe('4.3');
    expect(oneDecimal(4.5, 'ar')).toMatch(/^4[.٫]5$/);
    expect(oneDecimal(3.7, 'ar')).not.toMatch(/[٠-٩]/);
  });
  it('under 3 ratings (or none) is New', () => {
    expect(averageLabel({ avg: 5, count: 2 }, 'en')).toBeNull();
    expect(averageLabel({ avg: null, count: 0 }, 'ar')).toBeNull();
    expect(averageLabel(undefined, 'en')).toBeNull();
    expect(averageLabel({ avg: 4.7, count: 3 }, 'en')).toBe('4.7');
  });
  it('bars 5..1 with shares of the total; empty is all zero', () => {
    const rows = distributionRows({ '1': 1, '2': 0, '3': 1, '4': 0, '5': 2 });
    expect(rows.map((r) => r.stars)).toEqual([5, 4, 3, 2, 1]);
    expect(rows.map((r) => r.count)).toEqual([2, 0, 1, 0, 1]);
    expect(rows.map((r) => r.share)).toEqual([0.5, 0, 0.25, 0, 0.25]);
    expect(distributionRows(undefined).every((r) => r.count === 0 && r.share === 0)).toBe(true);
  });
});

describe('error code -> message', () => {
  it('each server code has its own message, EN and AR; unknown is the generic one', () => {
    const codes = ['REVIEW_WINDOW_CLOSED', 'OWN_TRIP', 'TRIP_CANCELLED', 'TOO_MANY_REVIEWS', 'EDIT_WINDOW_CLOSED', 'NETWORK'];
    const keys = codes.map(reviewErrorKey);
    expect(keys).toEqual(['windowClosed', 'ownTrip', 'tripCancelled', 'tooMany', 'editClosed', 'network']);
    expect(new Set(keys.map((k) => en.rate.errors[k as keyof typeof en.rate.errors])).size).toBe(codes.length);
    for (const k of keys) { expect(en.rate.errors[k as keyof typeof en.rate.errors]).toBeTruthy(); expect(ar.rate.errors[k as keyof typeof ar.rate.errors]).toBeTruthy(); }
    expect(reviewErrorKey('WHATEVER')).toBe('failed');
    expect(reviewErrorKey(undefined)).toBe('failed');
  });
});
