// Row 235: the Map tab keeps its place across navigation (as the app's stays mounted). The camera, the picked pin, the search
// word, the chosen intent and a focused place are written here as they change; the next Map mount reads them once and
// starts there (no fly-in). Only a tap on Map while already on the map resets (see MapSheet.fresh).
import type { KPlace } from './data';

export type MapCam = { lng: number; lat: number; zoom: number; bearing: number; pitch: number };
export type MapMemo = { cam: MapCam | null; picked: string | null; q: string; over: string | null; focus: KPlace | null };

let memo: MapMemo | null = null;
let start: MapMemo | null = null;

/** Merge what changed into the memory (called on every camera stop, pick and search change: plain assignments). */
export function rememberMap(patch: Partial<MapMemo>) {
  memo = { cam: null, picked: null, q: '', over: null, focus: null, ...memo, ...patch };
}

/** The memory a fresh Map mount starts from. An address with its own search (?q=) is a deliberate link: it wins, nothing is restored. */
export function recallMap(search: string): MapMemo | null {
  return search ? null : memo;
}

/** The reset: forget everything, so the next arrival is the default view too. */
export function forgetMap() { memo = null; start = null; }

/** What the first map and pin surface of this mount start from; read by the sheet, then handed over once with `endStart`. */
export const beginStart = (m: MapMemo | null) => { start = m; };
export const peekStart = () => start;
export const endStart = () => { start = null; };
