// The map's pure maths, shared by every map surface (and unit-tested): Web Mercator framing, zoom <-> MapKit camera distance,
// the Near-you/route reveal, the cluster look, and Western digits. No DOM, no MapKit.
export type Bounds = { west: number; south: number; east: number; north: number };
export type Pad = { top: number; bottom: number; left: number; right: number };
export type Pt = { lat: number; lng: number };

const TILE = 512; // MapLibre's zoom: the world is 512 px wide at zoom 0
const mx = (lng: number) => (lng + 180) / 360;
const my = (lat: number) => { const s = Math.min(0.9999, Math.max(-0.9999, Math.sin((lat * Math.PI) / 180))); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const lngOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => { const n = Math.PI * (1 - 2 * y); return (Math.atan(Math.sinh(n)) * 180) / Math.PI; };

/** The camera that fits `b` inside `size` minus `pad`, at most `maxZoom`: the same result as MapLibre's cameraForBounds. */
export function fitCamera(b: Bounds, pad: Pad, size: { w: number; h: number }, maxZoom: number): Pt & { zoom: number } {
  const dx = Math.max(mx(b.east) - mx(b.west), 1e-12), dy = Math.max(my(b.south) - my(b.north), 1e-12);
  const aw = Math.max(1, size.w - pad.left - pad.right), ah = Math.max(1, size.h - pad.top - pad.bottom);
  const zoom = Math.min(maxZoom, Math.log2(Math.min(aw / (dx * TILE), ah / (dy * TILE))));
  const scale = TILE * 2 ** zoom;
  // the box's middle must land in the middle of the free window, which is offset from the map's middle by half the pad difference
  const x = (mx(b.west) + mx(b.east)) / 2 - (pad.left - pad.right) / 2 / scale, y = (my(b.south) + my(b.north)) / 2 - (pad.top - pad.bottom) / 2 / scale;
  return { lat: latOf(y), lng: lngOf(x), zoom };
}

export const boundsOf = (pts: readonly (readonly [number, number])[]): Bounds => pts.reduce<Bounds>((b, [lng, lat]) => ({ west: Math.min(b.west, lng), east: Math.max(b.east, lng), south: Math.min(b.south, lat), north: Math.max(b.north, lat) }),
  { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity });

/** MapKit's camera is a distance in metres. `k` is distance / ground height of the view: it is measured on the live map
 *  (mapkit.ts calibrate); 1.87 is the value for a 30 degree field of view, used until then. */
export const DEFAULT_K = 1 / (2 * Math.tan((15 * Math.PI) / 180));
const EQUATOR_M = 40075016.686;
const groundHeight = (zoom: number, lat: number, heightPx: number) => (heightPx * EQUATOR_M * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** zoom);
export const zoomToDistance = (zoom: number, lat: number, heightPx: number, k = DEFAULT_K) => k * groundHeight(zoom, lat, heightPx);
export const distanceToZoom = (distance: number, lat: number, heightPx: number, k = DEFAULT_K) => Math.log2((k * heightPx * EQUATOR_M * Math.cos((lat * Math.PI) / 180)) / (TILE * distance));

/** The point `dy` screen px south of `c` at `zoom`: moving the map's padding moves its middle by half the change, and the camera
 *  moves this much the other way so the picture does not jump. */
export function southBy(c: Pt, zoom: number, dy: number): Pt {
  return { lat: latOf(my(c.lat) + dy / (TILE * 2 ** zoom)), lng: c.lng };
}

/** The first `f` (0..1) of a line, by length: the road drawing itself from the person to the place. */
export function revealLine(line: readonly (readonly [number, number])[], f: number): [number, number][] {
  if (f >= 1 || line.length < 2) return line.map((p) => [p[0], p[1]]);
  const seg = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]));
  let left = f * seg.reduce((a, b) => a + b, 0);
  const out: [number, number][] = [[line[0]![0], line[0]![1]]];
  for (let i = 0; i < seg.length; i++) {
    const a = line[i]!, b = line[i + 1]!;
    if (left >= seg[i]!) { out.push([b[0], b[1]]); left -= seg[i]!; continue; }
    const t = seg[i]! ? left / seg[i]! : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    break;
  }
  return out;
}

/** The cluster disc's radius in px for a count (today's steps: 26 / 34 / 46 / 62 at 0 / 5 / 15 / 40). */
export const clusterRadius = (count: number) => (count >= 40 ? 62 : count >= 15 ? 46 : count >= 5 ? 34 : 26);
/** 1200 -> 1.2k, as MapLibre's point_count_abbreviated. */
export const abbreviate = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

/** The pins that get a drawn name and dot: the ones in view, nearest the middle first, at most `cap` (DOM nodes stay few). */
export function visibleNames<T extends Pt>(items: readonly T[], centre: Pt, cap = 150): T[] {
  const d = (p: Pt) => (p.lat - centre.lat) ** 2 + (p.lng - centre.lng) ** 2;
  return items.length <= cap ? [...items] : [...items].sort((a, b) => d(a) - d(b)).slice(0, cap);
}

/** Apple writes numbers in the phone's numerals; the site always shows 0-9. */
export const westernDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 0xf)).replace(/٫/g, '.').replace(/٬/g, ',');

/** Metres between two points (flat-earth, exact enough at the 60 m scale of a hook). */
const metres = (a: Pt, b: Pt) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(((a.lat + b.lat) / 2 * Math.PI) / 180));
/** The road as drawn (owner r78): it starts exactly on the person's dot and ends exactly on the place's dot. A routing engine
 *  snaps both ends to the nearest road, which leaves a hook round each dot: within the last `tailM` of the line, the vertex nearest the
 *  dot, if it is within `nearM` of it, is the new end (the part past it doubles back and is dropped); then the dot itself is the
 *  first / last point. A longer detour is a real road and stays. */
export function snapLine(line: readonly (readonly [number, number])[], from: Pt, to: Pt, tailM = 250, nearM = 60): [number, number][] {
  const pts = line.map(([lng, lat]) => ({ lng, lat }));
  const trim = (p: typeof pts, dot: Pt) => { // p runs towards the dot's end; returns it cut at the vertex nearest the dot among the last tailM metres
    let best = p.length - 1, run = 0;
    for (let i = p.length - 1; i > 0 && run <= tailM; i--) { if (metres(p[i]!, dot) < metres(p[best]!, dot)) best = i; run += metres(p[i]!, p[i - 1]!); }
    return metres(p[best]!, dot) <= nearM ? p.slice(0, best + 1) : p;
  };
  const end = trim(pts, to), start = trim(end.slice().reverse(), from).reverse();
  return [from, ...start, to].map((p) => [p.lng, p.lat]);
}
