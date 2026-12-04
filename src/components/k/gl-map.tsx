'use client';
// The map, Apple Maps (owner 2026-12-03): MapKit JS, loaded lazily from mapkit.ts when a map is about to be built, so neither
// the first page load nor a place page's HTML budget carries it. This module is only ever loaded through next/dynamic (see
// explore.tsx and placeview.tsx). Our own HTML stays around the map (controls, card, pins, clusters, the blue dot); only the
// tiles and the road overlays are Apple's.
//
// Nothing bounces or wobbles (apple-design): pins are drawn once, no entrance animation.
import { useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { L } from './icons';
import { endStart, peekStart, rememberMap } from './map-memory';
import { abbreviate, boundsOf, fitCamera, type Bounds } from './map-math';
import { makeClusters, type MapPin } from './map-cluster';
import { accuracyCircle, annotation, cam, centred, createMap, fly, isMoving, later, loadMapkit, moveAnnotation, padBottom, routeLayer, setPadding, strip, viewBounds, watch, type MKMap } from './mapkit';

export type { MapPin };
export type LatLng = { lat: number; lng: number };
/** What the map sheet's floating buttons ask of the map. */
export type MapApi = { zoomBy: (by: number) => void; flyTo: (to: LatLng) => void; resetNorth: () => void; route: (line: [number, number][] | null, straight?: boolean) => void;
  /** row 109: the locate button's views: a point at an exact zoom, and the whole drawn route again (false when there is none) */
  view: (to: LatLng, zoom: number, ms?: number) => void; frameRoute: () => boolean;
  /** row 235: the Map tab tapped while on the map: back to the default view (the person, else every pin), animated */
  home: () => void };

/** Cairo, for the first frame before anyone's position is known. */
const EGYPT = { lat: 30.0444, lng: 31.2357 };
/** The zoom steps every button uses stay inside this range (the app's clamp too). */
const clampZoom = (z: number) => Math.min(20, Math.max(1, z));

/** Row 235 / r72: the Map page's map is built once and kept: leaving the page parks it (stripped of this screen's pins, road and
 *  handlers, its element taken out of the page), arriving again puts the same map back where it was. */
let kept: { map: MKMap; host: HTMLDivElement; busy: boolean } | null = null;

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
/** Three layers, as before: a soft area, a solid core with a white ring, and the count. Centred on the cluster's point. */
function clusterElement(count: number, r: number) {
  const el = document.createElement('div');
  el.className = 'map-cl';
  el.style.setProperty('--r', `${r}px`);
  el.innerHTML = '<i class="cl-area"></i><i class="cl-core"></i><b class="cl-count"></b>';
  el.lastElementChild!.textContent = abbreviate(count);
  return centred(el);
}

/** Row 145: the route is framed inside the free window between the REAL pieces drawn over the map at this moment: below the
 *  search field, above the pills bar or the card (the higher one), clear of the controls stack on its side, 24 px of air from
 *  each, and 44 px more at the top for the place's pin and its name over it. Other side 32. Read from layout (offsets, not
 *  rects), so a card still sliding in or a bar still rising is measured where it will rest. */
/** How far up from the map's bottom edge our own pieces reach right now (the pills bar rising over an open card, or the card, the
 *  higher one): read from layout (offsets), so a card still sliding in is measured where it will rest. */
function bottomReach(c: HTMLElement) {
  const host = c.closest<HTMLElement>('.map-sheet-map'), H = c.clientHeight;
  if (!host) return 0;
  const bar = host.querySelector<HTMLElement>('.map-bottom'), card = host.querySelector<HTMLElement>('.map-card:not(.out)');
  const high = Math.min(bar ? bar.offsetTop - (card ? card.offsetHeight + 12 : 0) : H, card ? card.offsetTop : H);
  return Math.max(0, H - high);
}
function routePad(c: HTMLElement) {
  const host = c.closest<HTMLElement>('.map-sheet-map'), W = c.clientWidth, H = c.clientHeight;
  const pad = { top: 120, bottom: 230, left: 48, right: 48 };
  if (!host) return pad;
  const q = host.parentElement?.querySelector<HTMLElement>('.map-sheet-q'), ctl = host.querySelector<HTMLElement>('.map-ctl');
  const hr = host.getBoundingClientRect();
  if (q) pad.top = Math.max(0, q.getBoundingClientRect().bottom - hr.top) + 24 + 44;
  pad.bottom = bottomReach(c) + 24;
  if (ctl) {
    const r = ctl.getBoundingClientRect(), end = r.left + r.width / 2 > hr.left + W / 2 ? 'right' : 'left';
    const other = end === 'right' ? 'left' : 'right';
    pad[end] = (end === 'right' ? hr.right - r.left : r.right - hr.left) + 24; pad[other] = 32;
  } else { pad.left = 32; pad.right = 32; }
  return pad;
}
/** Frame a box in that window, then one extra step out so both ends sit well inside it (row 145). The map's own bottom padding
 *  (Apple's logo) moves its middle, so it is taken off the window. */
function frame(m: MKMap, el: HTMLElement, b: Bounds, ms: number, maxZoom = 16) {
  const pad = routePad(el), p = padBottom(m);
  const c = fitCamera(b, { ...pad, bottom: Math.max(0, pad.bottom - p) }, { w: el.clientWidth, h: el.clientHeight - p }, maxZoom);
  fly(m, { lat: c.lat, lng: c.lng, zoom: c.zoom - 0.6 }, ms);
}
/** Apple's logo and legal link stay visible above everything of ours (r78): the map's bottom padding is the measured reach of the
 *  card and the bar, 8 px of air; it follows the card opening and closing (see the effect in NearbyMap). */
function liftLogo(m: MKMap, el: HTMLElement) { setPadding(m, bottomReach(el) + 8); }

/**
 * The nearby map: the places of the current list (at most 200 pins), the person as a blue dot with an accuracy circle,
 * a tap on a pin picks it, and panning or zooming hands the new centre to `onMove`.
 */
export function NearbyMap({ pins, here, accuracy, picked, onPick, onMove, lang, refit, api, persist, onFail }: {
  pins: MapPin[]; here: LatLng | null; accuracy: number | null; picked: string | null;
  onPick: (id: string) => void; onMove: (centre: LatLng) => void; lang: 'en' | 'ar';
  /** filled once the map exists: the sheet's zoom, locate and compass buttons drive the camera through it */
  api?: MutableRefObject<MapApi | null>; onBearing?: (degrees: number) => void;
  /** chosen pins (a search or a dropdown): frame every answer, so a new ask always fits the map to what it found */
  refit?: boolean;
  /** the Map page's map: built once, kept across visits */
  persist?: boolean;
  /** MapKit could not load (no keys, no network): the sheet shows its .map-fail with Retry */
  onFail?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MKMap | null>(null), mk = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [ready, setReady] = useState(false);
  const shown = useRef(new Map<string, any>()), pickAnn = useRef<any>(null), dot = useRef<any>(null), ring = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const index = useRef<ReturnType<typeof makeClusters> | null>(null), sync = useRef(() => {}), road = useRef<ReturnType<typeof routeLayer> | null>(null);
  const pinsRef = useRef(pins); pinsRef.current = pins;
  const onMoveRef = useRef(onMove); onMoveRef.current = onMove;
  const onPickRef = useRef(onPick); onPickRef.current = onPick;
  const onFailRef = useRef(onFail); onFailRef.current = onFail;
  const pickedRef = useRef(picked); pickedRef.current = picked;
  const fits = useRef(false);
  const hereRef = useRef(here); hereRef.current = here;
  // row 235: a map restored (from the memory or kept) keeps its camera: no jump to the person, no first framing of the pins
  const keepCam = useRef(false), keepFit = useRef(false);

  // Build the map (or take the kept one back) once it is in the document; every later change is applied by the effects below.
  useEffect(() => {
    let alive = true, owned: { map: MKMap; host: HTMLDivElement } | null = null;
    const offs: (() => void)[] = [];
    (async () => {
      let m: any; // eslint-disable-line @typescript-eslint/no-explicit-any
      try { m = await loadMapkit(lang); } catch { if (alive) onFailRef.current?.(); return; }
      const el = box.current;
      if (!alive || !el) return;
      const from = peekStart()?.cam; endStart(); // handed over once: a later remount (a filter swap) starts fresh
      let map_: MKMap, host: HTMLDivElement, reused = false;
      if (persist && kept && !kept.busy) {
        ({ map: map_, host } = kept); reused = true; kept.busy = true;
        el.appendChild(host);
        dispatchEvent(new Event('resize')); // the element was out of the page: it measures itself again
      } else {
        host = document.createElement('div'); host.className = 'gl-map-host';
        el.appendChild(host);
        map_ = createMap(m, host, { interactive: true, at: { lat: from?.lat ?? EGYPT.lat, lng: from?.lng ?? EGYPT.lng, zoom: from?.zoom ?? 11 } });
        if (persist) kept = { map: map_, host, busy: true };
      }
      owned = { map: map_, host };
      keepCam.current = keepFit.current = !!from || reused;
      map.current = map_; mk.current = m;
      liftLogo(map_, el);
      road.current = routeLayer(map_, 9);
      const m1 = map_, r = road.current, GO = (c: LatLng, zoom: number, ms: number) => fly(m1, { ...c, zoom }, ms);
      if (api) api.current = {
        zoomBy: (by) => { const c = cam(m1); GO(c, clampZoom(c.zoom + by), 380); },
        flyTo: (to) => GO(to, Math.max(cam(m1).zoom, 15), 720),
        resetNorth: () => { m1.rotation = 0; }, // rotation is off on this map: the heading is always north
        route: (line, straight) => {
          if (!line) { r.clear(); return; }
          r.set(line, !!straight);
          frame(m1, el, boundsOf(line), 700);
        },
        view: (to, zoom, ms = 720) => GO(to, zoom, ms),
        home: () => {
          const h = hereRef.current, ps = pinsRef.current;
          if (h) { GO(h, 13, 720); return; }
          if (!ps.length) { GO(EGYPT, 11, 720); return; }
          const c = fitCamera(boundsOf(ps.map((p) => [p.lng, p.lat])), { top: 48, bottom: 48, left: 48, right: 48 }, { w: el.clientWidth, h: el.clientHeight - padBottom(m1) }, 14);
          GO(c, c.zoom, 720);
        },
        frameRoute: () => {
          const line = r.coords();
          if (!line.length) return false;
          frame(m1, el, boundsOf(line), 720);
          return true;
        },
      };
      // row 187: every place is one clustered index; a group of places reads as a soft orange area with its count, and splits
      // into the usual dot + name once zoomed in. Pins and clusters in view are HTML annotations, synced when the camera rests.
      sync.current = () => {
        const idx = index.current;
        if (!alive || !idx) return;
        const z = cam(m1).zoom, seen = new Set<string>(), add: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
        for (const it of idx.at(viewBounds(m1), z)) {
          const key = it.kind === 'pin' ? `p${it.id}` : `c${it.id}:${it.count}`;
          seen.add(key);
          if (shown.current.has(key)) continue;
          const a = it.kind === 'pin'
            ? annotation(m, it, centred(pinElement(it.name, false)), () => onPickRef.current(it.id))
            : annotation(m, it, clusterElement(it.count, it.r), () => fly(m1, { lat: it.lat, lng: it.lng, zoom: idx.expansion(it.id) + 0.5 }, 520), 900);
          shown.current.set(key, a); add.push(a);
        }
        const gone = [...shown.current].filter(([k]) => !seen.has(k));
        for (const [k] of gone) shown.current.delete(k);
        if (gone.length) m1.removeAnnotations(gone.map(([, a]) => a));
        if (add.length) m1.addAnnotations(add);
      };
      offs.push(watch(m1, () => {
        const c = cam(m1);
        rememberMap({ cam: { lng: c.lng, lat: c.lat, zoom: c.zoom, bearing: 0, pitch: 0 } });
        onMoveRef.current({ lat: c.lat, lng: c.lng });
        sync.current();
      }));
      setReady(true);
    })();
    return () => {
      alive = false; offs.forEach((f) => f());
      shown.current.clear(); pickAnn.current = dot.current = ring.current = index.current = road.current = null; sync.current = () => {};
      map.current = null; setReady(false);
      if (!owned) return;
      if (kept && kept.map === owned.map) { strip(owned.map); owned.host.remove(); kept.busy = false; } // parked, not destroyed
      else later(owned.map);
    };
  }, [lang, api, persist]);

  // r78: Apple's logo and Legal stay clear of the card: measured when the card opens or closes (before the pick's move below starts
  // from the shifted middle) and whenever the card, the bar or the map change size
  useEffect(() => {
    const m = map.current, el = box.current, host = el?.closest('.map-sheet-map');
    if (!ready || !m || !el || !host) return;
    // owner 2026-12-03: the bar rides exactly 12 px above the card, whatever the card's height (a wrapped road line made it
    // taller than the old fixed 84 px), and the logo is measured again when the card arrives after the pick (its data loads
    // later; the observers below were set up before it existed, so the logo stayed under the bar)
    const ro = new ResizeObserver(() => set());
    const set = () => {
      const card = host.querySelector<HTMLElement>('.map-card:not(.out)');
      if (card) { (host as HTMLElement).style.setProperty('--lift', `${card.offsetHeight + 12}px`); ro.observe(card); }
      liftLogo(m, el);
    };
    for (const n of [host, host.querySelector('.map-bottom')]) if (n) ro.observe(n);
    const mo = new MutationObserver(set);
    mo.observe(host, { childList: true, attributes: true, attributeFilter: ['class'] });
    set();
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [ready, picked]);

  // Pins: the cluster index holds every place but the picked one; the picked one is its own always-on pin (row 187).
  useEffect(() => {
    const m = map.current, M = mk.current;
    if (!ready || !m) return;
    index.current = makeClusters(pins.filter((p) => p.id !== picked));
    for (const a of shown.current.values()) m.removeAnnotation(a);
    shown.current.clear();
    sync.current();
    const at = picked ? pins.find((p) => p.id === picked) : null;
    if (!at) { if (pickAnn.current) m.removeAnnotation(pickAnn.current); pickAnn.current = null; }
    else if (pickAnn.current?.element?.querySelector?.('.map-pin')?.getAttribute('aria-label') === at.name) moveAnnotation(pickAnn.current, at);
    else {
      if (pickAnn.current) m.removeAnnotation(pickAnn.current);
      pickAnn.current = annotation(M, at, centred(pinElement(at.name, true)), undefined, 1100);
      m.addAnnotation(pickAnn.current);
    }
    // the first list frames the places once (only when the person's own position is not the start); a refit list (the
    // map sheet's chosen pins) frames every answer, so each ask fits the map to what it found.
    if ((refit || (!fits.current && !hereRef.current)) && pins.length) {
      fits.current = true;
      if (keepFit.current) { keepFit.current = false; return; }
      const el = box.current!, c = fitCamera(boundsOf(pins.map((p) => [p.lng, p.lat])), { top: 48, bottom: 48, left: 48, right: 48 }, { w: el.clientWidth, h: el.clientHeight - padBottom(m) }, 14);
      fly(m, { ...c }, 0);
    }
  }, [ready, pins, refit, picked]);

  // Picking a pin eases the map to it with a short spring (zoom 15, the place at reading distance); the framing above does not re-run for it.
  // The road to this place already drawn (a cached road lands before the map is ready, e.g. reopening a place's route): frame
  // the road instead, else the late fly leaves the camera stuck on the place (owner 2026-12-04).
  useEffect(() => {
    const m = map.current, at = picked ? pinsRef.current.find((p) => p.id === picked) : null;
    if (!ready || !m || !at) return;
    const line = road.current?.coords() ?? [], end = line[line.length - 1];
    if (end && Math.abs(end[0] - at.lng) < 1e-6 && Math.abs(end[1] - at.lat) < 1e-6 && box.current) frame(m, box.current, boundsOf(line), 700);
    else fly(m, { lat: at.lat, lng: at.lng, zoom: Math.max(cam(m).zoom, 15) }, 520);
  }, [ready, picked]);

  // The person: a blue dot and the accuracy circle the browser reported (at least 100 m, the rounding of the position).
  useEffect(() => {
    const m = map.current, M = mk.current;
    if (!ready || !m || !here) return;
    if (!dot.current) {
      const el = document.createElement('div');
      el.className = 'map-me';
      el.innerHTML = '<i></i>';
      dot.current = annotation(M, here, centred(el), undefined, 900);
      m.addAnnotation(dot.current);
      const kept_ = keepCam.current; keepCam.current = false;
      // a pick already framed (a far place) is never pulled back to the person, nor is a flight already under way cut across
      if (!isMoving(m) && !pickedRef.current && !kept_) { const c = cam(m); fly(m, { ...here, zoom: Math.max(c.zoom, 13) }, 0); }
    } else moveAnnotation(dot.current, here);
    const metres = Math.max(accuracy ?? 100, 100);
    if (ring.current) { ring.current.coordinate = new M.Coordinate(here.lat, here.lng); ring.current.radius = metres; }
    else { ring.current = accuracyCircle(M, here, metres); m.addOverlay(ring.current); }
  }, [ready, here, accuracy]);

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
  const mapRef = useRef<MKMap | null>(null);
  // this component is only ever mounted in the browser (next/dynamic, ssr: false), so the platform is known here
  const [href] = useState(() => openMapsHref({ lat, lng }, name));
  useEffect(() => {
    let alive = true;
    let own: MKMap | null = null;
    // row 135: building a map is the heaviest thing a place sheet mounts; it waits for the sheet's slide (0.42 s) to end
    // so the spring runs on a quiet main thread (the box is a still skeleton until then)
    const wait = new Promise<void>((r) => setTimeout(r, 480));
    (async () => {
      const [M] = await Promise.all([loadMapkit(lang), wait]).catch(() => []);
      if (!M || !alive || !box.current) return;
      const m = createMap(M, box.current, { interactive: false, at: { lat, lng, zoom: 14 } });
      own = m; mapRef.current = m;
      const el = document.createElement('div');
      el.className = 'map-pin big on';
      el.innerHTML = '<i></i>';
      const tag = document.createElement('b'); tag.className = 'pin-name'; tag.dir = 'auto'; tag.textContent = name; el.appendChild(tag); // row 88: the name over the pin here too
      m.addAnnotation(annotation(M, { lat, lng }, centred(el))); // row 28: the dot's centre on the place, as every other pin
    })();
    return () => { alive = false; later(own); mapRef.current = null; };
  }, [lat, lng, lang, name]);
  // row 101 (owner): + / − on the still map, so the place can be seen closer or wider without opening the map; the
  // zoom stays on the place (the map does not pan), between 10 and 18
  const zoom = (by: number) => { const m = mapRef.current; if (!m) return; fly(m, { lat, lng, zoom: Math.min(18, Math.max(10, cam(m).zoom + by)) }, 380); };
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
