import { afterEach, describe, expect, it, vi } from 'vitest';
import { readRsvps, ticketsView } from './tickets';

// The real request path (tripsRequest -> apiRequest -> fetch) with only the network answer replaced.
const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })));

afterEach(() => vi.unstubAllGlobals());

describe('My tickets with no customer profile (b45 #11)', () => {
  it('the server answer 200 [] shows the empty state, not "couldn\'t load"', async () => {
    answer(200, { success: true, data: [], timestamp: '2026-12-05T00:00:00Z' });
    const data = await readRsvps();
    expect(data).toEqual([]);
    expect(ticketsView({ isError: false, data })).toBe('empty');
  });

  it("an older server's 409 PROFILE_REQUIRED reads as no tickets too", async () => {
    answer(409, { success: false, error: { code: 'PROFILE_REQUIRED', message: 'Complete your profile' }, timestamp: '' });
    const data = await readRsvps();
    expect(ticketsView({ isError: false, data })).toBe('empty');
  });

  it('any other failure still shows the retry row', async () => {
    answer(500, { success: false, error: { code: 'INTERNAL', message: 'x' }, timestamp: '' });
    await expect(readRsvps()).rejects.toMatchObject({ code: 'INTERNAL' });
    expect(ticketsView({ isError: true })).toBe('failed');
  });

  it('tickets show as a list, and no data yet is loading', () => {
    expect(ticketsView({ isError: false, data: [{ id: 'r1' }] })).toBe('list');
    expect(ticketsView({ isError: false })).toBe('loading');
  });
});
