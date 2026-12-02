import { describe, expect, it, vi } from 'vitest';

const getPlace = vi.fn();
const getCities = vi.fn();
vi.mock('@/lib/server/public-data', () => ({ getPlace: (...a: unknown[]) => getPlace(...a), getCities: () => getCities() }));

import { GET, revalidate } from './route';

const call = (city: string, slug: string) => GET(new Request('http://x.test/'), { params: Promise.resolve({ city, slug }) });

describe('badge route caching', () => {
  it('should revalidate hourly, so a cached error cannot last forever', () => {
    expect(revalidate).toBe(3600);
  });

  it('should serve the svg with a cacheable header', async () => {
    getPlace.mockResolvedValue({ cityId: 'c1' });
    getCities.mockResolvedValue([{ id: 'c1', slug: 'cairo' }]);
    const res = await call('cairo', 'x.svg');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('max-age=3600');
  });

  it('should not let a 503 or a 404 be stored', async () => {
    getPlace.mockRejectedValue(new Error('backend down'));
    getCities.mockResolvedValue([]);
    const down = await call('cairo', 'x.svg');
    expect([down.status, down.headers.get('cache-control')]).toEqual([503, 'no-store']);
    const bad = await call('cairo', 'x.png');
    expect([bad.status, bad.headers.get('cache-control')]).toEqual([404, 'no-store']);
  });
});
