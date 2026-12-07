'use client';
/* eslint-disable @next/next/no-img-element -- the prototype's <img> markup, ported as is */
// The Marketplace from proto/app.js Market(), ListingContent(), HostContent(), Reviews(), RightRail('market'):
// free listings from the tourism routes (level=free), the host's public profile, reviews from people who went.
// Bits are icon + text, never "·". W52: the listing's foot books the trip (booking.tsx); messaging the host opens the in-site chat (row 16, ./chat).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { langPrefix } from '@5argny/core/rules/locale';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { fill } from '@5argny/core/copy';
import { apiRequest } from '@/lib/api/client';
import { useTrips, useTrip, useLister, useMe, tripsRequest, coverSrc, type Trip } from '@/lib/trips/api';
import { HostReviews, TripReviews } from './rate';
import { ThreadSheet, useBook } from './booking';
import { bookState, egpNumber } from './booking-rules';
import { tripRoute } from '@/lib/trips/route';
import { focusOf, frameStyle } from '@/lib/photo-frame';
import { L, Ic, iconOr } from './icons';
import { FrameImg } from './frame-img';
import { Btn, IconBtn, Group, Tag, Bit, Seg } from './bits';
import { useLength } from './trip-length';
import { useShare } from './place';
import { Shell } from './Shell';
import { Failed, StateBlock, Sk } from './states';
import { useK, haptic } from './KProvider';
import { anyMF, isDayTrip, loc, readMF, tripDate, tripParams, tripTitle } from './market-filters';
import { ChatList, useMessageHost } from './chat';
import { tripMapsLinks } from './trip-errors';

export { tripTitle, tripDate }; // they live with the Marketplace's other pure helpers (market-filters.ts), which the top search reads too
const kindOf = (kind: string) => (kind === 'agency' ? 'office' : kind === 'guide' ? 'guide' : 'individual') as 'office' | 'guide' | 'individual';
const kindIcon = { guide: 'compass', office: 'briefcase', individual: 'user' } as const;
const Verified = ({ on }: { on: boolean }) => { const { c } = useK(); return on ? <Tag label={c.market.verified} tone="good" icon="shield-check" /> : <Tag label={c.market.notVerified} tone="warn" icon="shield-alert" />; };
const Price = ({ t, big }: { t: Trip; big?: boolean }) => { const { c } = useK(); return <p style={{ marginTop: 6, fontWeight: 800, ...(big ? { fontSize: 18 } : {}) }}>{fill(c.units.egp, { n: t.priceEgp })} <span className="t-small" style={{ fontWeight: 500 }}>{c.market.perPerson}</span></p>; };

export function Stars({ r }: { r: number }) {
  const { c } = useK();
  return <span className="stars" aria-label={fill(c.market.outOf5, { n: r.toFixed(1) })}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={r >= i - 0.25 ? 'on' : r >= i - 0.75 ? 'half' : ''}><L n="star" /></i>)}</span>;
}
/** The right rail on the Marketplace ranks experiences by views ("Trending in Marketplace"). */
export function MarketTrending({ list }: { list: Trip[] }) {
  const { c, lang } = useK();
  // shortcut: ranks by all-time views (trips have no 30-day count yet) and shows no view number; rank by d30 views when trips carry them
  const top = [...list].sort((a, b) => b.viewCount - a.viewCount).slice(0, 5);
  if (!top.length) return null;
  return <section className="card rail-card"><h2 className="t-head"><L n="flame" /> {fill(c.trending.market, { market: c.market.title })}</h2>
    {top.map((t, n) => <div key={t.id} className="trend-row" data-item><span className="trend-n">{n + 1}</span><Link className="trend-main press" href={`${langPrefix(lang)}/marketplace/${t.id}/`}><TripThumb t={t} /><span className="grow"><b>{tripTitle(t, lang)}</b>
      <span className="bits"><Bit icon="wallet">{fill(c.units.egp, { n: t.priceEgp })}</Bit><Bit icon="calendar">{tripDate(t, lang)}</Bit></span><span className="stats"><Verified on={t.agency.verified} /></span></span></Link></div>)}</section>;
}
/** Home's rail: two experiences and a way into the Marketplace. */
export function MarketCard() {
  const { c, lang } = useK();
  const { data: trips = [] } = useTrips({ level: 'free' });
  const list = trips.slice(0, 2);
  if (!list.length) return null;
  return <section className="card rail-card"><h2 className="t-head"><L n="store" /> {c.trending.marketRail}</h2>
    {list.map((t) => <Link key={t.id} className="trend-main press" href={`${langPrefix(lang)}/marketplace/${t.id}/`}><TripThumb t={t} /><span className="grow"><b>{tripTitle(t, lang)}</b>
      <span className="bits"><Bit icon="wallet">{fill(c.units.egp, { n: t.priceEgp })}</Bit><Bit icon="calendar">{tripDate(t, lang)}</Bit></span><Verified on={t.agency.verified} /></span></Link>)}
    <Link className="btn plain press" href={`${langPrefix(lang)}/marketplace/`}>{c.trending.seeAllExperiences} <L n="arrow-right" /></Link></section>;
}

/** b47 #5: a trip's cover, or (no cover) a branded box of the same size: never a broken image or an empty gap. The trip has no photo list on the site, so no photo fallback. */
export function TripCover({ t, big }: { t: Pick<Trip, 'coverUrl' | 'focus'>; big?: boolean }) {
  const src = coverSrc(t);
  if (!src) return <div aria-hidden="true" data-cover="placeholder" style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', background: 'var(--fill)', color: 'var(--ink-3, var(--ink-2))' }}><span style={{ width: big ? 40 : 32, height: big ? 40 : 32, display: 'grid', placeItems: 'center' }}><L n="route" /></span></div>;
  return <img decoding="async" src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', ...frameStyle(focusOf(t.focus)) }} />;
}
/** The 44 px thumbnail of the rails and the host's list, with the same placeholder. */
function TripThumb({ t }: { t: Pick<Trip, 'coverUrl' | 'focus'> }) {
  const src = coverSrc(t);
  if (!src) return <span aria-hidden="true" data-cover="placeholder" style={{ width: 44, height: 44, borderRadius: 10, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--fill)' }}><L n="route" /></span>;
  return <FrameImg f={focusOf(t.focus)} decoding="async" src={src} alt="" />;
}
/** b47 #9: "Open in Maps": Google Maps (the host's own link) or Apple Maps (the destination text). */
function TripMapsChoice({ t }: { t: Trip }) {
  const { c, lang, closeTop } = useK();
  const u = tripMapsLinks(t), route = tripRoute(t, lang, c.market.from);
  const items: [string, string | null, string][] = [[c.go5.maps[0], u.google, '/maps/google-maps.svg'], [c.go5.maps[1], u.apple, '/maps/apple-maps.svg']];
  return <>{route ? <p className="t-small" style={{ padding: '0 4px 8px' }}>{route}</p> : null}
    {items.filter(([, href]) => href).map(([n, href, icon]) => <a key={n} className="option press map-opt" data-act="trip-maps" data-v={n} href={href!} target="_blank" rel="noopener noreferrer" onClick={() => { closeTop(); haptic(); }}><img decoding="async" className="map-ic" src={icon} alt="" width={28} height={28} /><span className="grow">{n}</span></a>)}</>;
}

const MarketSkeleton =() => <>{[0, 1, 2].map((i) => <div key={i} className="card post" aria-hidden="true"><div className="media" style={{ aspectRatio: '16/11' }}><Sk w="100%" h="100%" r={0} /></div><div style={{ padding: '12px 14px 14px' }}><b className="t-head" style={{ display: 'block' }}><span className="sk">Trip name goes here</span></b><p className="bits" style={{ marginTop: 4 }}><span className="sk">Fri 4 Dec and a little more</span></p></div></div>)}</>;

export function MarketView() {
  const { c, lang, go } = useK();
  const sp = useSearchParams();
  const q = sp.get('q') || '', m = readMF(sp);
  // row 70: the switch flips at once (local state), the address follows quietly; a push re-rendered late and the pill slid to the old side
  const [only, setOnly] = useState(sp.get('v') === '1');
  useEffect(() => { setOnly(sp.get('v') === '1'); }, [sp]);
  // row 16: Trips | Chat, switched the same way (local state first, the address follows with ?tab=chat)
  const [tab, setTab] = useState(sp.get('tab') === 'chat' ? 'chat' : 'trips');
  useEffect(() => { setTab(sp.get('tab') === 'chat' ? 'chat' : 'trips'); }, [sp]);
  const host = useMessageHost();
  // an old booking's Messages (/trips/me) lands here with ?open=<tripId>: its thread opens over the Chat list
  const opened = useRef(false);
  useEffect(() => { const id = sp.get('open'); if (!id || opened.current || !host.ready) return; opened.current = true; host.ask(id); const p = new URLSearchParams(location.search); p.delete('open'); history.replaceState(null, '', `${location.pathname}?${p}`); }, [sp, host]);
  const { data: trips = [], isLoading, isError, error, refetch } = useTrips(tripParams(m, q));
  const { data: every = [] } = useTrips({ level: 'free' }); // the rail ranks every trip, whatever the list is showing
  const length = useLength();
  // Length is judged here: the server has no duration (a day trip starts and ends on the same Cairo day)
  const list = trips.filter((t) => (!only || t.agency.verified) && (!m.len || isDayTrip(t) === (m.len === 'day')));
  const set = anyMF(m) || !!q || only;
  const pickTab = (v: string) => { setTab(v); const p = new URLSearchParams(location.search); if (v === 'chat') p.set('tab', 'chat'); else p.delete('tab'); history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}`); };
  const setV = (v: string) => { setOnly(v === '1'); const p = new URLSearchParams(location.search); if (v === '1') p.set('v', '1'); else p.delete('v'); history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}`); };
  return <Shell cur="market" right={<MarketTrending list={every} />}>
    <div className="page-pad" style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '4px 0 12px' }}><h1 className="t-display grow">{c.market.title}</h1></div>
    <div className="page-pad" style={{ marginBottom: 12 }}><Seg opts={[['trips', c.chat.trips], ['chat', c.chat.tab]]} val={tab} onPick={pickTab} /></div>
    {tab === 'chat' ? <ChatList /> : <>
    <div className="page-pad" style={{ marginBottom: 12 }}><Seg opts={[['0', c.market.all], ['1', c.market.verifiedOnly]]} val={only ? '1' : '0'} onPick={setV} /></div>
    {isLoading ? <MarketSkeleton /> : isError && !trips.length ? <Failed error={error} retry={refetch} /> : list.length ? list.map((t) => { const kind = kindOf(t.agency.kind); return <Link key={t.id} className="card post press" data-item href={`${langPrefix(lang)}/marketplace/${t.id}/`} style={{ display: 'block' }}>
      <div className="media" style={{ aspectRatio: '16/11', overflow: 'hidden' }}><TripCover t={t} /></div>
      <div style={{ padding: '12px 14px 14px' }}><div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}><Verified on={t.agency.verified} /><span className="t-small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><L n={kindIcon[kind]} />{c.market.hostKinds[kind]}</span><HostTrips id={t.agency.id} /><span className="grow" /></div>
        <b className="t-head" style={{ display: 'block' }}>{tripTitle(t, lang)}</b><p className="t-small" data-route style={{ marginTop: 2 }}>{tripRoute(t, lang, c.market.from)}</p><p className="bits" style={{ marginTop: 4 }}><Bit icon="calendar">{tripDate(t, lang)}</Bit><Bit icon="clock">{length(t)}</Bit><Bit icon="users">{fill(c.market.seatsLeft, { n: t.seatsLeft })}</Bit></p><Price t={t} /></div></Link>; })
      : <StateBlock icon="store" title={set ? c.market.noMatch : c.market.noTrips} body={set ? c.market.noMatchBody : c.market.noTripsBody} action={set ? <Btn label={c.market.clearAll} act="clear-market" onClick={() => go(`${langPrefix(lang)}/marketplace/`)} /> : null} />}</>}
  </Shell>;
}

/** "Report this trip": the reasons, sent to the team's Reports (no account needed). */
function useReportTrip() {
  const { c, openSheet, dismissActions, toast } = useK();
  return (t: Trip) => openSheet(c.common.more, <button className="option press" data-act="report" onClick={() => {
    let pick = 0;
    const Reasons = () => { const [on, set] = useState(0); return <>{c.market.reasons.map((r, i) => <button key={r} className="option press" role="radio" aria-checked={on === i} data-act="pick-reason" onClick={() => { haptic(); pick = i; set(i); }}><Ic n="flag" /><span className="grow">{r}</span><Ic n="check" cls="check" /></button>)}</>; };
    openSheet(c.market.whatWrong, <Reasons />, <Btn label={c.common.sendToTeam} kind="primary" act="report-send" wide onClick={async () => {
      try { await apiRequest('POST', '/v1/reports', { body: { kind: 'wrong', text: `Marketplace listing ${t.id}: ${c.market.reasons[pick]}` } }); toast(c.market.reported); dismissActions(); } catch { toast(c.common.failed); }
    }} />);
  }}><Ic n="flag" /><span className="grow">{c.market.reportTrip}</span></button>);
}

/** A listing: a page on desktop, the body of a sheet on a phone. */
export function ListingBody({ id }: { id: string }) {
  const { c, lang, openSheet } = useK();
  const { data: t } = useTrip(id);
  const { data: host } = useLister(t?.agency.id ?? '');
  const length = useLength();
  const share = useShare();
  const report = useReportTrip();
  const message = useMessageHost();
  const [liked, setLiked] = useState<boolean | null>(null);
  if (!t) return null;
  const kind = kindOf(t.agency.kind), on = liked ?? t.liked;
  // Save, as the prototype draws it; a trip's save is the trips API's like (one per device)
  const like = () => { haptic(); setLiked(!on); void tripsRequest(on ? 'DELETE' : 'POST', `/trips/${t.id}/like`).catch(() => setLiked(on)); };
  // row 252: the catalogue's includes with their icons; an old trip still has its free text
  const items = t.includeItems ?? [];
  const includes = items.length ? [] : (t.includes || '').split(/\n|,/).map((x) => x.trim()).filter(Boolean);
  const rate = host?.metrics.rating ?? null;
  return <>
    <div className="place-media" style={{ overflow: 'hidden' }}><TripCover t={t} big /></div>
    <div className="place-head"><h1 className="t-display">{tripTitle(t, lang)}</h1><p className="bits" data-route><Bit icon="route"><span style={{ whiteSpace: 'normal' }}>{tripRoute(t, lang, c.market.from)}</span></Bit></p><p className="bits"><Bit icon="calendar">{tripDate(t, lang)}</Bit><Bit icon="clock">{length(t)}</Bit><Bit icon="users">{fill(c.market.seatsLeft, { n: t.seatsLeft })}</Bit></p><Price t={t} big /></div>
    <div className="place-tools"><IconBtn icon="saved" label={c.common.save} cls={on ? 'on' : ''} act="save" pressed={on} onClick={like} /><IconBtn icon="share" label={c.common.share} act="share" onClick={() => share({ href: `${langPrefix(lang)}/marketplace/${t.id}/` })} /><span className="grow" /><IconBtn icon="more" label={c.common.more} cls="filled" act="listing-more" onClick={() => report(t)} /></div>
    <Group title={c.market.host}><Link className="row press host-link" href={`${langPrefix(lang)}/host/${t.agency.id}/`} style={{ alignItems: 'flex-start', gap: 12 }}><span className="host-av sm">{t.agency.name[0]}</span><span className="grow"><b>{t.agency.name}</b>
      {rate ? <span className="host-rate"><Stars r={rate} /><b>{rate.toFixed(1)}</b><span className="t-small">{fill(c.market.reviewsN, { n: host!.metrics.ratingCount })}</span></span> : null}
      {host ? <span className="t-small" style={{ display: 'block' }}>{fill(host.metrics.trips === 1 ? c.market.hostLineOne : c.market.hostLine, { kind: c.market.hostKinds[kind], n: host.metrics.trips, brand: c.brand })}</span> : null}
      <span className="t-small" style={{ display: 'block', color: t.agency.verified ? 'var(--good)' : 'var(--warn)', marginTop: 4 }}>{t.agency.verified ? (kind === 'office' ? c.market.checkedIdLicence : c.market.checkedId) : c.market.notChecked}</span></span><L n="chevron-right" /></Link></Group>
    <div className="page-pad" style={{ margin: '12px 0' }}><button type="button" className="btn primary wide press" data-act="message-host" disabled={message.busy} aria-busy={message.busy} onClick={() => message.ask(t.id)} style={{ height: 44 }}><L n="message-circle" />{c.market.messageHost}</button></div>
    {t.destinationMapsUrl || (t.destinationLat != null && t.destinationLng != null) ? <div className="page-pad" style={{ margin: '12px 0' }}><button type="button" className="btn secondary wide press" data-act="open-route" onClick={() => { haptic(); openSheet(c.go5.mapsSheet, <TripMapsChoice t={t} />); }} style={{ height: 44 }}><L n="navigation" />{c.market.openRoute}</button></div> : null}
    {items.length ? <Group title={c.market.included}>{items.map((x) => <div key={x.id} className="row" data-include={x.slug}><L n={iconOr(x.icon, 'check')} /><span className="grow">{lang === 'ar' ? x.nameAr : x.nameEn}</span></div>)}</Group>
      : includes.length ? <Group title={c.market.included}>{includes.map((x) => <div key={x} className="row"><Ic n="check" /><span className="grow">{x}</span></div>)}</Group> : null}
    <TripReviews tripId={t.id} summary={{ count: t.ratingCount, avg: t.rating }} />
  </>;
}

/**
 * W52 (row 13): the listing's foot, one button height: Book with "from {price} EGP / person · {n} seats left" under it, and
 * the message pill once you hold a booking on this trip. Full: Book disabled. Started or not live: nothing. A phone shows it
 * in the sheet's foot, desktop in the side card (`card`). Back from the finish-profile step (?book=1), the sheet opens itself.
 */
export function ListingFoot({ id, card }: { id: string; card?: boolean }) {
  const { c, now, openSheet } = useK();
  const { data: t } = useTrip(id);
  const me = useMe();
  const book = useBook();
  const resumed = useRef(false);
  useEffect(() => {
    // an old ?book=1 link (from the retired finish-profile step) still opens the sheet; b47 #8: no profile needed
    if (!t || !me.token || resumed.current || !new URLSearchParams(location.search).has('book')) return;
    resumed.current = true;
    const u = new URL(location.href); u.searchParams.delete('book');
    history.replaceState(history.state, '', u.pathname + u.search);
    if (bookState(t, Date.now()) === 'open') book(t);
  }, [t, me.token, book]);
  if (!t) return null;
  const st = bookState(t, now.at);
  if (st === 'none') return null;
  const mine = me.data?.bookings.find((b) => b.trip.id === t.id && b.status === 'booked');
  const foot = <>
    <button type="button" className="btn primary press book-btn" data-act="book" disabled={st === 'full'} onClick={() => book(t)}>
      {st === 'full' ? c.book.full : <><span>{c.book.book}</span><small>{t.priceEgp ? fill(c.book.fromPerson, { price: egpNumber(t.priceEgp) }) : c.book.free}<span aria-hidden="true"> · </span>{fill(c.market.seatsLeft, { n: t.seatsLeft })}</small></>}
    </button>
    {mine ? <button type="button" className="btn secondary press book-side" data-act="booking-message" onClick={() => openSheet(c.book.message, <ThreadSheet bookingId={mine.id} />)}><L n="message-circle" />{c.market.messageHost}</button> : null}
  </>;
  return card ? <div className="card book-card" style={{ padding: 14, display: 'grid', gap: 8 }}>{foot}</div> : foot;
}

/** A host's public profile: who, verified or not, their trips, and the reviews of all of them. */
export function HostBody({ id }: { id: string }) {
  const { c, lang } = useK();
  const { data: h } = useLister(id);
  if (!h) return null;
  const kind = kindOf(h.kind), rate = h.metrics.rating;
  const since = (h as typeof h & { createdAt?: string }).createdAt;
  return <div className="host-page">
    <div className="host-head page-pad"><span className="host-av">{h.name[0]}</span><div><h1 className="t-display">{h.name}</h1>
      <p className="bits"><Bit icon={kindIcon[kind]}>{c.market.hostKinds[kind]}</Bit><Bit icon="route">{h.metrics.trips === 1 ? c.market.oneTrip : fill(c.market.trips, { n: h.metrics.trips })}</Bit>{since ? <Bit icon="calendar">{fill(c.market.since, { brand: c.brand, year: new Date(since).getFullYear() })}</Bit> : null}</p>
      <p className="host-tags">{h.verified ? <Tag label={kind === 'office' ? c.market.idLicence : c.market.verified} tone="good" icon="shield-check" /> : <Tag label={c.market.notVerified} tone="warn" icon="shield-alert" />}{rate ? <span className="host-rate"><Stars r={rate} /><b>{rate.toFixed(1)}</b></span> : null}</p></div></div>
    {h.trips.length ? <Group title={fill(c.market.tripsBy, { name: h.name.split(',')[0] })}><div className="host-trips">{h.trips.map((t) => <Link key={t.id} className="trend-main press" href={`${langPrefix(lang)}/marketplace/${t.id}/`}><TripThumb t={t} /><span className="grow"><b>{tripTitle(t, lang)}</b><span className="bits"><Bit icon="wallet">{fill(c.units.egp, { n: t.priceEgp })}</Bit><Bit icon="calendar">{tripDate(t, lang)}</Bit></span></span></Link>)}</div></Group> : null}
    <HostReviews agencyId={h.id} host={h.hostRating ?? { count: 0, avg: null }} trip={h.tripRating ?? { count: h.metrics.ratingCount, avg: h.metrics.rating }} distribution={h.distribution} topTags={h.topTags} />
  </div>;
}

/** Desktop (or landed on): the listing or host as a page with its back button (proto asPage). */
export function MarketPage({ children, pin, side }: { children: ReactNode; pin?: boolean; side?: ReactNode }) {
  const { c, go, lang } = useK();
  const back = () => (history.length > 1 ? history.back() : go(`${langPrefix(lang)}/marketplace/`));
  return <Shell cur="market" wide><div className="place-wrap"><div>{pin ? <div className="back-pin"><IconBtn icon="back" label={c.common.back} cls="page-back" act="page-back" onClick={back} /></div>
    : <div className="page-pad" style={{ margin: '4px 0 4px' }}><IconBtn icon="back" label={c.common.back} cls="filled" act="page-back" onClick={back} /></div>}{children}</div>
    {side ? <aside className="place-side">{side}</aside> : null}</div></Shell>;
}

/** "N trips" of the host on a listing card (proto Bit route), from the host's public profile. */
function HostTrips({ id }: { id: string }) {
  const { c } = useK();
  const { data: h } = useLister(id);
  return h ? <Bit icon="route">{h.metrics.trips === 1 ? c.market.oneTrip : fill(c.market.trips, { n: h.metrics.trips })}</Bit> : null;
}
