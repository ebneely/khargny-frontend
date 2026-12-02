import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The hooks run as plain functions: effects fire at once and the store snapshot is read directly.
vi.mock('react', () => ({
  useEffect: (fn: () => void) => void fn(),
  useSyncExternalStore: (_sub: unknown, get: () => unknown) => get(),
}));
const apiRequest = vi.fn();
vi.mock('@/lib/api/client', () => ({ apiRequest: (...args: unknown[]) => apiRequest(...args) }));

import { useRoadKm } from './road';

const cairo = { lat: 30.05, lng: 31.23 };
const giza = { lat: 30.01, lng: 31.2 };
const answer = { a: { km: 4.2, min: 9 } };

describe('road km: a move while an answer is in flight', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('should drop the answer asked for the old spot and ask again for the new one', async () => {
    let first!: (value: unknown) => void;
    apiRequest.mockReturnValueOnce(new Promise((resolve) => (first = resolve)));
    useRoadKm('a', cairo);
    await vi.advanceTimersByTimeAsync(130); // the batch leaves for Cairo
    expect(apiRequest).toHaveBeenCalledTimes(1);

    useRoadKm('a', giza); // the person moves ~5 km while it is on its way
    first(answer); // the Cairo answer arrives late
    await vi.advanceTimersByTimeAsync(0);
    expect(useRoadKm('a', giza)).toBeNull(); // not shown at the new spot

    apiRequest.mockResolvedValueOnce({ a: { km: 1.1, min: 3 } });
    await vi.advanceTimersByTimeAsync(130);
    expect(apiRequest).toHaveBeenCalledTimes(2);
    expect(useRoadKm('a', giza)).toEqual({ km: 1.1, min: 3 });
  });
});
