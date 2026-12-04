'use client';
// A place, from proto/app.js PlaceContent(): one body for the phone sheet and the page; the page adds the back pin,
// the side column (5argny!/Call, On 5argny, Earned) on desktop and the action bar on a phone.
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { langPrefix } from '@5argny/core/rules/locale';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { animate } from 'motion';
import { amenityIcons, amenityIconFallback } from '@5argny/core/icons';
import { fill } from '@5argny/core/copy';
import { usePlace, useSimilarPlaces, usePlaceEvents, usePlacePastEvents } from '@/lib/api/hooks/use-places';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useGoes } from '@/lib/place-go';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { priceBandLabel } from '@/lib/price-bands';
import { L, Ic } from './icons';
import { Btn, IconBtn, Group, Tag } from './bits';
import { t12, k, hypePath } from './rules';
import { toK, placeHref, type KPlace, type KStats } from './data';
import type { PlaceEvent } from '@/lib/api/types';
import { PosterVideo } from '@/components/media/PosterVideo';
import { normalizeVideo } from '@/lib/video';
import { Carousel, Meta, OpenPiece, Actions, Go5, Tile, placeStatsQuery, badgeIcon, useBadgeLabel, useShare, bumpView, useMyViews } from './place';
import { PlaceMenu } from './place-menu';
import { useQuery } from '@tanstack/react-query';
import { useIntersectionObserver } from '@/hooks/useIntersectionObserver';
import { Shell, putOpened } from './Shell';
import { withBrand, HomeView, type HomeData } from './home';
import { failKind, kmText, countdownText, eventPhase, eventPrice, eventWhen, haversineKm, isFar, time12 } from '@5argny/core/rules';
import { Failed, Sk, StateBlock, useReveal } from './states';
import { useK, useKS, spring, desk, reduce, haptic } from './KProvider';
import { PlaceMoreBody } from './collections';
import { useOpenCorrection } from './settings';
import { usePosition } from './near';
import { useRoadKm } from './road';
import { MAP_ON } from './map-on';
import { openMapsHref } from './maps-href';
import { useOpenGetApp } from './getapp';
import { RsvpToggle, useOpenKhargnyId } from './account';
import { offerUntil, offerValue, type PlaceOffer } from './offers';
import { apiRequest } from '@/lib/api/client';

// The place's own map, loaded when the place is drawn and never in the page's first load (the same rule as Explore's map).
const PlaceMapCard = dynamic(() => import('./gl-map').then((m) => m.PlaceMapCard), { ssr: false });
/** The map library (about 800 KB) is fetched only when its box nears the screen; the empty box keeps the same size, so
 *  nothing moves when the map arrives. */
function LazyPlaceMap(props: { lat: number; lng: number; name: string; address: string | null; lang: 'en' | 'ar'; onOpen?: (origin: { x: number; y: number }) => void }) {
  const slot = useRef<HTMLDivElement>(null);
  const { hasIntersected } = useIntersectionObserver(slot as React.RefObject<Element>, { rootMargin: '200px' });
  return hasIntersected ? <PlaceMapCard {...props} /> : <div ref={slot} className="place-map" aria-hidden="true" />;
}

const googleHref = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
const noSub = () => () => {};
/** W49 (owner 2026-12-04): the map card while the map is hidden on the web. No map and no gl-map import: the address, how
 *  far the person is (only when their position is already known, never asked here), Open in Maps, and the app for the map. */
function PlaceWhere({ p }: { p: KPlace & { lat: number; lng: number } }) {
  const { c, lang } = useK();
  const here = usePosition();
  const openGetApp = useOpenGetApp();
  // the server and the first client render link to Google Maps; the phone's own maps app once the browser is known
  const href = useSyncExternalStore(noSub, () => openMapsHref(p, p.name), () => googleHref(p.lat, p.lng));
  const km = here ? haversineKm(here, p) : null;
  return <section className="place-map place-where" aria-label={p.address ?? p.name}>
    <div className="place-where-at">
      <span className="grow">
        {p.address ? <span className="place-where-line" dir="auto"><L n="map-pin" /><span>{p.address}</span></span> : null}
        {km != null ? <span className="place-where-line"><L n="route" /><span>{fill(c.units.kmAway, { km: isFar(km) ? Math.round(km) : kmText(km) })}</span></span> : null}
      </span>
      <a className="btn secondary press" href={href} target="_blank" rel="noopener noreferrer" data-act="open-maps">{lang === 'ar' ? 'افتح في الخرايط' : 'Open in Maps'}</a>
    </div>
    <div className="place-where-app">
      <p className="t-small grow">{c.place.mapInApp}</p>
      <Btn label={c.sidebar.getTheApp} act="place-get-app" onClick={() => { haptic(); openGetApp(); }} />
    </div>
  </section>;
}

// row 124: what a ride app's destination search finds: the full name, then area and city ("Holm Cafe, Zamalek, Cairo")
const rideText = (p: KPlace) => [p.name, p.area, p.city].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');

export function useKPlace(slug: string) { return useKPlaceQ(slug).p; }
/** The place and its query, for the screens that draw its loading and failed states. */
export function useKPlaceQ(slug: string) {
  const { lang } = useK();
  const q = usePlace(slug);
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  return { p: q.data ? toK(q.data as never, { cities, categories }, lang) : null, q };
}

/** The place's skeleton: its photo, name, category and area, opening pill and actions, in the place's own markup. */
export function PlaceSkel() {
  const { c } = useK();
  // the gesture hint keeps its room (unseen), so the name and the bubbles wrap where the place's own do
  return <div className="skel" aria-hidden="true">
    <div className="place-media"><Sk style={{ position: 'absolute', inset: 0, borderRadius: 0 }} /></div>
    <div className="place-head"><span className="gesture-hint" style={{ visibility: 'hidden' }}><span>{c.place.loveHint}</span><span>{c.place.shareHint}</span></span><div className="t-display"><span className="sk">Place name here</span></div>
      <p style={{ marginTop: 6 }}><span className="meta"><span className="cat-bubble sk">Hotels & Resorts</span><span className="cat-bubble sk">Area name here</span></span></p>
      <div className="open-tl"><span className="live-pill sk">Open now</span></div></div>
    <div className="place-tools">{(['heart', 'saved', 'share'] as const).map((n) => <span key={n} className="icon-btn act-btn sk"><Ic n={n} /><span className="n">00</span></span>)}<span className="act-views sk"><Ic n="eye" /><span className="n">0.0k</span></span><span className="grow" /><span className="icon-btn sk" /></div>
  </div>;
}
/** A place that did not load: gone (with a way on), or what failed with Try again. */
function PlaceFailed({ error, retry, busy }: { error: unknown; retry: () => unknown; busy: boolean }) {
  const { c, lang, go } = useK();
  if (failKind(error) === 'gone') return <div style={{ paddingTop: 16 }}><StateBlock icon="map-pin-off" title={c.states.placeGone} body={c.states.placeGoneBody} action={<Btn label={c.common.findPlaces} kind="primary" act="go-explore" onClick={() => go(`${langPrefix(lang)}/explorer/`)} />} /></div>;
  return <div style={{ paddingTop: 16 }}><Failed error={error} retry={retry} busy={busy} /></div>;
}

/** The hype line: one smooth curve of daily views, dated, with the busiest day and today marked; slide over it to read any day. */
function HypeLine({ days }: { days: number[] }) {
  const { c, now, lang } = useK();
  const loc = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'; // Arabic dates, western digits
  const fillId = useId().replace(/:/g, '');
  const W = 300, H = 70, n = days.length;
  const { d, pt, max } = hypePath(days, W, H);
  const dayOf = (i: number) => { const x = new Date(now.date); x.setDate(x.getDate() - (n - 1 - i)); return x; };
  const fmt = (x: Date) => x.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' });
  const peak = days.lastIndexOf(max), last = pt[n - 1], top = pt[peak]; // a tie goes to the most recent day
  const wk = days.slice(-7).reduce((a, b) => a + b, 0), prev = days.slice(-14, -7).reduce((a, b) => a + b, 0), g = prev ? (wk - prev) / prev : 0;
  const pct = (q: number[]) => ({ left: `${(q[0] / W) * 100}%`, top: `${(q[1] / H) * 100}%` });
  const [cur, setCur] = useState<number | null>(null);
  const read = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setCur(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))))); };
  const cx = cur == null ? 0 : (pt[cur][0] / W) * 100;
  const say = Math.abs(g) < 0.03 ? c.overview.steady : g > 0 ? fill(c.overview.busier, { pct: Math.round(g * 100) }) : fill(c.overview.quieter, { pct: Math.round(-g * 100) });
  return (
    <div className="hype">
      <p className="hype-say"><L n={g >= 0 ? 'trending-up' : 'trending-down'} /><b className={g >= 0 ? 'up' : 'down'}>{say}</b> {c.overview.thanLastWeek}</p>
      <div className="hype-plot" data-w={W} role="img" aria-label={fill(c.overview.aria, { day: fmt(dayOf(peak)), n: max })}
        onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} read(e); }} onPointerMove={read} onPointerLeave={() => setCur(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"><defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity=".2" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
          <path className="hype-area" d={`${d} L${last[0]},${H} L${pt[0][0]},${H} Z`} fill={`url(#${fillId})`} /><path className="hype-line" d={d} pathLength={1} /></svg>
        <i className="hype-dot peak" style={pct(top)} /><span className="hype-tag" style={{ left: `clamp(40px, ${(top[0] / W) * 100}%, calc(100% - 40px))`, top: `${(top[1] / H) * 100}%` }}><L n="flame" />{c.overview.busiest}</span><i className="hype-dot now" style={pct(last)} />
        <i className="hype-guide" hidden={cur == null} style={{ left: cx + '%' }} /><i className="hype-dot hype-cur" hidden={cur == null} style={cur == null ? undefined : pct(pt[cur])} />
        <span className="hype-tip" hidden={cur == null} style={{ left: `clamp(40px, ${cx}%, calc(100% - 40px))` }}>{cur == null ? null : <><b>{fill(c.overview.tip, { n: days[cur] })}</b> {cur === n - 1 ? c.days.today : fmt(dayOf(cur))}</>}</span></div>
      <div className="hype-ticks t-micro">{[n - 22, n - 15, n - 8].map((i) => <span key={i} style={{ left: `${(pt[i][0] / W) * 100}%` }}>{dayOf(i).toLocaleDateString(loc, { day: 'numeric', month: 'short' })}</span>)}<span style={{ left: `${(last[0] / W) * 100}%` }}>{c.days.today}</span></div>
      <p className="hype-help t-micro"><L n="hand" />{fill(c.overview.help, { day: fmt(dayOf(peak)), n: max })}</p>
    </div>
  );
}

/** On 5argny: views in the last 30 days, the hype line, then 30 days against all time. Needs the stats route. */
function Overview({ s, id }: { s: KStats; id: string }) {
  const { c } = useK();
  const mine = useMyViews(id); // this session's own view, as the counts show it
  const goAll = useGoes(id, s.all?.goes);
  if (!s.d30 || !s.all) return null;
  const goExtra = (goAll ?? s.all.goes) - s.all.goes; // this device's 5argny! taps the server has not counted yet
  const row = (icon: 'eye' | 'heart' | 'saved' | 'share' | 'go', l: string, a: number, b: number) => <div className="row"><span className="grow"><Ic n={icon} /> {l}</span><b style={{ minWidth: 64, textAlign: 'end' }}>{k(a)}</b><span className="t-small" style={{ minWidth: 64, textAlign: 'end' }}>{k(b)}</span></div>;
  return (
    <section className="group" aria-label={fill(c.overview.title, { brand: c.brand })}><div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}><h2 className="group-title" style={{ margin: 0 }}>{withBrand(c.overview.title)}</h2></div>
      <p style={{ margin: '8px 0 2px' }}><b style={{ font: '900 24px/1 var(--display)' }}>{k(s.d30.views + mine)}</b> <span className="t-small">{c.overview.viewed}</span></p>{s.d30.days?.length === 30 ? <HypeLine days={s.d30.days} /> : null}
      <div className="row t-micro"><span className="grow" /><span style={{ minWidth: 64, textAlign: 'end' }}>{c.overview.days30}</span><span style={{ minWidth: 64, textAlign: 'end' }}>{c.overview.allTime}</span></div>
      {row('eye', c.overview.rows.views, s.d30.views + mine, s.all.views + mine)}{row('heart', c.overview.rows.likes, s.d30.likes, s.all.likes)}{row('saved', c.overview.rows.saves, s.d30.saves, s.all.saves)}{row('share', c.overview.rows.shares, s.d30.shares, s.all.shares)}{row('go', c.overview.rows.go, s.d30.goes + goExtra, s.all.goes + goExtra)}</section>
  );
}

// while the stats load, an invisible On 5argny of the same shape holds its place, so the page below never jumps
const ZERO = { views: 0, likes: 0, saves: 0, shares: 0, goes: 0 };
const HOLD: KStats = { d30: { ...ZERO, days: Array(30).fill(0) }, all: ZERO };
function OverviewSlot({ id }: { id: string }) {
  const q = useQuery(placeStatsQuery(id));
  const reveal = useReveal(q.isPending);
  // loading: On 5argny itself with zeros, drawn as its skeleton (web.css .ov-skel), so the page below never jumps
  if (q.isPending) return <div className="skel ov-skel" aria-hidden="true"><Overview s={HOLD} id={id} /></div>;
  if (q.isError) return <Failed compact error={q.error} retry={q.refetch} busy={q.isFetching} />;
  return q.data ? <div className={reveal}><Overview s={q.data} id={id} /></div> : null;
}

function Badges({ p }: { p: KPlace }) {
  const { c } = useK();
  const label = useBadgeLabel();
  if (!p.badges.length) return null;
  return <section className="group" aria-label={fill(c.home.earned, { brand: c.brand })}><h2 className="group-title"><L n="award" /> {withBrand(c.home.earned)}</h2>{p.badges.map((b, i) => <div key={b.key + i} className="badge-row"><span className="badge-ic"><L n={badgeIcon(b)} /></span><span className="grow"><b>{label(b)}</b><span className="t-small">{(c.badges.meaning as Record<string, string>)[b.key] || ''}</span></span></div>)}</section>;
}

// amenities: an icon grid with the dashboard's own icons; first 8, then the rest in a bottom sheet
function Amenities({ p, all }: { p: KPlace; all?: boolean }) {
  const { c, openSheet } = useK();
  const list = all ? p.amen : p.amen.slice(0, 8);
  return <><div className="amen-grid">{list.map((a) => <div key={a} className="amen-item"><span className="amen-ic"><L n={amenityIcons[a] || amenityIconFallback} /></span><span>{a}</span></div>)}</div>
    {!all && p.amen.length > 8 ? <div style={{ marginTop: 10 }}><Btn label={fill(c.common.showAll, { n: p.amen.length })} act="amen-all" onClick={() => openSheet(c.place.amenities, <Amenities p={p} all />)} /></div> : null}</>;
}

function Similar({ p }: { p: KPlace }) {
  const { c, lang, setLoc, go, dismissAll } = useK(); // row 68: See all closes the sheet first, then lands on Explore with the place's city and category
  const { data = [], isError, error, refetch, isFetching } = useSimilarPlaces(p);
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const here = usePosition(); // the list route carries no distance without near=: from the person's position when known (never asked here), as on the other cards
  const list = data.filter((x) => x.id !== p.id).slice(0, 8).map((x) => toK(x as never, { cities, categories }, lang)).map((x) => here && x.distanceKm == null && x.lat != null && x.lng != null ? { ...x, distanceKm: haversineKm(here, { lat: x.lat, lng: x.lng }) } : x);
  if (isError) return <section className="rail"><div className="rail-head"><h2 className="t-head">{c.place.similar}</h2></div><Failed compact error={error} retry={refetch} busy={isFetching} /></section>;
  if (!list.length) return null;
  return <section className="rail"><div className="rail-head"><h2 className="t-head">{c.place.similar}</h2><button className="btn plain press" data-act="similar-all" onClick={() => { haptic(); const cat = categories.find((x) => String(x.id) === p.catId); dismissAll(() => { setLoc({ city: p.citySlug, area: null }); go(`${langPrefix(lang)}/explorer/${cat ? `?cat=${encodeURIComponent(cat.nameEn || cat.nameAr || '')}` : ''}`); }); }}>{c.common.seeAll}</button></div><div className="rail-row">{list.map((x, i) => <Tile key={x.id} p={x} surface="similar" position={i + 1} />)}</div></section>;
}

/** "Fri 5 Dec · 8:00 pm – 11:00 pm" in Cairo time, Western digits, both days when it runs past midnight — the app's
 *  lib/place/events.ts formatEventRange, mirrored here (the web has no place-manager lib). */
function eventRange(startsAt: string, endsAt: string, l: 'en' | 'ar'): string {
  const locale = l === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn';
  const day = new Intl.DateTimeFormat(locale, { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short' });
  const s = new Date(startsAt), e = new Date(endsAt);
  const sd = day.format(s), ed = day.format(e);
  return ed === sd ? `${sd} · ${time12(s)} – ${time12(e)}` : `${sd} · ${time12(s)} – ${ed} · ${time12(e)}`; // "8:00 PM" in both languages (row 7)
}

/** The countdown line in the event's sheet (row 10): Starts in / Ends in with a small green chip while live, or Was
 *  on when it ended. Each new text cross-fades in (.ev-count, off under prefers-reduced-motion) and the digits are
 *  tabular, so the line never widens and narrows on a tick. */
function EventCountdown({ e }: { e: PlaceEvent }) {
  const { c, lang, now } = useK();
  const [at, setAt] = useState(now.at);
  const { phase, ms } = eventPhase(e.startsAt, e.endsAt, at);
  const rate = phase !== 'ended' && ms < 3_600_000 ? 1000 : 60_000;
  useEffect(() => {
    const iv = setInterval(() => setAt(Date.now()), rate);
    return () => clearInterval(iv);
  }, [rate]);
  const day = eventWhen(e.startsAt, lang, now.at).split(' · ')[0];
  const text = phase === 'ended' ? fill(c.place.wasOn, { date: day })
    : fill(phase === 'live' ? c.place.endsIn : c.place.startsIn, { t: countdownText(ms, lang) });
  return <span className="event-count" style={phase === 'ended' ? { color: 'var(--ink2)' } : undefined}>
    {phase === 'live' ? <span className="ev-live">{c.place.liveNow}</span> : null}
    <span key={text} className="ev-count">{text}</span>
  </span>;
}

/** The event's details, in the sheet a row opens (row 10): the cover full width (or the calendar tile), the full Cairo
 *  range, the live countdown, the whole description, the price and the booking action — none once it ended. */
function EventSheet({ e }: { e: PlaceEvent }) {
  const { c, lang, now } = useK();
  const title = (lang === 'en' && e.titleEn) || e.titleAr;
  const price = e.price == null ? c.place.free : fill(c.units.egp, { n: eventPrice(e.price) });
  const phone = (e.bookingPhone || '').replace(/\s+/g, '');
  const ended = eventPhase(e.startsAt, e.endsAt, now.at).phase === 'ended';
  const video = normalizeVideo(e.video);
  return <div className="event-sheet">
    {video ? <PosterVideo video={video} label={title} closeLabel={c.common.close} className="event-cover" /> /* row 8: the event's own video, as the app plays it */
      // eslint-disable-next-line @next/next/no-img-element -- covers come from the storage CDN at their own size
      : e.imageUrl ? <img className="event-cover" decoding="async" src={e.imageUrl} alt="" /> : <span className="event-cover event-cover-empty"><L n="calendar" /></span>}
    <b className="event-sheet-title">{title}</b>
    <span className="event-sheet-when">{eventRange(e.startsAt, e.endsAt, lang)}</span>
    <EventCountdown e={e} />
    {e.description ? <p className="event-sheet-desc">{e.description}</p> : null}
    <div className="event-sheet-side"><Tag label={price} />{!ended ? (e.bookingUrl ? <Btn label={c.place.book} act="event-book" onClick={(ev) => { ev.stopPropagation(); window.open(e.bookingUrl!, '_blank', 'noopener'); }} />
      : phone ? <a className="btn secondary press" data-act="event-call" href={`tel:${phone}`} onClick={(ev) => ev.stopPropagation()}><Ic n="phone" />{c.place.callToBook}</a> : null) : null}</div>
    {!ended ? <div className="event-sheet-side"><RsvpToggle eventId={e.id} /></div> : null}
  </div>;
}

/** One event: its cover holds a fixed 56 px square (nothing moves when it loads), its name, the when-line in Cairo
 *  time, the price chip and one booking action — Book in a new tab, Call to book, or none. Tapping the row opens the
 *  event's details (row 10); one that ended stays as history: dimmed, dated "Was on …", without a booking action. */
function EventRow({ e }: { e: PlaceEvent }) {
  const { c, lang, now, openSheet } = useK();
  const title = (lang === 'en' && e.titleEn) || e.titleAr;
  const price = e.price == null ? c.place.free : fill(c.units.egp, { n: eventPrice(e.price) });
  const when = eventWhen(e.startsAt, lang, now.at);
  const ended = eventPhase(e.startsAt, e.endsAt, now.at).phase === 'ended';
  const open = () => openSheet(c.place.eventDetails, <EventSheet e={e} />);
  // a div with role=button, never a <button>: the booking controls inside are a <button> and an <a>, and a control must
  // not nest inside one; Enter and Space act like a tap
  return (
    <div className="row event-row" role="button" tabIndex={0} data-act="event-open" style={ended ? { opacity: .6 } : undefined}
      onClick={open} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- covers come from the storage CDN at their own size */}
      {e.imageUrl ? <img decoding="async" loading="lazy" src={e.imageUrl} alt="" width={56} height={56} /> : <span className="event-img"><L n="calendar" /></span>}
      <span className="grow"><b className="event-title">{title}</b><span className="event-when">{ended ? fill(c.place.wasOn, { date: when.split(' · ')[0] }) : when}</span>
        {e.description ? <span className="event-desc">{e.description}</span> : null}</span>
      <span className="event-side"><Tag label={price} />{!ended ? (e.bookingUrl ? <Btn label={c.place.book} act="event-book" onClick={(ev) => { ev.stopPropagation(); window.open(e.bookingUrl!, '_blank', 'noopener'); }} /> : e.bookingPhone ? <a className="btn secondary press" data-act="event-call" href={`tel:${(e.bookingPhone || '').replace(/\s+/g, '')}`} onClick={(ev) => ev.stopPropagation()}><Ic n="phone" />{c.place.callToBook}</a> : null) : null}</span>
    </div>
  );
}

/** A place's events: at most three upcoming rows, then See all N events in the place's own sheet; below them the
 * history (row 10) — a "Past events" sub-heading, at most three ended rows, and its own See all. A missing extra
 *  stays invisible — nothing while it loads or fails, no empty state, no heading — so a place without events (every
 *  place today) looks exactly as it did, and the section only appears once the client data does. */
function Events({ p }: { p: KPlace }) {
  const { c, openSheet } = useK();
  const q = usePlaceEvents(p.id);
  const past = usePlacePastEvents(p.id);
  const reveal = useReveal(q.isPending);
  const list = q.data ?? [];
  const pastList = past.data ?? [];
  if (!list.length && !pastList.length) return null;
  return <div className={reveal}><Group title={c.place.events}>
    {list.slice(0, 3).map((e) => <EventRow key={e.id} e={e} />)}
    {list.length > 3 ? <div style={{ marginTop: 10 }}><Btn label={fill(c.place.allEvents, { n: list.length })} act="events-all" onClick={() => openSheet(c.place.events, <>{list.map((e) => <EventRow key={e.id} e={e} />)}</>)} /></div> : null}
    {pastList.length ? <>
      <h3 className="event-past-h">{c.place.pastEvents}</h3>
      {pastList.slice(0, 3).map((e) => <EventRow key={e.id} e={e} />)}
      {pastList.length > 3 ? <div style={{ marginTop: 10 }}><Btn label={fill(c.place.allEvents, { n: pastList.length })} act="events-past-all" onClick={() => openSheet(c.place.pastEvents, <>{pastList.map((e) => <EventRow key={e.id} e={e} />)}</>)} /></div> : null}
    </> : null}
  </Group></div>;
}

/** Row 15: the place's live offers, each with its value, its last Cairo day and the 5argny ID button; nothing while it
 *  loads, fails or is empty, like Events. */
function Offers({ p }: { p: KPlace }) {
  const { c, lang } = useK();
  const openId = useOpenKhargnyId();
  const q = useQuery({ queryKey: ['place', 'offers', p.slug], staleTime: 60_000, queryFn: () => apiRequest<PlaceOffer[]>('GET', `/v1/places/${encodeURIComponent(p.slug)}/offers`) });
  const reveal = useReveal(q.isPending);
  if (!q.data?.length) return null;
  return <div className={reveal} data-place-offers><Group title={c.place.offers}>
    {q.data.map((o) => <div key={o.id} className="row" data-act="offer" style={{ gap: 12, alignItems: 'flex-start' }}>
      <L n="tag" /><span className="grow"><b dir="auto">{(lang === 'en' && o.titleEn) || o.titleAr}</b><br />
        <span className="t-small">{offerUntil(o.endsAt, lang)}</span></span>
      <Tag label={offerValue(o, lang)} tone="accent" />
    </div>)}
    <div className="row" style={{ gap: 12 }}><span className="grow t-small">{c.place.showAtCounter}</span><Btn label={c.place.showId} kind="primary" act="offer-show-id" onClick={openId} /></div>
  </Group></div>;
}

/** At a glance, under the photo (row 46): today's hours, the road km, the price per person. Each cell is there only
 *  when it has a value; today's hours scroll to the full week. */
function Glance({ p, band, onHours }: { p: KPlace; band: string | null; onHours: () => void }) {
  const { c, lang, now } = useK();
  const pos = usePosition();
  const road = useRoadKm(pos ? p.id : null, pos);
  const h = p.hours.find((x) => x.d === now.day);
  const today = h ? (h.x || !h.o || !h.c ? c.place.closedDay : `${t12(h.o, lang)} – ${t12(h.c, lang)}`) : null;
  const cells = [
    today ? <button key="h" type="button" className="gl-cell press" data-act="glance-hours" onClick={onHours}><L n="clock" /><b dir="auto">{today}</b><span>{c.days.today}</span></button> : null,
    road ? <div key="k" className="gl-cell"><L n="route" /><b>{fill(c.units.km, { km: kmText(road.km) })}</b><span>{c.place.away}</span></div> : null,
    band ? <div key="b" className="gl-cell"><L n="wallet" /><b dir="auto">{band}</b><span>{c.place.perPerson}</span></div> : null,
  ].filter(Boolean);
  return cells.length ? <div className="place-glance">{cells}</div> : null;
}

/** Road distance once the engine answers and the person shared a position; nothing before that. */
function RoadLine({ p }: { p: KPlace }) {
  const { c } = useK();
  const pos = usePosition();
  const road = useRoadKm(pos ? p.id : null, pos);
  if (!road) return null;
  // road km only: OSRM's minutes assume empty roads ("3 min" for 2.8 km downtown), so no drive time until traffic data
  return <span className="meta-area"><L n="route" />{fill(c.units.km, { km: kmText(road.km) })}</span>;
}

/** The place itself: body (both layouts), foot (5argny! and Call), side (desktop column). */
export function usePlaceParts(p: KPlace) {
  const { c, lang, now, openSheet, toast, closeTop } = useK();
  const today = now.day;
  const band = p.band ? priceBandLabel(p.band, lang) : null;
  const hours = p.hours.length ? <div id={`pl-hours-${p.id}`} className="pl-anchor"><Group title={c.place.hours}>{[...p.hours].sort((a, b) => ((a.d - today + 7) % 7) - ((b.d - today + 7) % 7)).map((h) => <div key={h.d} className={`row ${h.d === today ? 'today' : ''}`}><span className="grow">{c.days.long[h.d]}{h.d === today ? <> <span className="tag accent">{c.days.today}</span></> : null}</span><span>{h.x || !h.o || !h.c ? c.place.closedDay : `${t12(h.o, lang)} – ${t12(h.c, lang)}`}</span></div>)}</Group></div> : null;
  const amen = p.amen.length ? <Group title={lang === 'ar' ? c.place.amenities : fill(c.place.amenitiesOf, { name: p.name })}><Amenities p={p} /></Group> : null;
  const more = [
    p.ig && <button key="ig" className="row press" data-act="open-link" style={{ width: '100%', textAlign: 'start' }} onClick={() => window.open(p.ig!.startsWith('http') ? p.ig! : `https://instagram.com/${p.ig!.replace(/^@/, '')}`, '_blank', 'noopener')}><Ic n="insta" /><span className="grow">{c.place.instagram}</span></button>,
    p.web && <button key="web" className="row press" data-act="open-link" style={{ width: '100%', textAlign: 'start' }} onClick={() => window.open(p.web!, '_blank', 'noopener')}><Ic n="globe" /><span className="grow">{c.place.website}</span></button>,
    p.address && <button key="addr" className="row press" data-act="copy-address" style={{ width: '100%', textAlign: 'start' }} onClick={() => { void navigator.clipboard?.writeText(rideText(p)); toast(c.place.addressCopied); }}><Ic n="pin" /><span className="grow"><b style={{ display: 'block' }}>{rideText(p)}</b>{p.address}<small style={{ display: 'block', marginTop: 2, fontSize: 12.5, fontWeight: 700, color: 'var(--accent)' }}>{c.place.copyRide}</small></span><Ic n="copy" /></button>,
  ].filter(Boolean);
  const placeMore = () => openSheet(c.common.more, <PlaceMoreBody p={p} before={p.promoted ? <p className="t-small" style={{ padding: '4px 4px 10px' }}>{c.place.promotedMore}</p> : null} />);
  const correct = useOpenCorrection();
  const call = () => openSheet(c.place.call, <><p style={{ font: '900 26px/1.2 var(--display)', textAlign: 'center', padding: '6px 0 4px' }} dir="ltr">{p.phone}</p><p className="t-small" style={{ textAlign: 'center', marginBottom: 12 }}>{p.name}</p></>,
    <a className="btn primary wide press" href={`tel:${(p.phone || '').replace(/\s+/g, '')}`} onClick={() => setTimeout(closeTop, 300)}><Ic n="phone" />{c.place.callNow}</a>);
  const body = <>
    <div className="place-hero"><div className="place-media"><Carousel photos={p.photos} name={p.name} area={p.area} city={p.city} /></div><span className="gesture-hint" aria-hidden="true">
      <span><svg className="gh-love" viewBox="0 0 20 20"><circle className="tap t1" cx="10" cy="10" r="3" /><circle className="tap t2" cx="10" cy="10" r="3" /><path className="hrt" d="M10 16.4s-5.6-3.4-7.1-6.7C1.8 7.2 3.4 4.6 6.1 4.6c1.7 0 2.9 1 3.9 2.4 1-1.4 2.2-2.4 3.9-2.4 2.7 0 4.3 2.6 3.2 5.1-1.5 3.3-7.1 6.7-7.1 6.7z" /></svg>{c.place.loveHint}</span>
      <span><svg className="gh-share" viewBox="0 0 20 20"><circle className="tap t1" cx="10" cy="10" r="3" /><circle className="tap t2" cx="10" cy="10" r="3" /><circle className="track" cx="10" cy="10" r="7.5" /><circle className="fill" cx="10" cy="10" r="7.5" pathLength={1} /><path className="arr" d="M10 13V5.5M7 8.2 10 5.2l3 3M5.5 11.5v3h9v-3" /></svg>{c.place.shareHint}</span></span>
      <div className="place-title"><h1 className="t-display">{p.name}</h1><Meta p={p} /></div></div>
    <div className="place-head"><OpenPiece p={p} /></div>
    <Glance p={p} band={band} onHours={() => document.getElementById(`pl-hours-${p.id}`)?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' })} />
    <div className="place-tools"><Actions p={p} end={<IconBtn icon="more" label={c.common.more} cls="filled" act="place-more" id={p.id} onClick={placeMore} />} /></div>
    {p.videos.length ? <div className="page-pad" data-place-videos style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBlock: '4px 12px' }}>
      {p.videos.map((v, i) => <PosterVideo key={v.url} video={v} label={fill(c.place.playVideo, { n: i + 1 })} closeLabel={c.common.close} style={{ flex: '0 0 auto', width: 180, aspectRatio: '16 / 9', borderRadius: 14 }} />)}
    </div> : null}
    {p.lat != null && p.lng != null ? !MAP_ON ? <PlaceWhere p={{ ...p, lat: p.lat, lng: p.lng }} /> : <LazyPlaceMap lat={p.lat} lng={p.lng} name={p.name} address={p.address} lang={lang}
      onOpen={(origin) => { haptic(); void import('./map-view').then(({ PlaceRouteSheet }) => openSheet(p.name, <PlaceRouteSheet p={p} />, undefined, origin)); }} /> : null}
    <div className="phone-only"><Badges p={p} /><OverviewSlot id={p.id} /></div>
    <Events p={p} />
    <Offers p={p} />
    <PlaceMenu p={p} />
    {hours}{amen}{more.length ? <Group title={c.place.contact}>{more}</Group> : null}<Similar p={p} />
    {p.promoted ? <p className="t-micro page-pad" style={{ margin: '4px 0 16px', display: 'flex', alignItems: 'center', gap: 6 }}><L n="info" />{c.place.promoted}</p> : null}
    <Link className="corr-entry page-pad press" href={`${placeHref(p, lang)}correct/`} data-act="corr-open" onClick={(e) => { if (desk()) return; e.preventDefault(); correct(p); }}><L n="flag" /><span className="grow">{c.place.correctionAsk}</span><b>{c.place.correctionCta}</b><L n="chevron-right" /></Link>
  </>;
  const foot = <><Go5 p={p} wide />{p.phone ? <Btn label={c.place.call} icon="phone" act="call" wide onClick={call} /> : null}</>;
  const side = <><OverviewSlot id={p.id} /><Badges p={p} /></>;
  return { body, foot, side };
}

function useSeen(p: KPlace | null) {
  useEffect(() => { if (!p) return; putOpened(p); bumpView(p.id); }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Desktop, or a place landed on directly: a page with the back pin, the side column and (phone) the action bar. */
export function PlacePage({ slug }: { slug: string }) {
  const { p, q } = useKPlaceQ(slug);
  useSeen(p);
  if (!p) return <PlaceLoading failed={q.isError ? <PlaceFailed error={q.error} retry={q.refetch} busy={q.isFetching} /> : null} />;
  return <PlacePageBody p={p} />;
}
/** Desktop: the place page while it loads (also the route's loading.tsx), or the place that failed in its place. */
export function PlaceLoading({ failed }: { failed?: ReactNode }) {
  return <Shell cur="explore" wide noLoc><div className="place-wrap"><div>{failed ?? <PlaceSkel />}</div><aside className="place-side" /></div></Shell>;
}
function PlacePageBody({ p }: { p: KPlace }) {
  const { c, go, lang } = useK();
  const { body, foot, side } = usePlaceParts(p);
  const back = () => (history.length > 1 ? history.back() : go(`${langPrefix(lang)}/`));
  return <Shell cur="explore" wide noLoc actionbar={foot}>
    <div className="place-wrap"><div><div className="back-pin"><IconBtn icon="back" label={c.common.back} cls="page-back" act="page-back" onClick={back} /></div>{body}</div>
      <aside className="place-side"><div className="card" style={{ padding: 14, display: 'grid', gap: 8 }}>{foot}</div>{side}</aside></div>
  </Shell>;
}

/** Row 153: Explorer's place page (back pin, body, side column) without the shell, for the layer drawn over the Map page on desktop. */
export function PlaceOverBody({ slug }: { slug: string }) {
  const { p, q } = useKPlaceQ(slug);
  const { c } = useK();
  useSeen(p);
  if (!p) return <div className="place-wrap"><div>{q.isError ? <PlaceFailed error={q.error} retry={q.refetch} busy={q.isFetching} /> : <PlaceSkel />}</div><aside className="place-side" /></div>;
  return <PlaceOverParts p={p} back={c.common.back} />;
}
function PlaceOverParts({ p, back }: { p: KPlace; back: string }) {
  const { body, foot, side } = usePlaceParts(p);
  return <div className="place-wrap"><div><div className="back-pin"><IconBtn icon="back" label={back} cls="page-back" act="page-back" onClick={() => history.back()} /></div>{body}</div>
    <aside className="place-side"><div className="card" style={{ padding: 14, display: 'grid', gap: 8 }}>{foot}</div>{side}</aside></div>;
}

/** Phone, opened from inside the site: the content of the place sheet; a push inside it slides from the side it goes back to. */
export function PlaceSheetBody({ slug }: { slug: string }) {
  const { p, q } = useKPlaceQ(slug);
  const { lang } = useK(), content = useKS((s) => s.content);
  useSeen(p);
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const body = ref.current?.closest('.sheet-body') as HTMLElement | null; if (!body) return;
    if (first.current) { first.current = false; return; }
    body.scrollTop = 0;
    const dir = (content?.dir ?? 1) * (lang === 'ar' ? -1 : 1);
    animate(body, { opacity: [0, 1], transform: [`translateX(${36 * dir}px)`, 'translateX(0)'] }, spring(0, 0.4));
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} style={{ display: 'contents' }}>{p ? <SheetParts p={p} part="body" /> : q.isError ? <PlaceFailed error={q.error} retry={q.refetch} busy={q.isFetching} /> : <PlaceSkel />}</div>;
}
export function PlaceSheetFoot({ slug }: { slug: string }) {
  const p = useKPlace(slug);
  return p ? <SheetParts p={p} part="foot" /> : null;
}
function SheetParts({ p, part }: { p: KPlace; part: 'body' | 'foot' }): ReactNode {
  const parts = usePlaceParts(p);
  return parts[part];
}

const watchWidth = (f: () => void) => { const mq = matchMedia('(min-width:1024px)'); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); };
/**
 * A place landed on directly. Desktop: the page. Phone: as the prototype, Home with the place as a sheet over it
 * (grabber, close, pull down to close; closing leaves you on Home). The server renders the page, so search engines
 * and a phone before hydration get the full place.
 */
export function PlaceRoot({ slug, home }: { slug: string; home: HomeData }) {
  const phone = useSyncExternalStore(watchWidth, () => !matchMedia('(min-width:1024px)').matches, () => false);
  return phone ? <PhoneLanding home={home} /> : <PlacePage slug={slug} />;
}
function PhoneLanding({ home }: { home: HomeData }) {
  const { openLanded } = useK();
  useEffect(() => { openLanded(location.pathname); }, [openLanded]);
  return <HomeView data={home} />;
}
