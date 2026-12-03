'use client';
/* eslint-disable @next/next/no-img-element -- place photos come from the storage CDN in their sizes, as in every card */
// Home's one "Near you" (row 121): a card in Surprise me's design with a live map. Before the person shares a position it is a
// dimmed map of Cairo with an invite; after, ONE map cycles through the 5 nearest places open now: the road is drawn from the
// person to each (POST /v1/places/route, the exact position from memory only), the camera frames both ends, holds ~4 s, then
// glides on. The cycle pauses off screen and in a hidden tab; each place's road is asked once per session (the endpoint is
// rate limited), one request at a time, and nothing renders per animation frame.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { Map as MlMap, Marker as MlMarker } from 'maplibre-gl';
import { fill } from '@5argny/core/copy';
import { langPrefix } from '@5argny/core/rules/locale';
import { kmText, haversineKm, isFar } from '@5argny/core/rules';
import { apiRequest } from '@/lib/api/client';
import { normalizePlaceList } from '@/lib/api/normalize-place-list';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { L } from './icons';
import { placeHref, toK, type KPlace } from './data';
import { openState } from './rules';
import { StatePill } from './place';
import { Failed, Sk, StateBlock } from './states';
import { useK, haptic, reduce } from './KProvider';
import { makeRoadCache } from './road-cache';
import { usePosition, nearParam, exactPosition, askPosition, useAskFail, useApproxHere, ApproxNote } from './near';
import { MAP_STYLE, WORKER_URL, shapeArabic, arabicLabels, motion, later, followSize } from './gl-map';

const CAIRO: [number, number] = [31.2357, 30.0444];
const HOLD_MS = 5000, DRAW_MS = 800, ACCENT = '#D9622A';

type Road = { km: number | null; min: number | null; line: [number, number][] | null };
/** Roads answered this session, by position and place: a real answer is not asked again on the next loop; a failure is, after a minute. */
const roads = makeRoadCache<Road>();

/** The 5 nearest places open now; fewer than 2 open: the 5 nearest at all. */
function useStops() {
  const { lang } = useK();
  const near = nearParam(usePosition());
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const q = useQuery({
    queryKey: ['places', 'nearlive', near], enabled: !!near, staleTime: 5 * 60_000,
    queryFn: async () => {
      const ask = async (when?: string) => normalizePlaceList(await apiRequest<unknown>('GET', '/v1/places', { params: { near: near!, sort: 'distance', when, limit: 5 } })).items;
      const open = await ask('now');
      return open.length >= 2 ? open : ask();
    },
  });
  const stops = useMemo(() => (q.data ?? []).map((r) => toK(r as never, { cities, categories }, lang)).filter((p) => p.lat != null && p.lng != null), [q.data, cities, categories, lang]);
  return { q, stops };
}

/** The road, drawn from the person to the place in 0.8 s (a moving end in line-gradient for that short draw only). */
let drawRun = 0;
function drawRoad(m: MlMap, line: [number, number][], straight: boolean) {
  const run = ++drawRun;
  (m.getSource('route') as import('maplibre-gl').GeoJSONSource | undefined)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } });
  m.setPaintProperty('route-line', 'line-dasharray', straight ? [1.2, 1.6] : undefined);
  const grad = (p: number) => (p >= 0.9998 ? ['interpolate', ['linear'], ['line-progress'], 0, ACCENT, 1, ACCENT]
    : ['interpolate', ['linear'], ['line-progress'], 0, ACCENT, Math.max(0.0001, p), ACCENT, Math.max(0.0001, p) + 0.0001, 'rgba(217,98,42,0)']) as unknown as import('maplibre-gl').ExpressionSpecification;
  if (straight || reduce()) { m.setPaintProperty('route-line', 'line-gradient', undefined); return; }
  const t0 = performance.now();
  const step = (now: number) => {
    if (run !== drawRun || !m.getLayer('route-line')) return;
    const k = Math.min(1, (now - t0) / DRAW_MS);
    m.setPaintProperty('route-line', 'line-gradient', grad(1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  m.setPaintProperty('route-line', 'line-gradient', grad(0));
  requestAnimationFrame(step);
}

const pinEl = () => { const el = document.createElement('div'); el.className = 'map-pin big on'; el.innerHTML = '<i></i><b class="pin-name" dir="auto" aria-hidden="true"></b>'; return el; };

export function NearLive() {
  const { c, lang, now } = useK();
  const pos = usePosition();
  const near = nearParam(pos);
  const { q, stops } = useStops();
  const approx = useApproxHere();
  const why = useAskFail();
  const root = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null), mlRef = useRef<typeof import('maplibre-gl') | null>(null);
  const me = useRef<MlMarker | null>(null), target = useRef<MlMarker | null>(null);
  const [seen, setSeen] = useState(false), [onScreen, setOnScreen] = useState(false), [tabOn, setTabOn] = useState(true);
  const [ready, setReady] = useState(false), [asking, setAsking] = useState(false);
  const [idx, setIdx] = useState(0), [road, setRoad] = useState<(Road & { id: string }) | null>(null);
  const here = pos ? { lat: pos.lat, lng: pos.lng } : null, hLat = here?.lat, hLng = here?.lng;
  const nl = c.home.nearLive;

  // one observer: the map is built when the block is near the viewport, and the cycle runs only while it is on screen
  useEffect(() => {
    const el = root.current; if (!el || !('IntersectionObserver' in window)) { setSeen(true); setOnScreen(true); return; }
    const io = new IntersectionObserver(([en]) => { if (en?.isIntersecting) setSeen(true); setOnScreen(!!en?.isIntersecting); }, { rootMargin: '200px 0px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  useEffect(() => { const f = () => setTabOn(!document.hidden); f(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);

  // the one map instance: static (a tap goes to the Map tab), created lazily
  // A kept Home (KeepAlive) hides this map without removing it: the effect stops and starts again, the map and its WebGL context
  // stay. Only a real unmount (the box has left the document) removes it.
  const gone = useRef(false), stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!seen || !box.current) return;
    const el = box.current;
    gone.current = false;
    if (mapRef.current) { stop.current?.(); stop.current = followSize(mapRef.current, el); return park; }
    (async () => {
      const ml = await import('maplibre-gl');
      if (gone.current || !box.current || mapRef.current) return;
      ml.setWorkerUrl(WORKER_URL); if (lang === 'ar') shapeArabic(ml);
      const m = new ml.Map({ container: box.current, style: MAP_STYLE, center: CAIRO, zoom: 11, interactive: false, attributionControl: false, trackResize: false });
      mlRef.current = ml; mapRef.current = m; stop.current = followSize(m, box.current);
      m.once('load', () => {
        if (gone.current) return;
        if (lang === 'ar') arabicLabels(m);
        m.addSource('route', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } }, lineMetrics: true });
        m.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.92 } });
        m.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ACCENT, 'line-width': 4.5 } });
        setReady(true);
      });
    })();
    return park;
    function park() {
      stop.current?.(); stop.current = null;
      if (mapRef.current && el.isConnected) return; // hidden, not removed
      gone.current = true; setReady(false); me.current = null; target.current = null; later(mapRef.current); mapRef.current = null;
    }
  }, [seen, lang]);

  // the person's dot; with no places to frame yet the camera simply rests on them
  useEffect(() => {
    const m = mapRef.current, ml = mlRef.current;
    if (!ready || !m || !ml || hLat == null || hLng == null) return;
    if (!me.current) { const el = document.createElement('div'); el.className = 'map-me'; el.innerHTML = '<i></i>'; me.current = new ml.Marker({ element: el }).setLngLat([hLng, hLat]).addTo(m); }
    else me.current.setLngLat([hLng, hLat]);
    if (!stops.length) m.jumpTo({ center: [hLng, hLat], zoom: 13 });
  }, [ready, hLat, hLng, stops.length]);

  // a new position or list starts the cycle from the nearest place
  useEffect(() => { setIdx(0); setRoad(null); }, [near, stops.length]);

  const active = ready && onScreen && tabOn && !!here && stops.length > 0;
  useEffect(() => {
    const m = mapRef.current, ml = mlRef.current, s = stops[idx];
    if (!active || !m || !ml || !s || hLat == null || hLng == null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ac = new AbortController();
    const from = exactPosition() ?? { lat: hLat, lng: hLng }, to: [number, number] = [s.lng!, s.lat!], key = `${near}|${s.id}`;
    const show = (r: Road) => {
      const line = r.line?.length ? r.line : null; // row 186: no straight placeholder; far or no road: the camera rests on the place
      if (!target.current) target.current = new ml.Marker({ element: pinEl(), anchor: 'bottom' }).setLngLat(to).addTo(m);
      else target.current.setLngLat(to);
      const tag = target.current.getElement().querySelector('.pin-name'); if (tag) tag.textContent = s.name;
      if (line) {
        drawRoad(m, line, false);
        m.fitBounds(line.reduce((b, p) => b.extend(p), new ml.LngLatBounds(line[0], line[0])), { padding: { top: 50, bottom: 22, left: 40, right: 40 }, maxZoom: 15, ...motion(900) });
      } else {
        drawRun++; (m.getSource('route') as import('maplibre-gl').GeoJSONSource | undefined)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } });
        m.easeTo({ center: to, zoom: 13, ...motion(900) });
      }
      setRoad({ ...r, id: s.id });
      timer = setTimeout(() => setIdx((i) => (i + 1) % stops.length), HOLD_MS);
    };
    const hit = roads.get(key);
    if (isFar(haversineKm(from, { lat: s.lat!, lng: s.lng! }))) show({ km: null, min: null, line: null }); // row 186: no road is asked beyond FAR_KM
    else if (hit) show(hit);
    else apiRequest<{ km: number; min: number | null; line: [number, number][] | null }>('POST', '/v1/places/route', { body: { lat: from.lat, lng: from.lng, placeId: s.id }, signal: ac.signal })
      .then((r) => { const v: Road = { km: r?.km ?? null, min: r?.line?.length ? r.min : null, line: r?.line ?? null }; roads.set(key, v, v.km != null); if (!ac.signal.aborted) show(v); })
      .catch(() => { if (ac.signal.aborted) return; const v: Road = { km: null, min: null, line: null }; roads.set(key, v, false); show(v); });
    return () => { ac.abort(); clearTimeout(timer); drawRun++; };
  }, [active, idx, stops, near, hLat, hLng]);

  // the strip names the place the map is showing: it changes with the camera, not when the road is still being asked
  const s = stops.find((p) => p.id === road?.id) ?? stops[idx];
  const at = s ? Math.max(0, stops.indexOf(s)) : 0;
  const st = s ? openState(s, now, lang) : null;
  const dist = (p: KPlace) => {
    if (road?.id === p.id && road.km != null) { const km = kmText(road.km); const k = fill(c.units.km, { km }); return road.min != null ? `${k} · ${fill(nl.min, { n: road.min })}` : k; }
    return !approx && p.distanceKm != null ? fill(c.units.kmAway, { km: isFar(p.distanceKm) ? Math.round(p.distanceKm) : kmText(p.distanceKm) }) : '';
  };
  const mapHref = `${langPrefix(lang)}/map/`;
  const ask = () => { haptic(); setAsking(true); void askPosition().finally(() => setAsking(false)); };
  return (
    <section ref={root} className="nl" aria-label={c.home.nearYou}>
      <div className="nl-head"><b className="nl-q">{c.home.nearYou}</b>
        {pos ? <Link className="nl-pill press" href={mapHref} data-act="near-see-map"><L n="map" />{nl.seeMap}</Link> : null}</div>
      <div className={`nl-map${pos ? '' : ' dim'}`}>
        <div ref={box} className="gl-map-canvas" aria-hidden="true" />
        {pos ? <Link className="nl-tap" href={mapHref} aria-label={nl.mapAria} data-act="near-map" />
          : <div className="nl-invite"><p>{nl.invite}</p>
            <button className="btn primary press" data-act="near-ask" disabled={asking} onClick={ask}><L n="navigation" />{nl.show}</button>
            {why ? <span className="t-small near-ask-why" role="alert">{c.states.near[why]}</span> : null}</div>}
      </div>
      {pos ? <ApproxNote className="nl-note" /> : null}
      {!pos ? null : q.isError ? <Failed compact error={q.error} retry={q.refetch} busy={q.isFetching} />
        : q.isPending ? <div className="nl-strip skel" aria-busy="true"><Sk w={44} h={44} r={12} /><span className="grow"><Sk w="60%" h={14} r={6} /></span></div>
        : !s ? <StateBlock compact icon="map-pin-off" title={c.states.near.empty} body={c.states.near.emptyBody} action={<Link className="btn secondary press" href={`${langPrefix(lang)}/explorer/`}>{c.states.near.seeEgypt}</Link>} />
        : <>
          <Link key={s.id} className="nl-strip press" href={placeHref(s, lang)} data-act="near-place">
            {s.photos[0] ? <img decoding="async" src={s.photos[0].s} alt="" /> : <span className="nl-img" />}
            <span className="grow"><span className="nl-name"><b dir="auto">{s.name}{s.area ? ` · ${s.area}` : ''}</b>{st ? <StatePill st={st} /> : null}</span>
              <span className="t-small nl-road">{dist(s) || ' '}</span></span>
            <L n="chevron-right" />
          </Link>
          <span className="nl-dots" role="img" aria-label={fill(nl.of, { n: at + 1, total: stops.length })}>{stops.map((p, i) => <i key={p.id} className={i === at ? 'on' : ''} />)}</span>
        </>}
    </section>
  );
}
