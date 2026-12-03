import assert from 'node:assert/strict';
import { countdownText, eventPhase, eventPrice, eventWhen } from './events.ts';

// One file, two runners: `node --test src/5argny/rules/events.test.ts` (the check that gates row 10) and `vitest run`
// (the web's npm test), which disagree on the API — vitest's module cannot load outside its runner and node:test
// registers nothing inside it. The file picks the runner it is in (vitest sets VITEST) and registers the same cases
// through either; every case asserts with node:assert, which both accept.
const vitest = process.env.VITEST ? await import('vitest') : null;
const test: (name: string, fn: () => void) => void = vitest ? vitest.it : (await import('node:test')).test;

// Egypt reads UTC+2 in winter and UTC+3 in its summer time (April to October), so the same UTC instant lands on a
// different Cairo hour in the two halves of the year — the same split nowIn is tested with.
test('eventWhen, Cairo wall clock: a summer instant under UTC+3', () => {
  assert.equal(eventWhen('2026-07-15T17:00:00Z', 'en', Date.UTC(2026, 6, 1)), 'Wed 15 Jul · 8:00 PM');
});
test('eventWhen, Cairo wall clock: a winter instant under UTC+2', () => {
  assert.equal(eventWhen('2026-01-15T18:00:00Z', 'en', Date.UTC(2025, 11, 1)), 'Thu 15 Jan · 8:00 PM');
});
test('eventWhen, Cairo wall clock: Today against the clock it is given', () => {
  assert.equal(eventWhen('2026-01-15T18:00:00Z', 'en', Date.UTC(2026, 0, 15, 10, 30)), 'Today · 8:00 PM');
});
test('eventWhen, Cairo wall clock: Tomorrow against the clock it is given', () => {
  assert.equal(eventWhen('2026-01-16T18:00:00Z', 'en', Date.UTC(2026, 0, 15, 10, 30)), 'Tomorrow · 8:00 PM');
});
test('eventWhen, Cairo wall clock: labelled by Cairo day, not UTC day', () => {
  // 21:00Z is already midnight in Cairo's summer time, so it is Tomorrow even though UTC still says Wednesday
  assert.equal(eventWhen('2026-07-15T21:00:00Z', 'en', Date.UTC(2026, 6, 15, 10, 0)), 'Tomorrow · 12:00 AM');
});
test('eventWhen, Cairo wall clock: Arabic names with western digits', () => {
  assert.equal(eventWhen('2026-01-16T18:00:00Z', 'ar', Date.UTC(2026, 0, 15, 10, 30)), 'بكرة · 8:00 PM');
});

test('eventPrice: drops the .00 of a whole price', () => {
  assert.equal(eventPrice('150.00'), '150');
});
test('eventPrice: keeps the decimals when they are not .00', () => {
  assert.equal(eventPrice('75.50'), '75.50');
});
test('eventPrice: null is the copy Free word', () => {
  assert.equal(eventPrice(null, 'en'), 'Free');
  assert.equal(eventPrice(null, 'ar'), 'مجانًا');
});

// Row 10: the phase an event stands in at `now`, and the milliseconds to its next edge.
const PH_S = '2026-06-01T18:00:00Z', PH_E = '2026-06-01T21:00:00Z';
test('eventPhase: before the start is upcoming, ms to the start', () => {
  const now = Date.UTC(2026, 5, 1, 12, 0, 0);
  assert.deepEqual(eventPhase(PH_S, PH_E, now), { phase: 'upcoming', ms: Date.parse(PH_S) - now });
});
test('eventPhase: between start and end is live, ms to the end', () => {
  const now = Date.parse(PH_S) + 30 * 60 * 1000;
  assert.deepEqual(eventPhase(PH_S, PH_E, now), { phase: 'live', ms: Date.parse(PH_E) - now });
});
test('eventPhase: past the end is ended, ms 0', () => {
  assert.deepEqual(eventPhase(PH_S, PH_E, Date.parse(PH_E)), { phase: 'ended', ms: 0 });
  assert.deepEqual(eventPhase(PH_S, PH_E, Date.parse(PH_E) + 1), { phase: 'ended', ms: 0 });
});

// Row 10: the countdown text's three ranges, Western digits in both languages.
test('countdownText: days and hours over a day', () => {
  assert.equal(countdownText(((2 * 24 + 4) * 3_600 + 12 * 60) * 1000, 'en'), '2 d 4 h');
});
test('countdownText: hours and minutes over an hour', () => {
  assert.equal(countdownText(((4 * 3_600) + 12 * 60 + 9) * 1000, 'en'), '4 h 12 min');
});
test('countdownText: minutes and seconds in the last hour', () => {
  assert.equal(countdownText((12 * 60 + 5) * 1000, 'en'), '12 min 05 s');
});
test('countdownText: exactly 0 reads as the last hour range', () => {
  assert.equal(countdownText(0, 'en'), '0 min 00 s');
});
test('countdownText: Arabic units keep Western digits', () => {
  assert.equal(countdownText((12 * 60 + 5) * 1000, 'ar'), '12 د 05 ث');
  assert.equal(countdownText(((2 * 24 + 4) * 3_600) * 1000, 'ar'), '2 ي 4 س');
});
