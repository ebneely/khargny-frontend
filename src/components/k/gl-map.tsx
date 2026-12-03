'use client';
// The map, free and keyless (owner 2026-11-26): MapLibre GL with OpenFreeMap's Liberty vector tiles, no Google key and no
// billing. This module is only ever loaded through next/dynamic (see explore.tsx and placeview.tsx) and maplibre-gl itself
// is imported here inside an effect, so neither the first page load nor a place page's HTML budget carries it.
//
// Nothing bounces or wobbles (apple-design): pins are drawn once, no entrance animation.
import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { Map as MlMap, Marker as MlMarker } from 'maplibre-gl';
import { L } from './icons';
import { endStart, peekStart, rememberMap } from './map-memory';

/** OpenFreeMap's Liberty style: vector tiles, sprites and fonts, all from one keyless origin. */
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
/** Arabic labels are shaped by MapLibre's RTL plugin, vendored under public/ so the CSP keeps script-src 'self'. */
const RTL_PLUGIN = '/maplibre/rtl-text.js';
/** MapLibre finds its worker next to its own script, which inside a Next chunk is the wrong place: it is served from
 *  public/ instead (a copy of the installed package's file; map-worker.test.ts fails when the versions drift). */
export const WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';
/** MapLibre accepts the RTL plugin once per page; a second call rejects, so every map asks only while it is unset. */
export function shapeArabic(maplibre: typeof import('maplibre-gl')) {
  if (maplibre.getRTLTextPluginStatus() === 'unavailable') void maplibre.setRTLTextPlugin(RTL_PLUGIN, true).catch(() => undefined);
}
/** Cairo, for the first frame before anyone's position is known. */
const EGYPT = { lat: 30.0444, lng: 31.2357 };

export type MapPin = { id: string; lat: number; lng: number; name: string };
export type LatLng = { lat: number; lng: number };
/** What the map sheet's floating buttons ask of the map. */
export type MapApi = { zoomBy: (by: number) => void; flyTo: (to: LatLng) => void; resetNorth: () => void; route: (line: [number, number][] | null, straight?: boolean) => void;
  /** row 109: the locate button's views: a point at an exact zoom, and the whole drawn route again (false when there is none) */
  view: (to: LatLng, zoom: number) => void; frameRoute: () => boolean;
  /** row 235: the Map tab tapped while on the map: back to the default view (the person, else every pin), animated */
  home: () => void };

/** A critically damped spring as the camera's easing: it settles with no overshoot (nothing bounces). */
const spring = (t: number) => Math.min(1, (1 - (1 + 9 * t) * Math.exp(-9 * t)) / 0.9988);
/** Every camera move is a short spring; under reduced motion it is a cut. */
export const motion = (duration: number) => ({ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : duration, easing: spring });

/** row 135: tearing a GL map down (context, workers, sources) is one 100 to 200 ms task; it runs after the next frame has drawn,
 *  so a closing sheet or a tab change is never held by it. A page change waits for its chop to end first (the teardown
 *  landed in the middle of it, the longest frame of the Home to Explore move). */
export const later = (m: MlMap | null) => {
  if (!m) return;
  const vt = (document as Document & { activeViewTransition?: { finished: Promise<void> } | null }).activeViewTransition;
  void (vt ? vt.finished.catch(() => {}) : Promise.resolve()).then(() => requestAnimationFrame(() => setTimeout(() => m.remove(), 0)));
};

/** The map follows its box while it is shown. A kept tab page (KeepAlive) hides the box (0 x 0): MapLibre's own tracking would
 *  resize and redraw the whole map to nothing on hide and again on return, so it is turned off (`trackResize: false`) and the
 *  box is watched here instead, ignoring the hidden state and a size the map already has. */
export function followSize(m: MlMap, box: HTMLElement) {
  const ro = new ResizeObserver(() => { const c = m.getCanvas(); if (box.clientWidth && (box.clientWidth !== c.clientWidth || box.clientHeight !== c.clientHeight)) m.resize(); });
  ro.observe(box);
  return () => ro.disconnect();
}

/** A circle of `metres` around a point, as a GeoJSON polygon (it keeps its size on the ground at every zoom). */
function circle({ lat, lng }: LatLng, metres: number) {
  const n = 64, r = 6371000, d = metres / r, points: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const b = (i / n) * 2 * Math.PI, la = (lat * Math.PI) / 180, lo = (lng * Math.PI) / 180;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    points.push([(lo2 * 180) / Math.PI, (la2 * 180) / Math.PI]);
  }
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [points] } };
}

/** Arabic pages read `name:ar` where the tiles carry it (OpenFreeMap ships every name:* field), Latin pages keep the
 *  style's own choice. */
export function arabicLabels(map: MlMap) {
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== 'symbol' || !map.getLayoutProperty(layer.id, 'text-field')) continue;
    map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:ar'], ['get', 'name:en'], ['get', 'name']]);
  }
}

const PINS = 'pins', ACCENT = '#D9622A';
/** Every place but the picked one, as the clustered source's data. */
function pinsData(pins: MapPin[], picked: string | null) {
  return { type: 'FeatureCollection' as const, features: pins.filter((p) => p.id !== picked).map((p) => ({ type: 'Feature' as const, properties: { id: p.id, name: p.name }, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] } })) };
}

/** The pin element: a single dot, no animation, the picked one larger. */
function pinElement(name: string, picked: boolean) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `map-pin press${picked ? ' on' : ''}`;
  el.setAttribute('aria-label', name);
  el.innerHTML = '<i></i>';
  // row 64 (owner): the place's name over its pin; hidden while zoomed out (the map box carries .far), so names never pile up
  const label = document.createElement('b'); label.className = 'pin-name'; label.dir = 'auto'; label.textContent = name; label.setAttribute('aria-hidden', 'true');
  el.appendChild(label);
  return el;
}

/** Row 77 (owner, Uber style): the road from the person to the tapped place. A white casing under an accent line that draws
 *  itself from the person to the place in 0.8 s (a moving end in line-gradient, set per frame for that short draw only),
 *  then the camera frames both ends above the card. No road (engine off): a straight dashed line, no draw. Reduced motion:
 *  the line appears whole. `null` clears it. */
let routeRun = 0;
/** Row 145: the route is framed inside the free window between the REAL pieces drawn over the map at this moment: below the
 *  search field, above the pills bar or the card (the higher one), clear of the controls stack on its side, 24 px of air from
 *  each, and 44 px more at the top for the place's pin and its name over it. Other side 32. Read from layout (offsets, not
 *  rects), so a card still sliding in or a bar still rising is measured where it will rest. */
function routePad(m: MlMap) {
  const c = m.getContainer(), host = c.closest<HTMLElement>('.map-sheet-map'), W = c.clientWidth, H = c.clientHeight;
  const pad = { top: 120, bottom: 230, left: 48, right: 48 };
  if (!host) return pad;
  const q = host.parentElement?.querySelector<HTMLElement>('.map-sheet-q'), bar = host.querySelector<HTMLElement>('.map-bottom'), card = host.querySelector<HTMLElement>('.map-card:not(.out)'), ctl = host.querySelector<HTMLElement>('.map-ctl');
  const hr = host.getBoundingClientRect();
  if (q) pad.top = Math.max(0, q.getBoundingClientRect().bottom - hr.top) + 24 + 44;
  const lift = card ? card.offsetHeight + 12 : 0;
  const high = Math.min(bar ? bar.offsetTop - lift : H, card ? card.offsetTop : H);
  pad.bottom = Math.max(0, H - high) + 24;
  if (ctl) {
    const r = ctl.getBoundingClientRect(), end = r.left + r.width / 2 > hr.left + W / 2 ? 'right' : 'left';
    const other = end === 'right' ? 'left' : 'right';
    pad[end] = (end === 'right' ? hr.right - r.left : r.right - hr.left) + 24; pad[other] = 32;
  } else { pad.left = 32; pad.right = 32; }
  return pad;
}
/** Frame a box in that window, then one extra step out so both ends sit well inside it (row 145). */
function frame(m: MlMap, box: import('maplibre-gl').LngLatBounds, duration: number) {
  const padding = routePad(m), cam = m.cameraForBounds(box, { padding, maxZoom: 15 });
  if (!cam) { m.fitBounds(box, { padding, maxZoom: 15, ...motion(duration) }); return; }
  m.easeTo({ center: cam.center, zoom: (cam.zoom ?? m.getZoom()) - 0.6, bearing: cam.bearing ?? 0, ...motion(duration) });
}
function drawRoute(m: MlMap, line: [number, number][] | null, straight: boolean, ml: typeof import('maplibre-gl')) {
  // the style may still be loading on a fresh map: draw once it is
  if (!m.isStyleLoaded()) { m.once('idle', () => drawRoute(m, line, straight, ml)); return; }
  const run = ++routeRun;
  const ACCENT = '#D9622A';
  const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: line ?? [] } };
  const src = m.getSource('route') as import('maplibre-gl').GeoJSONSource | undefined;
  if (!line) { if (src) src.setData({ ...data, geometry: { ...data.geometry, coordinates: [] } }); return; }
  if (src) src.setData(data);
  else {
    m.addSource('route', { type: 'geojson', data, lineMetrics: true });
    m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': 0.92 } });
    m.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ACCENT, 'line-width': 5 } });
  }
  m.setPaintProperty('route-line', 'line-dasharray', straight ? [1.2, 1.6] : undefined);
  // stops must rise strictly: the drawn end sits between 0.0001 and 0.9998, and the last frame is the plain line
  const grad = (p: number) => (p >= 0.9998 ? ['interpolate', ['linear'], ['line-progress'], 0, ACCENT, 1, ACCENT]
    : ['interpolate', ['linear'], ['line-progress'], 0, ACCENT, Math.max(0.0001, p), ACCENT, Math.max(0.0001, p) + 0.0001, 'rgba(217,98,42,0)']) as unknown as import('maplibre-gl').ExpressionSpecification;
  const box = line.reduce((b, c) => b.extend(c), new ml.LngLatBounds(line[0], line[0]));
  frame(m, box, 700);
  if (straight || matchMedia("(prefers-reduced-motion: reduce)").matches) { m.setPaintProperty('route-line', 'line-gradient', undefined); return; }
  const t0 = performance.now(), dur = 800;
  const step = (now: number) => {
    if (run !== routeRun || !m.getLayer('route-line')) return;
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); // ease-out cubic: fast out of the person, settling on the place
    m.setPaintProperty('route-line', 'line-gradient', grad(e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * The nearby map: the places of the current list (at most 50 pins), the person as a blue dot with an accuracy circle,
 * a tap on a pin picks it, and panning or zooming hands the new centre to `onMove` (the caller re-asks with near=,
 * debounced 400 ms).
 */
export function NearbyMap({ pins, here, accuracy, picked, onPick, onMove, lang, refit, api, onBearing }: {
  pins: MapPin[]; here: LatLng | null; accuracy: number | null; picked: string | null;
  onPick: (id: string) => void; onMove: (centre: LatLng) => void; lang: 'en' | 'ar';
  /** filled once the map exists: the sheet's zoom, locate and compass buttons drive the camera through it */
  api?: MutableRefObject<MapApi | null>; onBearing?: (degrees: number) => void;
  /** chosen pins (a search or a dropdown): frame every answer, so a new ask always fits the map to what it found */
  refit?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef(new Map<string, MlMarker>()); // the dots drawn for places the clusters leave alone at this zoom
  const pickMarker = useRef<MlMarker | null>(null); // the picked place: never inside the clustered source, so it never hides
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const dot = useRef<MlMarker | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const onBearingRef = useRef(onBearing);
  onBearingRef.current = onBearing;
  const fits = useRef(false);
  const hereRef = useRef(here);
  hereRef.current = here;
  // row 235: a map restored from the memory keeps its camera: no jump to the person, no first framing of the pins
  const keepCam = useRef(false), keepFit = useRef(false);

  // Create the map once it is in the document; every later change is applied by the effects below.
  // A kept tab page (KeepAlive) hides this map without removing it: the effect is stopped and started again, but the map and its
  // WebGL context are made once and reused. Only a real unmount (the box has left the document) removes it.
  const alive = useRef(false), stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    alive.current = true;
    const el = box.current;
    if (map.current) { stop.current?.(); stop.current = followSize(map.current, el!); return park; }
    (async () => {
      const maplibre = await import('maplibre-gl');
      if (!alive.current || !box.current || map.current) return;
      maplibre.setWorkerUrl(WORKER_URL);
      if (lang === 'ar') shapeArabic(maplibre);
      const from = peekStart()?.cam; endStart(); // handed over once: a later remount (a filter swap) starts fresh
      keepCam.current = keepFit.current = !!from;
      const m = new maplibre.Map({
        container: box.current, style: MAP_STYLE, center: from ? [from.lng, from.lat] : [EGYPT.lng, EGYPT.lat], zoom: from?.zoom ?? 11, bearing: from?.bearing ?? 0, pitch: from?.pitch ?? 0,
        attributionControl: false, // row 144: no on-map credit; the OSM credit line lives on the Account page (settings.tsx)
        dragRotate: false, pitchWithRotate: false, trackResize: false,
      });
      map.current = m; stop.current = followSize(m, box.current);
      if (api) api.current = {
        zoomBy: (by) => m.easeTo({ zoom: m.getZoom() + by, ...motion(380) }),
        flyTo: (to) => m.easeTo({ center: [to.lng, to.lat], zoom: Math.max(m.getZoom(), 15), ...motion(720) }),
        resetNorth: () => m.easeTo({ bearing: 0, ...motion(420) }),
        route: (line, straight) => drawRoute(m, line, !!straight, maplibre),
        view: (to, zoom) => m.easeTo({ center: [to.lng, to.lat], zoom, ...motion(720) }),
        home: () => {
          const h = hereRef.current, ps = pinsRef.current;
          if (h) { m.easeTo({ center: [h.lng, h.lat], zoom: 13, bearing: 0, pitch: 0, ...motion(720) }); return; }
          if (!ps.length) { m.easeTo({ center: [EGYPT.lng, EGYPT.lat], zoom: 11, bearing: 0, pitch: 0, ...motion(720) }); return; }
          const b = new maplibre.LngLatBounds(); for (const p of ps) b.extend([p.lng, p.lat]);
          m.fitBounds(b, { padding: 48, maxZoom: 14, bearing: 0, pitch: 0, ...motion(720) });
        },
        frameRoute: () => {
          const d = (m.getSource('route') as import('maplibre-gl').GeoJSONSource | undefined)?.serialize().data as { geometry?: { coordinates?: [number, number][] } } | undefined;
          const line = d?.geometry?.coordinates;
          if (!line?.length) return false;
          frame(m, line.reduce((b, c) => b.extend(c), new maplibre.LngLatBounds(line[0], line[0])), 720);
          return true;
        },
      };
      m.on('rotate', () => onBearingRef.current?.(m.getBearing()));
      m.on('load', () => { if (lang === 'ar') arabicLabels(m); });
      // row 187: every place is one clustered source; a group of places reads as a soft orange area with its count, and
      // splits into the usual dot + name once zoomed in. Unclustered places are HTML pins, synced on moveend/sourcedata.
      const sync = () => {
        if (!alive.current || !m.getSource(PINS)) return;
        const seen = new Set<string>();
        for (const f of m.querySourceFeatures(PINS, { filter: ['!', ['has', 'point_count']] })) {
          const id = String(f.properties?.id);
          if (seen.has(id)) continue;
          seen.add(id);
          if (markers.current.has(id)) continue;
          const [lng, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates;
          const el = pinElement(String(f.properties?.name), false);
          el.addEventListener('click', (e) => { e.stopPropagation(); onPickRef.current(id); });
          markers.current.set(id, new maplibre.Marker({ element: el, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(m));
        }
        for (const [id, mk] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id); }
      };
      const setup = () => {
        if (m.getSource(PINS)) return;
        m.addSource(PINS, { type: 'geojson', data: pinsData(pinsRef.current, pickedRef.current), cluster: true, clusterRadius: 50, clusterMaxZoom: 12 });
        const big: import('maplibre-gl').FilterSpecification = ['has', 'point_count'];
        m.addLayer({ id: 'cl-area', type: 'circle', source: PINS, filter: big, paint: { 'circle-color': ACCENT, 'circle-opacity': 0.28, 'circle-blur': 0.6,
          'circle-radius': ['step', ['get', 'point_count'], 26, 5, 34, 15, 46, 40, 62] } });
        m.addLayer({ id: 'cl-core', type: 'circle', source: PINS, filter: big, paint: { 'circle-color': ACCENT, 'circle-opacity': 0.9, 'circle-radius': 15, 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } });
        m.addLayer({ id: 'cl-count', type: 'symbol', source: PINS, filter: big, layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff' } });
        m.on('click', 'cl-area', (e) => {
          const f = m.queryRenderedFeatures(e.point, { layers: ['cl-area'] })[0];
          const src = m.getSource(PINS) as import('maplibre-gl').GeoJSONSource | undefined;
          if (!f || !src) return;
          void src.getClusterExpansionZoom(Number(f.properties?.cluster_id)).then((z) => m.easeTo({ center: (f.geometry as unknown as { coordinates: [number, number] }).coordinates, zoom: z + 0.5, ...motion(520) })).catch(() => undefined);
        });
        m.on('mouseenter', 'cl-area', () => { m.getCanvas().style.cursor = 'pointer'; });
        m.on('mouseleave', 'cl-area', () => { m.getCanvas().style.cursor = ''; });
        sync();
      };
      m.once('load', setup);
      m.on('moveend', sync);
      m.on('sourcedata', (e) => { if (e.sourceId === PINS && e.isSourceLoaded) sync(); });
      m.on('moveend', () => { const c = m.getCenter(); rememberMap({ cam: { lng: c.lng, lat: c.lat, zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() } }); onMoveRef.current({ lat: c.lat, lng: c.lng }); });
      // names show from zoom 13; toggled when a zoom ends, never per frame (row 65: no work while the map moves)
      const far = () => box.current?.classList.toggle('far', m.getZoom() < 13);
      m.on('zoomend', far); m.once('load', far);
    })();
    return park;
    function park() {
      alive.current = false; stop.current?.(); stop.current = null;
      if (map.current && el?.isConnected) return; // hidden, not removed
      markers.current.clear(); pickMarker.current = null; dot.current = null; later(map.current); map.current = null;
    }
  }, [lang, api]);

  // Pins: the clustered source holds every place but the picked one; the picked one is its own always-on marker (row 187).
  useEffect(() => {
    (async () => {
      const maplibre = await import('maplibre-gl');
      const m = map.current;
      if (!m) return;
      (m.getSource(PINS) as import('maplibre-gl').GeoJSONSource | undefined)?.setData(pinsData(pins, picked));
      const at = picked ? pins.find((p) => p.id === picked) : null;
      if (!at) { pickMarker.current?.remove(); pickMarker.current = null; }
      else if (pickMarker.current && pickMarker.current.getElement().getAttribute('aria-label') === at.name) pickMarker.current.setLngLat([at.lng, at.lat]);
      else {
        pickMarker.current?.remove();
        pickMarker.current = new maplibre.Marker({ element: pinElement(at.name, true), anchor: 'bottom' }).setLngLat([at.lng, at.lat]).addTo(m);
      }
      // the first list frames the places once (only when the person's own position is not the start); a refit list (the
      // map sheet's chosen pins) frames every answer, so each ask fits the map to what it found.
      if ((refit || (!fits.current && !hereRef.current)) && pins.length) {
        fits.current = true;
        if (keepFit.current) { keepFit.current = false; return; }
        const b = new maplibre.LngLatBounds();
        for (const p of pins) b.extend([p.lng, p.lat]);
        m.fitBounds(b, { padding: 48, maxZoom: 14, duration: 0 });
      }
    })();
  }, [pins, refit, picked]);

  // Picking a pin eases the map to it with a short spring; the framing above does not re-run for it.
  useEffect(() => {
    const at = picked ? pinsRef.current.find((p) => p.id === picked) : null;
    if (at) map.current?.easeTo({ center: [at.lng, at.lat], ...motion(520) });
  }, [picked]);

  // The person: a blue dot and the accuracy circle the browser reported (at least 100 m, the rounding of the position).
  useEffect(() => {
    (async () => {
      const maplibre = await import('maplibre-gl');
      const m = map.current;
      if (!m || !here) return;
      if (!dot.current) {
        const el = document.createElement('div');
        el.className = 'map-me';
        el.innerHTML = '<i></i>';
        dot.current = new maplibre.Marker({ element: el }).setLngLat([here.lng, here.lat]).addTo(m);
        const kept = keepCam.current; keepCam.current = false;
        if (!m.isMoving() && !pickedRef.current && !kept) m.jumpTo({ center: [here.lng, here.lat], zoom: Math.max(m.getZoom(), 13) }); // a pick already framed (a far place) is never pulled back to the person // never cut across a locate-me flight already under way
      } else dot.current.setLngLat([here.lng, here.lat]);
      const data = circle(here, Math.max(accuracy ?? 100, 100));
      // the accuracy circle waits for the style: added on a fresh map it threw "Style is not done loading" and never drew
      const ring = () => {
        const src = m.getSource('me') as { setData?: (d: unknown) => void } | undefined;
        if (src?.setData) return src.setData(data);
        m.addSource('me', { type: 'geojson', data: data as never });
        m.addLayer({ id: 'me-fill', type: 'fill', source: 'me', paint: { 'fill-color': '#2f7cf6', 'fill-opacity': 0.12 } });
        m.addLayer({ id: 'me-line', type: 'line', source: 'me', paint: { 'line-color': '#2f7cf6', 'line-opacity': 0.35, 'line-width': 1 } });
      };
      if (m.isStyleLoaded()) ring(); else m.once('idle', ring);
    })();
  }, [here, accuracy]);

  return (
    <div className={`gl-map${picked ? ' has-pick' : ''}`}>
      <div ref={box} className="gl-map-canvas" role="application" aria-label={lang === 'ar' ? 'خريطة الأماكن القريبة' : 'Map of nearby places'} />
    </div>
  );
}

/**
 * A place's own map: the exact pin, still and quiet (no drag, no zoom), with "Open in Maps" beside it — Apple Maps on an
 * iPhone, Google Maps elsewhere, the geo: scheme on Android. No extra API and no key.
 */
export function PlaceMapCard({ lat, lng, name, address, lang, onOpen }: { lat: number; lng: number; name: string; address: string | null; lang: 'en' | 'ar'; onOpen?: (origin: { x: number; y: number }) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  // this component is only ever mounted in the browser (next/dynamic, ssr: false), so the platform is known here
  const [href] = useState(() => openMapsHref({ lat, lng }, name));
  useEffect(() => {
    let alive = true;
    let own: MlMap | null = null;
    // row 135: building a GL map is the heaviest thing a place sheet mounts; it waits for the sheet's slide (0.42 s) to end
    // so the spring runs on a quiet main thread (the box is a still skeleton until then)
    const wait = new Promise<void>((r) => setTimeout(r, 480));
    (async () => {
      const maplibre = await import('maplibre-gl');
      await wait;
      if (!alive || !box.current) return;
      maplibre.setWorkerUrl(WORKER_URL);
      if (lang === 'ar') shapeArabic(maplibre);
      const m = new maplibre.Map({
        container: box.current, style: MAP_STYLE, center: [lng, lat], zoom: 14,
        attributionControl: false, interactive: false,
      });
      own = m; mapRef.current = m;
      const el = document.createElement('div');
      el.className = 'map-pin big on';
      el.innerHTML = '<i></i>';
      const tag = document.createElement('b'); tag.className = 'pin-name'; tag.dir = 'auto'; tag.textContent = name; el.appendChild(tag); // row 88: the name over the pin here too
      new maplibre.Marker({ element: el, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(m);
      m.on('load', () => { if (lang === 'ar') arabicLabels(m); });
    })();
    return () => { alive = false; later(own); mapRef.current = null; };
  }, [lat, lng, lang, name]);
  // row 101 (owner): + / − on the still map, so the place can be seen closer or wider without opening the map; the
  // zoom stays on the place (the map does not pan), between 10 and 18
  const zoom = (by: number) => { const m = mapRef.current; if (!m) return; m.easeTo({ center: [lng, lat], zoom: Math.min(18, Math.max(10, m.getZoom() + by)), ...motion(380) }); };
  const label = onOpen ? (lang === 'ar' ? 'شوف الطريق' : 'See the route') : lang === 'ar' ? 'افتح في الخرايط' : 'Open in Maps';
  return (
    <section className="place-map" aria-label={address ?? name}>
      <div className="place-map-view">
        <div ref={box} className="gl-map-canvas" role="img" aria-label={name} />
        <div className="map-ctl place-map-zoom">
          <button className="press" aria-label={lang === 'ar' ? 'قرّب' : 'Zoom in'} data-act="place-map-zoom-in" onClick={() => zoom(1)}><L n="plus" /></button>
          <button className="press" aria-label={lang === 'ar' ? 'بعّد' : 'Zoom out'} data-act="place-map-zoom-out" onClick={() => zoom(-1)}><L n="minus" /></button>
        </div>
        {onOpen ? <button className="place-map-tap" aria-label={label} data-act="place-map-open" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onOpen({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); }} /> : null}
        </div>
      <div className="place-map-foot">
        {address ? <span className="t-small grow" dir="auto">{address}</span> : <span className="grow" />}
        {onOpen ? <button className="btn secondary press" data-act="open-maps" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onOpen({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); }}><L n="route" />{label}</button>
          : <a className="btn secondary press" href={href} target="_blank" rel="noopener noreferrer" data-act="open-maps">{label}</a>}
      </div>
    </section>
  );
}

/** Apple Maps on an iPhone or iPad, the geo: scheme on Android, Google Maps everywhere else. */
export function openMapsHref(p: LatLng, name: string): string {
  const at = `${p.lat},${p.lng}`;
  if (typeof navigator === 'undefined') return `https://www.google.com/maps/search/?api=1&query=${at}`;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (iOS) return `https://maps.apple.com/?ll=${at}&q=${encodeURIComponent(name)}`;
  if (/Android/i.test(ua)) return `geo:${at}?q=${at}(${encodeURIComponent(name)})`;
  return `https://www.google.com/maps/search/?api=1&query=${at}`;
}
