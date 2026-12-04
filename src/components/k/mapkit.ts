/* eslint-disable @typescript-eslint/no-explicit-any -- MapKit JS ships no types; `any` stays inside this file and its callers' tiny uses */
// Apple Maps for the website (MapKit JS): the lazy loader, the map's settings, our own camera spring and the road overlays.
// Loaded only when a map is about to be built (never in a first load). Camera moves are ours (the spring below, one rAF write
// of centre + distance per frame), so every duration stays exact; MapKit's own animation is never used.
import { boundsOf, DEFAULT_K, distanceToZoom, revealLine, southBy, zoomToDistance, type Pt } from './map-math';

declare global { interface Window { mapkit?: any; __mapkitReady?: () => void } }
export type MKMap = any;

const SRC = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.core.js';
export const MAPKIT_UNCONFIGURED = 'MAPKIT_UNCONFIGURED';

async function token(): Promise<string> {
  const res = await fetch('/api/mapkit-token/', { cache: 'no-store', credentials: 'same-origin' });
  if (!res.ok) throw new Error(res.status === 503 ? MAPKIT_UNCONFIGURED : `MAPKIT_TOKEN_${res.status}`);
  return ((await res.json()) as { token: string }).token;
}

let scriptReady: Promise<void> | null = null;
/** The MapKit JS script tag, appended once; the ready promise is shared by every caller so a retry (a failed token never
 *  touches it) never appends a second tag. A failed script removes its tag and clears the promise, so a retry appends afresh.
 *  A 15 s guard does the same when the tag loads but MapKit never reports ready (a chunk failed), so the promise cannot hang. */
function appendScript(): Promise<void> {
  if (scriptReady) return scriptReady;
  scriptReady = new Promise<void>((resolve, reject) => {
    if (window.mapkit) { resolve(); return; }
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!s) {
      s = document.createElement('script');
      s.src = SRC; s.async = true; s.crossOrigin = 'anonymous';
      s.dataset.callback = '__mapkitReady'; s.dataset.libraries = 'map,annotations,overlays,services';
      document.head.appendChild(s);
    }
    const tag = s;
    let done = false;
    // the script tag alone is not proof: MapKit fires __mapkitReady only once its chunks are in; if it never does
    // (a chunk failed), the promise would hang forever. 15 s and the tag is pulled so a retry starts afresh.
    const fail = () => { if (done) return; done = true; scriptReady = null; tag.remove(); reject(new Error('MAPKIT_LOAD')); };
    const t = setTimeout(fail, 15_000);
    window.__mapkitReady = () => { if (done) return; done = true; clearTimeout(t); resolve(); }; // MapKit calls it when the core script is ready
    tag.onerror = () => { clearTimeout(t); fail(); };
  });
  return scriptReady;
}

let loading: Promise<any> | null = null;
/** MapKit JS, loaded once: the token and the script start at the same moment (they used to run one after the other).
 *  Rejects (and may be tried again) when the keys are not set or the script cannot load; a token failure resets only
 *  `loading`, so a retry reuses the already-loaded script instead of appending it again. */
export function loadMapkit(lang: 'en' | 'ar'): Promise<any> {
  loading ??= (async () => {
    let first: string | null = (await Promise.all([token(), appendScript()]))[0];
    const mk = window.mapkit;
    mk.init({ authorizationCallback: (done: (t: string) => void) => { if (first) { done(first); first = null; } else void token().then(done, () => undefined); }, language: lang });
    return mk;
  })().catch((e) => { loading = null; throw e; });
  return loading.then((mk) => { mk.language = lang; return mk; });
}

/** Warms only the MapKit script tag — never the token (it lives 30 min, so a warmed token could expire before a map
 *  opens) and never mk.init. Called once per page load at idle from the shell's frame; saveData skips it. */
export function warmMapkit(): Promise<void> {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return Promise.resolve();
  return appendScript().catch(() => undefined);
}

const coord = (mk: any, p: Pt) => new mk.Coordinate(p.lat, p.lng);
const ks = new WeakMap<MKMap, number>(), moving = new WeakMap<MKMap, number>(), pads = new WeakMap<MKMap, number>(), watchers = new WeakMap<MKMap, Set<() => void>>();
export const isMoving = (m: MKMap) => !!moving.get(m);
const k = (m: MKMap) => ks.get(m) ?? DEFAULT_K;
const height = (m: MKMap) => m.element.clientHeight || 1;

/** The camera distance per metre of ground, measured on the live map once (the field of view is not documented). */
function calibrate(m: MKMap) {
  try {
    const probe = zoomToDistance(12, m.center.latitude, height(m), DEFAULT_K);
    m.cameraDistance = probe;
    const ground = m.region.span.latitudeDelta * 111320;
    if (ground > 0 && Number.isFinite(ground)) ks.set(m, probe / ground);
  } catch { /* the default stays */ }
}

export const cam = (m: MKMap): Pt & { zoom: number } => ({ lat: m.center.latitude, lng: m.center.longitude, zoom: distanceToZoom(m.cameraDistance, m.center.latitude, height(m), k(m)) });
const put = (m: MKMap, c: Pt & { zoom: number }) => { m.center = coord(window.mapkit, c); m.cameraDistance = zoomToDistance(c.zoom, c.lat, height(m), k(m)); };

/** Called when the camera comes to rest (a gesture ended or one of our moves did); never per frame of our own spring. */
export function watch(m: MKMap, cb: () => void): () => void {
  const set = watchers.get(m)!;
  set.add(cb);
  return () => { set.delete(cb); };
}

export type MapOptions = { interactive: boolean; at: Pt & { zoom: number } };
export function createMap(mk: any, host: HTMLElement, o: MapOptions): MKMap {
  const dark = () => (document.documentElement.dataset.theme === 'dark' ? mk.Map.ColorSchemes.Dark : mk.Map.ColorSchemes.Light);
  const m = new mk.Map(host, {
    showsCompass: mk.FeatureVisibility.Hidden, showsZoomControl: false, showsMapTypeControl: false, showsScale: mk.FeatureVisibility.Hidden, showsUserLocationControl: false,
    isRotationEnabled: false, isZoomEnabled: o.interactive, isScrollEnabled: o.interactive, colorScheme: dark(),
    pointOfInterestFilter: mk.PointOfInterestFilter.excludingAll, center: coord(mk, o.at),
  });
  watchers.set(m, new Set());
  put(m, o.at); calibrate(m); put(m, o.at);
  const done = () => { if (!moving.get(m)) watchers.get(m)?.forEach((f) => f()); };
  m.addEventListener('region-change-end', done);
  // the map follows the site's theme (data-theme on <html>)
  const mo = new MutationObserver(() => { m.colorScheme = dark(); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  m.__off = () => mo.disconnect();
  return m;
}

/** Apple's logo and legal link sit at the bottom-left; `bottom` px of padding lifts them above the card and bar. The map's
 *  middle is the middle of what is left, so framing uses `padBottom`. */
export function setPadding(m: MKMap, bottom: number) {
  const was = pads.get(m) ?? 0;
  if (Math.round(was) === Math.round(bottom)) return;
  const c = cam(m);
  pads.set(m, bottom); m.padding = new window.mapkit.Padding({ top: 0, right: 0, bottom, left: 0 });
  // the padding moves the middle of the picture by half the change: the camera goes the other way, so nothing on the map jumps
  m.center = coord(window.mapkit, southBy(c, c.zoom, (bottom - was) / 2));
}
export const padBottom = (m: MKMap) => pads.get(m) ?? 0;

/** A critically damped spring (no overshoot): the camera's easing everywhere. */
const spring = (t: number) => Math.min(1, (1 - (1 + 9 * t) * Math.exp(-9 * t)) / 0.9988);
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Move the camera to `to` over `ms` (0 under reduced motion). A move in flight is replaced, starting from where the map is now. */
export function fly(m: MKMap, to: Pt & { zoom: number }, ms: number) {
  const run = (moving.get(m) ?? 0) + 1;
  moving.set(m, run);
  const end = () => { if (moving.get(m) === run) { moving.set(m, 0); watchers.get(m)?.forEach((f) => f()); } };
  const from = cam(m), dur = reduced() ? 0 : ms, t0 = performance.now();
  if (dur <= 0) { put(m, to); end(); return; }
  const step = (now: number) => {
    if (moving.get(m) !== run) return;
    const t = Math.min(1, (now - t0) / dur), e = spring(t);
    put(m, { lat: from.lat + (to.lat - from.lat) * e, lng: from.lng + (to.lng - from.lng) * e, zoom: from.zoom + (to.zoom - from.zoom) * e });
    if (t < 1) requestAnimationFrame(step); else end();
  };
  requestAnimationFrame(step);
}

/** The map's visible box, for the clusters and the pins in view. */
export function viewBounds(m: MKMap) {
  const r = m.region;
  return { west: r.center.longitude - r.span.longitudeDelta, east: r.center.longitude + r.span.longitudeDelta, south: r.center.latitude - r.span.latitudeDelta, north: r.center.latitude + r.span.latitudeDelta };
}

/** Strip everything this surface added so a parked map holds nothing of a screen that is gone. */
export function strip(m: MKMap) {
  moving.set(m, 0); watchers.get(m)?.clear();
  m.removeAnnotations(m.annotations); m.removeOverlays(m.overlays);
}
/** Take the map down after the next frame, so a closing sheet or a tab change is never held by it. */
export function later(m: MKMap | null) {
  if (!m) return;
  moving.set(m, 0);
  const vt = (document as Document & { activeViewTransition?: { finished: Promise<void> } | null }).activeViewTransition;
  void (vt ? vt.finished.catch(() => {}) : Promise.resolve()).then(() => requestAnimationFrame(() => setTimeout(() => { m.__off?.(); m.destroy(); }, 0)));
}

/** An HTML annotation anchored at its bottom centre (a zero-size `centred` wrapper centres its child on the point instead). */
export function annotation(mk: any, at: Pt, el: HTMLElement, onSelect?: () => void, z = 1000) {
  const a = new mk.Annotation(coord(mk, at), () => el, { animates: false, calloutEnabled: false, collisionMode: mk.Annotation.CollisionMode.None, displayPriority: z });
  if (onSelect) a.addEventListener('select', () => { a.selected = false; onSelect(); });
  return a;
}
export const centred = (child: HTMLElement) => { const el = document.createElement('div'); el.className = 'map-zero'; el.appendChild(child); return el; };
export const moveAnnotation = (a: any, at: Pt) => { a.coordinate = new window.mapkit.Coordinate(at.lat, at.lng); };

/** The road: a white casing under an accent line. It draws itself from the person to the place over 0.8 s (the line's end
 *  moves, a coordinate reveal per frame); no road: a dashed straight line, no draw; reduced motion: whole at once. */
export function routeLayer(m: MKMap, width: number) {
  const mk = window.mapkit;
  let casing: any = null, line: any = null, run = 0, coords: [number, number][] = [];
  const pts = (l: readonly (readonly [number, number])[]) => l.map((c) => new mk.Coordinate(c[1], c[0]));
  const style = (w: number, color: string, extra: object = {}) => new mk.Style({ lineWidth: w, strokeColor: color, lineCap: 'round', lineJoin: 'round', ...extra });
  const clear = () => { run++; coords = []; if (casing) { m.removeOverlays([casing, line]); casing = line = null; } };
  return {
    clear, coords: () => coords,
    set(l: [number, number][], straight = false, ms = 800) {
      clear();
      if (l.length < 2) return;
      const mine = run; coords = l;
      casing = new mk.PolylineOverlay(pts(l.slice(0, 2)), { style: style(width, '#ffffff', { strokeOpacity: 0.92 }) });
      line = new mk.PolylineOverlay(pts(l.slice(0, 2)), { style: style(width - 4, '#D9622A', straight ? { lineDash: [6, 8] } : {}) });
      m.addOverlays([casing, line]);
      const draw = (f: number) => { const p = pts(revealLine(l, f)); casing.points = p; line.points = p; };
      if (straight || reduced() || ms <= 0) { draw(1); return; }
      const t0 = performance.now();
      draw(0);
      const step = (now: number) => {
        if (run !== mine || !line) return;
        const t = Math.min(1, (now - t0) / ms);
        draw(1 - (1 - t) ** 3); // ease-out cubic: fast out of the person, settling on the place
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
  };
}

export const accuracyCircle = (mk: any, at: Pt, metres: number) => new mk.CircleOverlay(coord(mk, at), metres, { style: new mk.Style({ fillColor: '#2f7cf6', fillOpacity: 0.12, strokeColor: '#2f7cf6', strokeOpacity: 0.35, lineWidth: 1 }) });
export { boundsOf };
