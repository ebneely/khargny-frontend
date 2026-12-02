import { describe, expect, it, vi } from 'vitest';
import { askRoad, ROAD_RETRY_MS } from './road-retry';

const road = { km: 2.8, min: 4, line: [[31.2, 30], [31.3, 30.1]] };
const straight = { km: 2.5, min: null, line: null };
const noWait = vi.fn(() => Promise.resolve());

describe('askRoad (row 249)', () => {
  it('should take the road at once and never wait', async () => {
    const ask = vi.fn(() => Promise.resolve(road));
    expect(await askRoad(ask, noWait)).toBe(road);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('should ask once more after ~1.5 s when the first answer is the straight line', async () => {
    const wait = vi.fn(() => Promise.resolve());
    const ask = vi.fn().mockResolvedValueOnce(straight).mockResolvedValueOnce(road);
    expect(await askRoad(ask, wait)).toBe(road);
    expect(wait).toHaveBeenCalledWith(ROAD_RETRY_MS);
    expect(ROAD_RETRY_MS).toBe(1500);
  });

  it('should retry an error and give up after the second miss', async () => {
    const ask = vi.fn().mockRejectedValueOnce(new Error('429')).mockResolvedValueOnce(straight);
    expect(await askRoad(ask, noWait)).toBeNull();
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
