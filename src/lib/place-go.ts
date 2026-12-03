import { useSyncExternalStore } from "react";

// 5argny! taps made on this device, per place: every card and sheet of the place reads this at once (the server counts
// in the background). `base` is the server's count the tap saw; showing max(server, base + n) means that when the
// refreshed card brings the server's own number (which already holds these taps) nothing is counted twice.
const taps = new Map<string, { base: number; n: number }>();
const subs = new Set<() => void>();

/** A map was chosen for the place: +1 at once. `server` is the count the screen shows now (null: unknown, shown as nothing). */
export function addGo(id: string, server: number | null | undefined): void {
  const t = taps.get(id) ?? { base: Math.max(0, server ?? 0), n: 0 };
  t.n += 1;
  taps.set(id, t);
  subs.forEach((f) => f());
}

/** The count to show: the server's number, or this device's own taps on top of it when they are ahead. null stays null. */
export function goesShown(id: string, server: number | null | undefined): number | null {
  if (server == null) return null;
  const t = taps.get(id);
  return t ? Math.max(server, t.base + t.n) : server;
}

export function useGoes(id: string, server: number | null | undefined): number | null {
  const get = () => goesShown(id, server);
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, get, get);
}

/** Test only. */
export const resetGoes = () => { taps.clear(); };
