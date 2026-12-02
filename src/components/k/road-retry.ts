// Row 249: the road to a picked place, asked once more ~1.5 s after a miss before the card says "Road not available". A miss is
// an error, a timeout, or the server's own straight-line answer (no line: its engine was cold or slow).
export const ROAD_RETRY_MS = 1500;

/** The answer with a line, or null after two misses. `ask` rejects once the pick is gone, which ends it early. */
export async function askRoad<T extends { line?: unknown[] | null }>(ask: () => Promise<T>, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<(T & { line: unknown[] }) | null> {
  for (let tries = 0; ; tries++) {
    const r = await ask().catch(() => null);
    if (r?.line?.length) return r as T & { line: unknown[] };
    if (tries) return null;
    await wait(ROAD_RETRY_MS);
  }
}
