'use client';
// The full-page map sheet the floating Map pill opens (owner 2026-11-26, round 2). The map fills the whole sheet; the search
// field floats over it at the top, and the page's own location pills (City · Area · Mood, the same LocBar the top bar shows)
// float at the bottom in thumb reach, always on screen and rising with a spring when a pin card opens (rows 45 and 37),
// all on one translucent material. The sheet's choices ARE the page's choices — the loc store and the address — and
// closing it leaves the list with the same selection. Round buttons at the reading-direction end locate, zoom and re-aim north. Every change re-asks the pins with the same params the Explore list uses (useListQuery + q), pages
// of 50 up to 200 pins, and fits the map to them; with nothing chosen it keeps today's behaviour: the nearest 50 to the
// map's centre, re-asked on pan. MapKit JS rides on the map's first build only (see mapkit.ts).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { apiRequest } from '@/lib/api/client';
import { normalizePlaceList } from '@/lib/api/normalize-place-list';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { placeHref, toK, type KPlace } from './data';
import { L } from './icons';
import { LocBar, Results, type MapPick } from './Shell';
import { readF, useListQuery, useCatIds, useLocIds, type F } from './filters';
import { useK, useKS, haptic } from './KProvider';
import { usePosition, posAccuracy, askPosition, askFail, readPosition, KmAway, ApproxNote, exactPosition, useApproxHere } from './near';
import { NearbyMap, type MapApi, type MapPin } from './gl-map';
import { haversineKm, isFar } from '@5argny/core/rules';
import { fill } from '@5argny/core/copy';
import { Go5 } from './place';
import { beginStart, forgetMap, peekStart, rememberMap, recallMap } from './map-memory';
import { getRoad, type Step } from './directions';

/** row 235: the Map tab tapped while on the map: every map surface goes back to its default view */
const RESET = 'map-reset';

/** Row 187: every place the map can show (pages of 50, up to 200): the map clusters them itself, so no per-view asking. */
async function fetchAll(): Promise<unknown[]> {
  const items: unknown[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 4; page++) {
    const raw = await apiRequest<{ meta?: { nextCursor?: string | null } }>('GET', '/v1/places', { params: { limit: 50, cursor } });
    items.push(...normalizePlaceList(raw).items);
    cursor = raw.meta?.nextCursor || undefined;
    if (!cursor) break;
  }
  return items;
}

/** The card leaves along the path it came in by: it stays drawn this long after its pin is let go (web.css .map-card.out). */
const CARD_OUT_MS = 300;

/** One shared pin surface: the map, the small card a pin opens (the distance from the person only, as today), the choice
 *  bar floating at the bottom (it rises with a spring while a card is open) and the map's own buttons. */
function MapArea({ pins, places, here, accuracy, refit, onMove, error, retry, bar, focus, go, onClose, persist }: {
  pins: MapPin[]; places: KPlace[]; here: { lat: number; lng: number } | null; accuracy: number | null;
  refit: boolean; onMove: (centre: { lat: number; lng: number }) => void; error: unknown; retry: () => void; bar: ReactNode;
  /** row 89: open with this place's card up and its road drawn; `go` puts the 5argny! hand-off on the card */
  focus?: string; go?: boolean;
  /** row 199: a focused card (`go`) with this gets an X that clears the focus, so the whole map is free again */
  onClose?: () => void;
  /** the Map page's own map is built once and kept across visits (r72); the place's route sheet builds its own */
  persist?: boolean;
}) {
  const { c, lang } = useK();
  const approx = useApproxHere();
  // MapKit could not load (no keys, no network): the same .map-fail, its Retry builds the map again
  const [attempt, setAttempt] = useState(0), [mapFail, setMapFail] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false), [stepsShown, setStepsShown] = useState(false); // the list outlives its flag while it slides away
  const stepsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openSteps = (on: boolean) => { if (stepsTimer.current) clearTimeout(stepsTimer.current); setStepsOpen(on); if (on) setStepsShown(true); else stepsTimer.current = setTimeout(() => setStepsShown(false), CARD_OUT_MS); };
  useEffect(() => () => { if (stepsTimer.current) clearTimeout(stepsTimer.current); }, []);
  const [picked, setPicked] = useState<string | null>(focus ?? peekStart()?.picked ?? null);
  const [shown, setShown] = useState<string | null>(focus ?? peekStart()?.picked ?? null); // the card being drawn: it outlives `picked` while it slides away
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pick = (id: string | null) => {
    if (leave.current) clearTimeout(leave.current);
    if (!focus) rememberMap({ picked: id }); // a focused place is the sheet's own memory (focus), not a pick
    setPicked(id);
    if (id) setShown(id); else leave.current = setTimeout(() => setShown(null), CARD_OUT_MS);
  };
  useEffect(() => () => { if (leave.current) clearTimeout(leave.current); }, []);
  // the card and the road target outlive a pins refresh that no longer holds the place (a far pick re-centres the list)
  const [kept, setKept] = useState<KPlace | null>(null);
  const found = places.find((p) => p.id === shown);
  if (found && found !== kept) setKept(found);
  const card = found ?? (kept?.id === shown ? kept : undefined);
  // the picked place stays on the map even when the list no longer holds it (row 187)
  const allPins = useMemo(() => (card && card.lat != null && card.lng != null && !pins.some((x) => x.id === card.id) ? [...pins, { id: card.id, lat: card.lat, lng: card.lng, name: card.name }] : pins), [pins, card]);

  const api = useRef<MapApi | null>(null);
  const reset = useRef(() => {}); reset.current = () => { pick(null); api.current?.home(); };
  useEffect(() => { const on = () => reset.current(); addEventListener(RESET, on); return () => removeEventListener(RESET, on); }, []);
  // row 77 + 186: the road to the tapped place, from the person's exact fix (memory only) or the coarse one. Further than
  // FAR_KM in a straight line: no request and no line at all (the camera just goes to the place, the card says "~N km away").
  // Row 249: while the road is on its way the card shows a small loading line (never the error); a miss is asked once more
  // ~1.5 s later (askRoad), and only then does the card say "Road not available" with a Try again pill. A late answer is ignored.
  // keyed by the place and the person's spot only: the camera move it causes refetches the pins and re-renders, and must
  // not ask (and draw) the route again
  const target = (picked && (places.find((x) => x.id === picked) ?? (kept?.id === picked ? kept : undefined))) || undefined;
  const tLat = target?.lat, tLng = target?.lng, hLat = here?.lat, hLng = here?.lng;
  // straight-line km to the picked place when it is further than FAR_KM, else null: such a pick asks for no road and draws no line
  const farKm = useMemo(() => {
    if (hLat == null || hLng == null || tLat == null || tLng == null) return null;
    const d = haversineKm(exactPosition() ?? { lat: hLat, lng: hLng }, { lat: tLat, lng: tLng });
    return isFar(d) ? d : null;
  }, [hLat, hLng, tLat, tLng]);
  const [road, setRoad] = useState<{ id: string; km: number; min: number | null; mode: 'road' | 'off' | 'wait'; steps: Step[] } | null>(null);
  const [again, setAgain] = useState(0), fresh = useRef(false); // the Try again pill: asks the road once more, past the cache
  const lastPick = useRef<string | null>(null);
  useEffect(() => {
    if (lastPick.current !== picked) api.current?.route(null); // never a line of the previous pick, and no straight placeholder while the road is on its way
    lastPick.current = picked;
    if (!picked || hLat == null || hLng == null || tLat == null || tLng == null) return;
    if (farKm != null) { api.current?.route(null); return; }
    const from = exactPosition() ?? { lat: hLat, lng: hLng }, straight = haversineKm(from, { lat: tLat, lng: tLng });
    let live = true;
    // a road already on the card (a refined position re-asks) stays until the new one lands; anything else shows the dots
    setRoad((r) => (r?.id === picked && r.mode === 'road' ? r : { id: picked, km: straight, min: null, mode: 'wait', steps: [] }));
    // Apple's directions first, then our route service with its one retry (directions.ts); a gone pick ends the ask
    void getRoad(from, { lat: tLat, lng: tLng, id: picked }, lang, { fresh: fresh.current, gone: () => !live }).then((r) => {
      fresh.current = false;
      if (!live) return;
      api.current?.route(r?.line ?? null);
      setRoad(r ? { id: picked, km: r.km, min: r.min, mode: 'road', steps: r.steps } : { id: picked, km: straight, min: null, mode: 'off', steps: [] });
    });
    return () => { live = false; };
  }, [picked, hLat, hLng, tLat, tLng, farKm, again, lang]);
  useEffect(() => { setStepsOpen(false); setStepsShown(false); }, [picked]);
  const compass = useRef<HTMLButtonElement>(null);
  const [rotated, setRotated] = useState(false);
  // the angle goes straight to the compass element (no render per frame of a turn); only on/off is state
  const onBearing = useCallback((deg: number) => {
    compass.current?.style.setProperty('--rot', `${-deg}deg`);
    setRotated(Math.abs(deg) > 1);
  }, []);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (noteTimer.current) clearTimeout(noteTimer.current); }, []);
  // row 109: each tap moves to the next view: me; me from further out; with a place picked, the whole route, then the place.
  // A new pick starts the cycle again.
  const step = useRef(0);
  useEffect(() => { step.current = 0; }, [picked]);
  const locate = async () => {
    if (locating) return;
    haptic(); setNote(null);
    const spot = tLat != null && tLng != null ? { lat: tLat, lng: tLng } : null;
    const views = spot ? ['me', 'far', 'route', 'place'] as const : ['me', 'far'] as const;
    const v = views[step.current % views.length];
    step.current += 1;
    if (v === 'route' && api.current?.frameRoute()) return;
    if (v === 'route') step.current += 1; // no line drawn (no position yet): straight to the place
    if ((v === 'route' || v === 'place') && spot) return api.current?.view(spot, 16);
    setLocating(true);
    const ok = await askPosition();
    setLocating(false);
    const at = ok ? readPosition() : null;
    if (at) return api.current?.view(at, v === 'far' ? 12.5 : 15.5);
    const why = askFail();
    if (!why) return;
    setNote(c.states.near[why]);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 5000);
  };
  const m = c.explore.mapCtl;
  // rows 127 + 133: an immersive map on desktop: the map grows to the whole window inside the page (animated, never the
  // browser's or the device's fullscreen), every 5argny piece still on it; Esc or the button leaves. Phones have no button
  const [full, setFull] = useState(false);
  useEffect(() => {
    const host = wrap.current?.closest('.map-sheet') as HTMLElement | null; if (!host) return;
    host.classList.toggle('immersive', full);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    if (full) addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [full]);
  const wrap = useRef<HTMLDivElement>(null);
  const ro = useRef<ResizeObserver | null>(null);
  const cardRef = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect(); ro.current = null;
    if (!el) return;
    const set = () => wrap.current?.style.setProperty('--lift', `${Math.ceil(el.getBoundingClientRect().height) + 12}px`);
    set(); ro.current = new ResizeObserver(set); ro.current.observe(el);
  }, []);
  return (
    <div ref={wrap} className={`map-sheet-map${picked ? ' has-card' : ''}`}>
      <NearbyMap key={attempt} persist={persist} pins={allPins} here={here} accuracy={accuracy} picked={picked} lang={lang} onMove={onMove} refit={refit} onFail={() => setMapFail(true)}
        api={api} onBearing={onBearing} onPick={(id) => { haptic(); pick(id); }} />
      {error || mapFail ? <div className="map-fail" role="alert"><L n="map-pin-off" /><span className="grow">{c.common.failed}</span><button className="btn secondary press" onClick={mapFail ? () => { setMapFail(false); setAttempt((n) => n + 1); } : retry}>{c.states.retry}</button></div> : null}
      <div className="map-notes">
        <ApproxNote className="map-note" />
        {note ? <p className="t-small map-note" role="status"><L n="map-pin-off" />{note}</p> : null}
      </div>
      <div className="map-ctl">
        <button ref={compass} className={`map-compass press${rotated ? ' show' : ''}`} aria-label={m.north} tabIndex={rotated ? 0 : -1} aria-hidden={!rotated} onClick={() => api.current?.resetNorth()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l3.6 8.5H8.4z" fill="var(--accent)" /><path d="M12 20.5L8.4 12h7.2z" fill="currentColor" opacity=".35" /></svg>
        </button>
        <button className="map-locate press" aria-label={m.locate} aria-busy={locating} data-act="map-locate" onClick={() => void locate()}><L n="navigation" /></button>
        <button className="press" aria-label={m.zoomIn} data-act="map-zoom-in" onClick={() => api.current?.zoomBy(1)}><L n="plus" /></button>
        <button className="press" aria-label={m.zoomOut} data-act="map-zoom-out" onClick={() => api.current?.zoomBy(-1)}><L n="minus" /></button>
        <button className="press" aria-label={full ? m.exitFull : m.full} aria-pressed={full} data-act="map-full" onClick={() => { haptic(); setFull((f) => !f); }}><L n={full ? 'minimize-2' : 'maximize-2'} /></button>
      </div>
      {card ? (
        <div ref={cardRef} className={`map-card card${picked ? '' : ' out'}`}>
          <Link className="map-card-main press" href={placeHref(card, lang)}>
            {card.photos[0] ? <img decoding="async" src={card.photos[0].s} alt="" /> : <span className="map-card-img" />}
            <span className="grow"><b dir="auto">{card.name}</b><span className="t-small">{card.area || card.city}</span>
              {/* the card measures from the person, never from the map's centre (row 20, as today) */}
              {card.id === picked && farKm != null ? approx ? null : <span className="map-road"><L n="map-pin" />{fmtRoad({ km: farKm, min: null, mode: 'far' }, lang, c.units.kmAway)}</span>
                : road?.id === card.id && farKm == null && road.mode === 'wait' ? <span className="map-road" role="status"><L n="route" /><span className="road-dots" aria-hidden="true"><i /><i /><i /></span><span className="road-wait">{m.roadWait}</span></span>
                : road?.id === card.id && farKm == null && road.mode === 'off' ? <span className="map-road"><L n="route" />{m.roadOff}
                  <span className="road-retry press" role="button" tabIndex={0} data-act="map-road-retry" onClick={(e) => { e.preventDefault(); e.stopPropagation(); haptic(); fresh.current = true; setAgain((n) => n + 1); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fresh.current = true; setAgain((n) => n + 1); } }}>{c.states.retry}</span></span>
                                : road?.id === card.id && farKm == null ? <span className="map-road"><L n="route" />{fmtRoad(road, lang, c.units.kmAway)}
                  {road.steps.length ? <span className="road-retry press" role="button" tabIndex={0} aria-expanded={stepsOpen} data-act="map-steps" onClick={(e) => { e.preventDefault(); e.stopPropagation(); haptic(); openSteps(!stepsOpen); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openSteps(!stepsOpen); } }}>{lang === 'ar' ? 'الخطوات' : 'Steps'}</span> : null}</span>
                : !approx && here && card.lat != null && card.lng != null ? <KmAway p={{ ...card, distanceKm: haversineKm(here, { lat: card.lat, lng: card.lng }) }} /> : null}</span>
            <L n="chevron-right" />
          </Link>
          {/* row 93: every pin's card hands off with 5argny!, as the place's own route sheet does; the map keeps its X */}
          <Go5 p={card} small />
          {go && !onClose ? null : <button className="icon-btn press" aria-label={c.common.close} data-act="map-card-close" onClick={() => (onClose ? onClose() : pick(null))}><L n="x" /></button>}
        </div>
      ) : null}
      {stepsShown && road && road.id === card?.id && road.steps.length ? (
        <div className={`map-steps card${stepsOpen ? '' : ' out'}`} role="dialog" aria-label={lang === 'ar' ? 'الخطوات' : 'Steps'}>
          <div className="map-steps-head"><b>{lang === 'ar' ? 'الخطوات' : 'Steps'}</b><button className="icon-btn press" aria-label={c.common.close} data-act="map-steps-close" onClick={() => openSteps(false)}><L n="x" /></button></div>
          <ol>{road.steps.map((st, i) => <li key={i} className={i < 8 ? 'in' : undefined} style={{ '--i': i } as CSSProperties}><span dir="auto">{st.text}</span>{st.m >= 1 ? <small>{fmtStepDistance(st.m, lang)}</small> : null}</li>)}</ol>
        </div>
      ) : null}
      <div className="map-bottom">{bar}</div>
    </div>
  );
}

/** A step's distance: metres under a kilometre, else km with one decimal (Western digits in both languages). */
function fmtStepDistance(m: number, lang: 'en' | 'ar') {
  const n = m < 1000 ? Math.round(m / 10) * 10 || Math.round(m) : (m / 1000).toFixed(1).replace(/.0$/, '');
  return lang === 'ar' ? `${n} ${m < 1000 ? 'م' : 'كم'}` : `${n} ${m < 1000 ? 'm' : 'km'}`;
}

/** The road's length and time, as the card says it: "4.6 km · 6 min by road" (no minutes for a straight line). */
function fmtRoad(r: { km: number; min: number | null; mode: 'road' | 'far' | 'off' | 'wait' }, lang: 'en' | 'ar', away: string) {
  // far: the straight line, rounded ("~142 km away"); a failed road has its own line on the card (row 249)
  if (r.mode !== 'road') return fill(away, { km: Math.round(r.km) });
  const km = r.km < 10 ? r.km.toFixed(1) : String(Math.round(r.km));
  if (lang === 'ar') return r.min != null ? `${km} كم · ${r.min} دقيقة بالعربية` : `${km} كم`;
  return r.min != null ? `${km} km · ${r.min} min by road` : `${km} km`;
}

/** Row 89 (owner, /apple-design): a place's "Open in Maps" opens OUR map on that place: the person's position is asked
 *  here (their own tap), the road is drawn to the place with its km and minutes, and the card holds 5argny!, the hand-off
 *  to Google or Apple Maps, once the route has been seen. */
export function PlaceRouteSheet({ p, onClose }: { p: KPlace; onClose?: () => void }) {
  const pos = usePosition();
  const asked = useRef(false);
  useEffect(() => { if (!pos && !asked.current) { asked.current = true; void askPosition(); } }, [pos]);
  const pins: MapPin[] = useMemo(() => (p.lat != null && p.lng != null ? [{ id: p.id, lat: p.lat, lng: p.lng, name: p.name }] : []), [p]);
  const places = useMemo(() => [p], [p]);
  const noop = useCallback(() => {}, []);
  return <MapArea pins={pins} places={places} here={pos ? { lat: pos.lat, lng: pos.lng } : null} accuracy={posAccuracy(pos)}
    refit onMove={noop} error={null} retry={noop} bar={null} focus={p.id} go onClose={onClose} />;
}

/** Nothing chosen: every place on the map, clustered into orange areas that split into dots as the person zooms in (row 187). */
function MapNear({ bar }: { bar: ReactNode }) {
  const { lang } = useK();
  const pos = usePosition();
  // opening the map is the person's own choice, so this is where the position is asked for (never on load)
  const asked = useRef(false);
  useEffect(() => {
    if (pos || asked.current) return;
    asked.current = true;
    void askPosition();
  }, [pos]);
  const q = useQuery({ queryKey: ['map', 'places', 'all'], staleTime: 5 * 60_000, queryFn: fetchAll });
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const places = useMemo(() => (q.data ?? []).map((r) => toK(r as never, { cities, categories }, lang)), [q.data, cities, categories, lang]);
  const pins: MapPin[] = useMemo(() => places.filter((p) => p.lat != null && p.lng != null).map((p) => ({ id: p.id, lat: p.lat!, lng: p.lng!, name: p.name })), [places]);
  const noop = useCallback(() => {}, []);
  return <MapArea pins={pins} places={places} here={pos ? { lat: pos.lat, lng: pos.lng } : null} accuracy={posAccuracy(pos)}
    refit={false} onMove={noop} error={q.isError ? q.error : null} retry={() => void q.refetch()} bar={bar} persist />;
}

/** Something chosen (city, area, mood or a search): the same places the Explore list shows, up to 200 pins, framed to fit. */
function MapChosen({ f, q: word, bar }: { f: F; q: string; bar: ReactNode }) {
  const { lang } = useK();
  const pos = usePosition();
  const Lq = useListQuery(f);
  const cats = useCatIds(f);
  const { cityId } = useLocIds();
  const list = useQuery({
    // pages of 50 up to 200 pins: the same params the Explore list asks (useListQuery) plus the search's q
    queryKey: ['map', 'chosen', ...Lq.key, word, lang] as const, enabled: Lq.ready && !Lq.none, staleTime: 60_000,
    placeholderData: (prev) => prev, // a change keeps the old pins on the map until the new answer lands
    queryFn: async () => {
      if (word) {
        // the search route, as Explore's list asks it, pages of 50 by skip
        const catIds = (f.intent || f.cat) && cats.length ? cats.map((x) => x.id).join(',') : undefined;
        const items: unknown[] = [];
        for (let skip = 0; skip < 200; skip += 50) {
          const raw = normalizePlaceList(await apiRequest<unknown>('GET', '/v1/search/places', { params: { q: word, skip, limit: 50, cityId: cityId ?? undefined, categoryIds: catIds, platform: 'web', locale: lang }, headers: { 'Accept-Language': lang } }));
          items.push(...raw.items);
          if (raw.items.length < 50) break;
        }
        return items;
      }
      // the list route: one cursor, the server's order (row 215: the route takes categoryIds, an activity is one list)
      const cursors: Record<string, string | null> = { all: '' };
      const items: unknown[] = [];
      for (let round = 0; round < 4 && items.length < 200; round++) {
        const open = Object.entries(cursors).filter(([, cur]) => cur !== null);
        if (!open.length) break;
        const answers = await Promise.all(open.map(async ([id, cur]) => {
          const raw = await apiRequest<{ meta?: { nextCursor?: string | null } }>('GET', '/v1/places', { params: { ...Lq.params, ...Lq.catParam, cursor: cur || undefined, limit: 50 } });
          return [id, raw.meta?.nextCursor || null, normalizePlaceList(raw).items] as const;
        }));
        for (const [id, next, page] of answers) { cursors[id] = next; items.push(...page); }
      }
      return items.slice(0, 200);
    },
  });
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const places = useMemo(() => (list.data ?? []).map((r) => toK(r as never, { cities, categories }, lang)).filter((p) => p.photos.length), [list.data, cities, categories, lang]);
  const pins: MapPin[] = useMemo(() => places.filter((p) => p.lat != null && p.lng != null).map((p) => ({ id: p.id, lat: p.lat!, lng: p.lng!, name: p.name })), [places]);
  return <MapArea pins={pins} places={places} here={pos ? { lat: pos.lat, lng: pos.lng } : null} accuracy={posAccuracy(pos)}
    refit onMove={() => { /* a chosen list is never re-asked by a pan (row 20) */ }} error={list.isError ? list.error : null} retry={() => void list.refetch()} bar={bar} persist />;
}

/**
 * The map sheet's body. The search word is the sheet's own: typing filters the pins, exactly as the top search filters
 * the page; on Explore it also takes the address when the sheet closes, so the list underneath shows the same search.
 * The three pills under it are the page's own choices (the loc store and the address), stacked over this sheet.
 */
export function MapSheet() {
  const { c, setLoc } = useK();
  const loc = useKS((s) => s.loc), tab = useKS((s) => s.tab);
  const sp = useSearchParams();
  // row 94: a suggestion picked on the map narrows the map (an intent or a list address), never the page under it
  // row 235: arriving again starts from the memory (camera, pick, search, focus); read once, a deep link with its own ?q= wins
  const [start] = useState(() => { const m = recallMap(typeof location === 'undefined' ? '' : location.search); beginStart(m); return m; });
  const [over, setOver] = useState<URLSearchParams | null>(() => (start?.over ? new URLSearchParams(start.over) : null));
  const f = readF(over ?? sp);
  const [focus, setFocus] = useState<KPlace | null>(start?.focus ?? null);
  const [open, setOpen] = useState(false);
  // row 199: the Map tab's own tap (here or arriving) is a fresh map: no focus, no pick, the map's default filters. Arriving mounts fresh already;
  // a tap on a /map link while here has no navigation to remount, so it is caught at the document and the body is keyed anew.
  const [epoch, setEpoch] = useState(0);
  const fresh = () => { forgetMap(); setFocus(null); setOver(new URLSearchParams()); setQ(''); setWord(''); setOpen(false); dispatchEvent(new Event(RESET)); };
  const again = useRef(fresh); again.current = fresh;
  useEffect(() => {
    const on = (e: MouseEvent) => { const a = (e.target as Element | null)?.closest?.('a[href]'); if (a && !a.closest('.map-sug') && /\/map\/?$/.test(new URL((a as HTMLAnchorElement).href).pathname)) again.current(); };
    document.addEventListener('click', on, true); return () => document.removeEventListener('click', on, true);
  }, []);
  // the page's own search word opens the sheet already applied (?q=), so the sheet shows the pins the list shows
  const [q, setQ] = useState(() => start ? start.q : (sp.get('q') || '').trim());
  const [word, setWord] = useState(() => start ? start.q.trim() : (sp.get('q') || '').trim());
  useEffect(() => { rememberMap({ q, over: over ? over.toString() : null, focus }); }, [q, over, focus]);
  // the ask follows the typing a beat later, so every keystroke does not re-ask the pins
  useEffect(() => { const t = setTimeout(() => setWord(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  // closing returns to the list with the same search too: on Explore the sheet's word takes the address when it closes
  const last = useRef(q);
  useEffect(() => { last.current = q; }, [q]);
  useEffect(() => () => {
    if (tab !== 'explore') return;
    const n = new URLSearchParams(location.search), w = last.current.trim();
    if (w) n.set('q', w); else n.delete('q');
    history.replaceState(null, '', `${location.pathname}${n.toString() ? '?' + n : ''}`);
  }, [tab]);
  const bar = <LocBar withFilters={tab === 'explore'} inMap />;
  const chosen = !!(loc.city || loc.area || f.intent || f.cat || word);
  // the top bar's own suggestions (places, areas, intents), restricted to the map: a place shows its road, km and 5argny!;
  // an area or an intent shows its pins; "see everything" shows the search's pins
  const pick = (x: MapPick) => {
    haptic(); setOpen(false); (document.activeElement as HTMLElement | null)?.blur();
    if (x.place) { setFocus(x.place); return; }
    setFocus(null);
    if (x.area) { setLoc({ city: x.area.city, area: x.area.key }); setQ(''); setWord(''); return; }
    if (x.href) { const u = new URL(x.href, location.origin); const w = (u.searchParams.get('q') || '').trim(); u.searchParams.delete('q'); setOver(u.searchParams); setQ(w); setWord(w); }
  };
  const showSug = open && q.trim().length > 0 && !focus;
  return (
    <div className="map-sheet">
      {focus ? <PlaceRouteSheet key={focus.id} p={focus} onClose={() => { setFocus(null); setQ(''); setWord(''); setEpoch((e) => e + 1); }} /> : chosen ? <MapChosen key={epoch} f={f} q={word} bar={bar} /> : <MapNear key={epoch} bar={bar} />}
      <label className="search map-sheet-q"><L n="search" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); if (focus) setFocus(null); }}
        onFocus={() => setOpen(true)} placeholder={c.search.placeholder} aria-label={c.search.placeholder} autoComplete="off" enterKeyHint="search"
        onKeyDown={(e) => { if (e.key === 'Enter') { setOpen(false); (e.target as HTMLInputElement).blur(); } }} /></label>
      {showSug ? <div className="map-sug" role="listbox" data-in-map><Results q={q} onGo={() => setOpen(false)} onPick={pick} /></div> : null}
    </div>
  );
}
