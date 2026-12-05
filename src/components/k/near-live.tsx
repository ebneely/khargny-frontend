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
import { fill } from '@5argny/core/copy';
import { langPrefix } from '@5argny/core/rules/locale';
import { kmText, haversineKm, isFar } from '@5argny/core/rules';
import { apiRequest } from '@/lib/api/client';
import { normalizePlaceList } from '@/lib/api/normalize-place-list';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { L } from './icons';
import { FrameImg } from './frame-img';
import { placeHref, toK, type KPlace } from './data';
import { openState } from './rules';
import { StatePill } from './place';
import { Failed, Sk, StateBlock } from './states';
import { useK, haptic, reduce } from './KProvider';
import { getRoad } from './directions';
import { boundsOf, fitCamera, snapLine } from './map-math';
import { annotation, centred, createMap, fly, later, loadMapkit, moveAnnotation, routeLayer, type MKMap } from './mapkit';
import { rememberMap } from './map-memory';
import { MAP_ON } from './map-on';
import { usePosition, nearParam, exactPosition, askPosition, useAskFail, useApproxHere, ApproxNote } from './near';
import { HOLD_MS, SETTLE_MS, SWIPE_PAUSE_MS, holdFor, offsetOf, pageAt } from './near-pager';

const CAIRO = { lat: 30.0444, lng: 31.2357 };
/** The tour's camera window: the road's box inside 50 / 22 / 40 / 40 px, at most zoom 15. */
const PAD = { top: 50, bottom: 22, left: 40, right: 40 };

type Road = { km: number | null; min: number | null };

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

const pinEl = () => { const el = document.createElement('div'); el.className = 'map-pin big on'; el.innerHTML = '<i></i><b class="pin-name" dir="auto" aria-hidden="true"></b>'; return el; };
const DRAW_MS = 800;
/** Scrolls the pager to page `i` unless it already rests there. */
const turnPage = (el: HTMLElement, i: number, count: number) => {
  const w = el.clientWidth;
  if (pageAt(el.scrollLeft, w, count) !== i) el.scrollTo({ left: offsetOf(i, w, getComputedStyle(el).direction === 'rtl'), behavior: reduce() ? 'auto' : 'smooth' });
};

export function NearLive() {
  const { c, lang, now } = useK();
  const pos = usePosition();
  const near = nearParam(pos);
  const { q, stops } = useStops();
  const approx = useApproxHere();
  const why = useAskFail();
  const root = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MKMap | null>(null), mkRef = useRef<any>(null), rl = useRef<ReturnType<typeof routeLayer> | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const me = useRef<any>(null), target = useRef<{ a: any; el: HTMLElement } | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [seen, setSeen] = useState(false), [onScreen, setOnScreen] = useState(false), [tabOn, setTabOn] = useState(true);
  const [ready, setReady] = useState(false), [asking, setAsking] = useState(false);
  const [idx, setIdx] = useState(0), [road, setRoad] = useState<(Road & { id: string }) | null>(null);
  // b45 #1: the pager under the map. A swipe holds the auto-advance until `pausedUntil`; `pause` restarts its wait
  const pager = useRef<HTMLDivElement>(null), pausedUntil = useRef(0), settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const user = useRef(false), touching = useRef(false), moved = useRef(false), hovered = useRef(false), focused = useRef(false), atNow = useRef(0);
  // the auto-advance never turns the page under a finger, a mouse pointer or the keyboard focus
  const held = () => touching.current || hovered.current || focused.current;
  const [pause, setPause] = useState(0);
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
  useEffect(() => {
    if (!seen || !box.current) return;
    let alive = true, own: MKMap | null = null;
    (async () => {
      const M = await loadMapkit(lang).catch(() => null);
      if (!M || !alive || !box.current) return;
      own = mapRef.current = createMap(M, box.current, { interactive: false, at: { ...CAIRO, zoom: 11 } });
      mkRef.current = M; rl.current = routeLayer(own, 9);
      setReady(true);
    })();
    return () => { alive = false; setReady(false); me.current = null; target.current = null; rl.current = null; later(own); mapRef.current = null; };
  }, [seen, lang]);

  // the person's dot; with no places to frame yet the camera simply rests on them
  useEffect(() => {
    const m = mapRef.current, M = mkRef.current;
    if (!ready || !m || hLat == null || hLng == null) return;
    const at = { lat: hLat, lng: hLng };
    if (!me.current) { const el = document.createElement('div'); el.className = 'map-me'; el.innerHTML = '<i></i>'; me.current = annotation(M, at, centred(el), undefined, 900); m.addAnnotation(me.current); }
    else moveAnnotation(me.current, at);
    if (!stops.length) fly(m, { ...at, zoom: 13 }, 0);
  }, [ready, hLat, hLng, stops.length]);

  // a new position or list starts the cycle from the nearest place
  useEffect(() => { setIdx(0); setRoad(null); }, [near, stops.length]);

  const active = ready && onScreen && tabOn && !!here && stops.length > 0;
  useEffect(() => {
    const m = mapRef.current, M = mkRef.current, s = stops[idx];
    if (!active || !m || !s || hLat == null || hLng == null) return;
    let timer: ReturnType<typeof setTimeout> | undefined, live = true;
    const from = exactPosition() ?? { lat: hLat, lng: hLng }, to = { lat: s.lat!, lng: s.lng! };
    // the place's dot goes on at once, not after the road answer (owner 2026-12-04: the dots came ~200 ms late)
    if (!target.current) { const el = pinEl(); target.current = { a: annotation(M, to, centred(el)), el }; m.addAnnotation(target.current.a); }
    else moveAnnotation(target.current.a, to);
    const tag = target.current.el.querySelector('.pin-name'); if (tag) tag.textContent = s.name;
    const show = (r: (Road & { line: [number, number][] }) | null) => {
      const line = r?.line.length ? snapLine(r.line, { lat: hLat, lng: hLng }, to) : null; // starts on the person's dot, ends on the place's // row 186: no straight placeholder; far or no road: the camera rests on the place
      if (line) {
        rl.current?.set(line, false, DRAW_MS);
        const c = fitCamera(boundsOf(line), PAD, { w: box.current!.clientWidth, h: box.current!.clientHeight }, 15);
        fly(m, c, 900);
      } else { rl.current?.clear(); fly(m, { ...to, zoom: 13 }, 900); }
      setRoad(r ? { km: r.km, min: r.min, id: s.id } : { km: null, min: null, id: s.id });
      // the timer re-reads the pause when it fires (a touch or a same-page swipe leaves idx alone) and never moves under a finger
      const next = () => { const w = pausedUntil.current - Date.now(); if (w > 0 || held()) timer = setTimeout(next, Math.max(w, SETTLE_MS)); else setIdx((i) => (i + 1) % stops.length); };
      timer = setTimeout(next, holdFor(Date.now(), pausedUntil.current));
    };
    if (isFar(haversineKm(from, to))) show(null); // row 186: no road is asked beyond FAR_KM
    else void getRoad(from, { ...to, id: s.id }, lang, { gone: () => !live }).then((r) => { if (live) show(r); });
    return () => { live = false; clearTimeout(timer); };
  }, [active, idx, stops, near, hLat, hLng, lang]);

  // the strip names the place the map is showing: it changes with the camera, not when the road is still being asked
  const s = stops.find((p) => p.id === road?.id) ?? stops[idx];
  const at = s ? Math.max(0, stops.indexOf(s)) : 0;
  atNow.current = at;

  // the map is hidden (W49): the pager still moves on by itself, like the app's card; it holds off screen, in a hidden tab,
  // under reduced motion, and for 10 s after a swipe (with the map on, the tour's own timer above moves it)
  useEffect(() => {
    if (MAP_ON || !onScreen || !tabOn || stops.length < 2 || reduce()) return;
    // re-read the pause when it fires: a touch that starts just before the hold ends sets no state, so idx must not move under it
    let t: ReturnType<typeof setTimeout>;
    const next = () => { const w = pausedUntil.current - Date.now(); if (w > 0 || held()) t = setTimeout(next, Math.max(w, SETTLE_MS)); else setIdx((i) => (i + 1) % stops.length); };
    t = setTimeout(next, holdFor(Date.now(), pausedUntil.current));
    return () => clearTimeout(t);
  }, [idx, onScreen, tabOn, stops.length, pause]);
  // the auto-advance (or a new list) turns the page; after a swipe the pager already rests there. Never under a finger
  useEffect(() => {
    const el = pager.current; if (el && !touching.current) turnPage(el, at, stops.length);
  }, [at, stops.length]);
  // a settled swipe, a dot or an arrow: another page sets the index the timer would, so the map and its road move only
  // now; any of them holds the auto-advance for 10 s
  const goTo = (page: number) => {
    pausedUntil.current = Date.now() + SWIPE_PAUSE_MS; setPause((n) => n + 1);
    if (page !== atNow.current) { setRoad(null); setIdx(page); }
  };
  // the scroll is read once it rests (no work per frame)
  const settled = () => {
    const el = pager.current; if (!el || touching.current || !user.current) return;
    user.current = false;
    goTo(pageAt(el.scrollLeft, el.clientWidth, stops.length));
  };
  const step = (d: number) => goTo((atNow.current + d + stops.length) % stops.length);
  const onScroll = () => { if (touching.current) moved.current = true; clearTimeout(settle.current); settle.current = setTimeout(settled, SETTLE_MS); };
  useEffect(() => () => clearTimeout(settle.current), []);
  const grab = () => { user.current = true; touching.current = true; moved.current = false; pausedUntil.current = Date.now() + SWIPE_PAUSE_MS; };
  // a tap that never moved the pager: the index may have changed under the finger (its scroll waits for the lift), so the
  // pager catches up to the index instead of the index going back to the page under the finger
  const letGo = () => {
    touching.current = false;
    if (moved.current) return onScroll();
    user.current = false;
    if (pager.current) turnPage(pager.current, atNow.current, stops.length);
  };
  // a mouse over the carousel holds it; on leaving, the place gets a normal hold before the page turns
  const hover = (on: boolean) => (e: React.PointerEvent) => { if (e.pointerType !== 'mouse') return; hovered.current = on; if (!on) pausedUntil.current = Math.max(pausedUntil.current, Date.now() + HOLD_MS); };
  // keyboard focus inside holds it (a click also focuses a dot or arrow, but that holds only like a swipe); 10 s after focus
  // leaves, it moves on again
  const focusOut = (e: React.FocusEvent) => { if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; focused.current = false; pausedUntil.current = Date.now() + SWIPE_PAUSE_MS; };
  const wheel = (e: React.WheelEvent) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { user.current = true; pausedUntil.current = Date.now() + SWIPE_PAUSE_MS; } };
  const dist = (p: KPlace) => {
    if (road?.id === p.id && road.km != null) { const km = kmText(road.km); const k = fill(c.units.km, { km }); return road.min != null ? `${k} · ${fill(nl.min, { n: road.min })}` : k; }
    return !approx && p.distanceKm != null ? fill(c.units.kmAway, { km: isFar(p.distanceKm) ? Math.round(p.distanceKm) : kmText(p.distanceKm) }) : '';
  };
  const mapHref = `${langPrefix(lang)}/map/`;
  // owner 2026-12-04: a tap on the widget opens the Map tab with the shown place picked (card, road, framing), as a pin tap there does
  const handOff = () => { if (s) rememberMap({ picked: s.id, cam: null, q: '', over: null, focus: null }); };
  const ask = () => { haptic(); setAsking(true); void askPosition().finally(() => setAsking(false)); };
  const invite = <div className={`nl-invite${MAP_ON ? '' : ' flat'}`}><p>{nl.invite}</p>
    <button className="btn primary press" data-act="near-ask" disabled={asking} onClick={ask}><L n="navigation" />{nl.show}</button>
    {why ? <span className="t-small near-ask-why" role="alert">{c.states.near[why]}</span> : null}</div>;
  return (
    <section ref={root} className="nl" aria-label={c.home.nearYou}>
      <div className="nl-head"><b className="nl-q">{c.home.nearYou}</b>
        {pos && MAP_ON ? <Link className="nl-pill press" href={mapHref} onClick={handOff} data-act="near-see-map"><L n="map" />{nl.seeMap}</Link> : null}</div>
      {/* W49: with the map hidden there is no canvas (so no MapKit load, no tour) and no way into /map/; the invite stands alone */}
      {!MAP_ON ? (pos ? null : invite) : <div className={`nl-map${pos ? '' : ' dim'}`}>
        <div ref={box} className="gl-map-canvas" aria-hidden="true" />
        {pos ? <Link className="nl-tap" href={mapHref} onClick={handOff} aria-label={nl.mapAria} data-act="near-map" />
          : invite}
      </div>}
      {pos ? <ApproxNote className="nl-note" /> : null}
      {!pos ? null : q.isError ? <Failed compact error={q.error} retry={q.refetch} busy={q.isFetching} />
        : q.isPending ? <div className="nl-strip skel" aria-busy="true"><Sk w={44} h={44} r={12} /><span className="grow"><Sk w="60%" h={14} r={6} /></span></div>
        : !s ? <StateBlock compact icon="map-pin-off" title={c.states.near.empty} body={c.states.near.emptyBody} action={<Link className="btn secondary press" href={`${langPrefix(lang)}/explorer/`}>{c.states.near.seeEgypt}</Link>} />
        : <>
          {/* b45 #1: one place per page, swiped sideways (scroll-snap: the browser moves it on the compositor). APG carousel:
              the region names it, each page is a slide whose label carries its position */}
          <div className="nl-carousel" role="region" aria-roledescription="carousel" aria-label={c.home.nearYou} onPointerEnter={hover(true)} onPointerLeave={hover(false)} onFocus={(e) => { focused.current = (e.target as Element).matches(':focus-visible'); }} onBlur={focusOut}>
          <div ref={pager} className="nl-pager" data-act="near-pager" onScroll={onScroll} onTouchStart={grab} onTouchEnd={letGo} onTouchCancel={letGo} onWheel={wheel}>
            {stops.map((p, i) => { const pst = openState(p, now, lang); return <div key={p.id} className="nl-page" role="group" aria-roledescription="slide" aria-label={fill(nl.slide, { n: i + 1, total: stops.length })} onFocus={() => goTo(i)}>{/* Tab scrolls the pager to the link: the page it shows becomes the index, as a swipe's would */}
              <Link className="nl-strip press" href={placeHref(p, lang)} data-act="near-place" draggable={false}>
              {p.photos[0] ? <FrameImg f={p.photos[0].f} decoding="async" src={p.photos[0].s} alt="" /> : <span className="nl-img" />}
              <span className="grow"><span className="nl-name"><b dir="auto">{p.name}{p.area ? ` · ${p.area}` : ''}</b>{pst ? <StatePill st={pst} /> : null}</span>
                <span className="t-small nl-road">{dist(p) || ' '}</span></span>
              <L n="chevron-right" />
            </Link></div>; })}
          </div>
          {/* the dots are buttons (24 px targets round a 6 px dot); the arrows show only for a mouse (CSS), mirrored in RTL */}
          {stops.length > 1 ? <div className="nl-dots">
            <button type="button" className="nl-arrow" data-act="near-prev" aria-label={nl.prev} onClick={() => step(-1)}><L n="chevron-left" /></button>
            {stops.map((p, i) => <button key={p.id} type="button" className="nl-dot" data-act="near-dot" aria-label={fill(nl.of, { n: i + 1, total: stops.length })} aria-current={i === at ? 'true' : undefined} onClick={() => goTo(i)}><i className={i === at ? 'on' : ''} /></button>)}
            <button type="button" className="nl-arrow" data-act="near-next" aria-label={nl.next} onClick={() => step(1)}><L n="chevron-right" /></button>
          </div> : null}
          </div>
        </>}
    </section>
  );
}
