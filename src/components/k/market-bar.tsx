'use client';
/* eslint-disable @next/next/no-img-element -- the cover photos come from the storage CDN in their sizes, like the listing cards */
// The Marketplace bar (owner 2026-11-29, row 39): Where, Category and Filters, built from the trip owners' own fields, pinned
// where Home and Explore pin their location bar. The choices live in the address (?where= ?cat= ?f=) and go to
// GET /v1/tourism/trips; the counts come from /trips/facets (a server without them shows the same choices without numbers).
import { Suspense, useRef, useState, type ReactNode } from 'react';
import { langPrefix } from '@5argny/core/rules/locale';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { animate } from 'motion';
import { fill } from '@5argny/core/copy';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useTrips, useTripFacets, coverSrc } from '@/lib/trips/api';
import { focusOf } from '@/lib/photo-frame';
import { L, Ic, Gov } from './icons';
import { FrameImg } from './frame-img';
import { Btn } from './bits';
import { Failed, Sk } from './states';
import type { Lang } from './rules';
import { useK, haptic, spring } from './KProvider';
import { CAT_ICON, MARKET_CATS, NO_MF, nMF, priceBuckets, priceOf, readMF, tripDate, tripParams, tripTitle, writeMF, type Bucket, type MF } from './market-filters';

/** The Marketplace list's address; its search word (?q=) keeps the choices that are already there. */
export const onMarket = () => /^(\/ar)?\/marketplace\/?$/.test(location.pathname);
export function marketUrl(lang: Lang, q: string) { const p = new URLSearchParams(onMarket() ? location.search : ''); if (q) p.set('q', q); else p.delete('q'); return `${langPrefix(lang)}/marketplace/${p.toString() ? '?' + p : ''}`; }

const num = (n: number) => n.toLocaleString('en-US');
const catCount = (facets: ReturnType<typeof useTripFacets>, key: string) => (facets ? facets.categories.find((x) => x.key === key)?.trips ?? 0 : null);
const Count = ({ n }: { n: number | null | undefined }) => (n == null ? null : <em className="sg-n"><i className={`live ${n ? '' : 'off'}`} />{n}</em>);

/** The Marketplace address for these choices, with the words that are not choices (q, v) kept from the current one. */
export function useMarketGo() {
  const { lang, go } = useK();
  return (m: MF, keep: URLSearchParams = new URLSearchParams(location.search)) => { const q = writeMF(m, keep); go(`${langPrefix(lang)}/marketplace/${q.toString() ? '?' + q : ''}`); };
}

function WhereSheet({ m, q }: { m: MF; q: string }) {
  const { c, lang, closeTop } = useK();
  const go = useMarketGo();
  const facets = useTripFacets(tripParams(m, q));
  const { data: cities = [] } = useCities();
  // the cities that have trips, most first; with no facets (an older server) every city, with no numbers
  const rows = facets
    ? facets.cities.map((x) => ({ slug: x.slug, label: (lang === 'ar' ? x.name : x.nameEn || x.name) || x.slug, n: x.trips })).sort((a, b) => b.n - a.n)
    : cities.map((x) => ({ slug: x.slug, label: (lang === 'ar' ? x.name : x.nameEn || x.name) || x.slug, n: null as number | null }));
  const total = facets ? facets.cities.reduce((a, x) => a + x.trips, 0) : null;
  const pick = (where: string) => { haptic(); closeTop(); go({ ...m, where }); };
  return <div role="radiogroup">
    <button className="option press" role="radio" aria-checked={!m.where} data-act="pick-where" onClick={() => pick('')}><L n="map" /><span className="grow">{c.market.bar.anywhere}</span><Count n={total} /><Ic n="check" cls="check" /></button>
    {rows.map((x) => <button key={x.slug} className="option press" role="radio" aria-checked={m.where === x.slug} data-act="pick-where" onClick={() => pick(x.slug)}><Gov name={x.slug} fallback={<Ic n="pin" />} /><span className="grow">{x.label}</span><Count n={x.n} /><Ic n="check" cls="check" /></button>)}
  </div>;
}

function CategorySheet({ m, q }: { m: MF; q: string }) {
  const { c, closeTop } = useK();
  const go = useMarketGo();
  const facets = useTripFacets(tripParams(m, q));
  const pick = (cat: string) => { haptic(); closeTop(); go({ ...m, cat }); };
  return <div className="cat-pick" role="radiogroup">
    <button className="option press" role="radio" aria-checked={!m.cat} data-act="pick-cat" onClick={() => pick('')}><L n="party-popper" /><span className="grow">{c.market.bar.allCats}</span><Count n={facets ? facets.categories.reduce((a, x) => a + x.trips, 0) : null} /><Ic n="check" cls="check" /></button>
    {MARKET_CATS.map((key) => <button key={key} className="option press" role="radio" aria-checked={m.cat === key} data-act="pick-cat" onClick={() => pick(key)}><L n={CAT_ICON[key]} /><span className="grow">{c.market.bar.cats[key]}</span><Count n={catCount(facets, key)} /><Ic n="check" cls="check" /></button>)}
  </div>;
}

/** One group of single-choice chips: tapping the chosen one again clears it. */
function Chips({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return <><h3 className="group-title"><L n={icon} /> {title}</h3><div className="amen" style={{ marginBottom: 16 }}>{children}</div></>;
}
function FiltersBody({ f, q, onChange }: { f: MF; q: string; onChange: (f: MF) => void }) {
  const { c } = useK();
  const b = c.market.bar;
  const facets = useTripFacets(tripParams(f, q));
  const buckets: Bucket[] = priceBuckets(facets?.price);
  // a price chosen from other buckets (the range moved with the other choices) still shows, chosen
  const shown = !f.price || buckets.some((x) => x.key === f.price) ? buckets : [...buckets, { key: f.price, ...priceOf(f.price) }];
  const label = (x: Bucket) => (x.min == null ? fill(b.under, { n: num((x.max ?? 0) + 1) }) : x.max == null ? fill(b.over, { n: num(x.min) }) : fill(b.range, { a: num(x.min), b: num(x.max + 1) }));
  const chip = <K extends 'price' | 'when' | 'len' | 'kind'>(key: K, v: MF[K], text: string) =>
    <button key={`${key}${v}`} className="chip press" aria-pressed={f[key] === v} data-act={`mf-${key}`} onClick={() => onChange({ ...f, [key]: f[key] === v ? '' : v })}>{text}</button>;
  return <>
    {shown.length ? <Chips icon="banknote" title={b.price}>{shown.map((x) => chip('price', x.key, label(x)))}</Chips> : null}
    <Chips icon="calendar" title={b.when}>{chip('when', 'weekend', b.weekend)}{chip('when', 'week', b.week)}{chip('when', 'month', b.month)}</Chips>
    <Chips icon="clock" title={b.length}>{chip('len', 'day', b.dayTrip)}{chip('len', 'multi', b.multiDay)}</Chips>
    <Chips icon="route" title={b.type}>{chip('kind', 'trip', b.trip)}{chip('kind', 'event', b.event)}</Chips>
    <div className="row" style={{ marginBottom: 8 }}>
      <span className="grow"><b style={{ display: 'flex', alignItems: 'center', gap: 6 }}><L n="users" />{b.seats}</b><span className="t-small" style={{ display: 'block' }}>{b.seatsOn}</span></span>
      <button className="switch press" role="switch" aria-checked={f.seats} aria-label={b.seatsOn} data-act="mf-seats" onClick={() => { haptic(); onChange({ ...f, seats: !f.seats }); }}><i /></button>
    </div>
  </>;
}
function FiltersFoot({ f, q, onApply, onClear }: { f: MF; q: string; onApply: () => void; onClear: () => void }) {
  const { c } = useK();
  const total = useTripFacets(tripParams(f, q))?.total;
  // Length is judged on this page (the server has no duration), so a number from the server would be wrong with it on
  const n = f.len ? null : total;
  return <><Btn label={c.market.bar.reset} act="mfilters-clear" onClick={onClear} /><Btn label={n == null ? c.market.bar.showTrips : n === 1 ? c.market.bar.showOne : fill(c.market.bar.show, { n })} kind="primary" act="mfilters-apply" wide onClick={onApply} /></>;
}

/** The pills: Where, Category, Filters. Each opens its sheet; a pick closes it and writes the address. */
function Bar() {
  const { c, lang, openSheet, closeTop } = useK();
  const sp = useSearchParams();
  const go = useMarketGo();
  const m = readMF(sp), q = sp.get('q') || '';
  const facets = useTripFacets(tripParams(m, q));
  const { data: cities = [] } = useCities();
  const city = cities.find((x) => x.slug === m.where), fc = facets?.cities.find((x) => x.slug === m.where);
  const whereName = m.where ? (lang === 'ar' ? (city?.name ?? fc?.name) : (city?.nameEn ?? fc?.nameEn ?? city?.name ?? fc?.name)) || m.where : '';
  const cat = MARKET_CATS.find((x) => x === m.cat);
  const n = nMF(m);
  const open = () => {
    // staged: nothing behind the sheet changes until "Show N trips"; the count is live
    let staged = m;
    const listeners = new Set<() => void>();
    const set = (f: MF) => { staged = f; haptic(); listeners.forEach((l) => l()); requestAnimationFrame(() => { const b = document.querySelector('.sheet [data-act="mfilters-apply"]'); if (b) animate(b, { transform: ['scale(.97)', 'scale(1)'] }, spring(0.3, 0.3)); }); };
    const Live = ({ part }: { part: 'body' | 'foot' }) => {
      const [, tick] = useState(0);
      const sub = useRef(false); if (!sub.current) { sub.current = true; listeners.add(() => tick((x) => x + 1)); }
      return part === 'body' ? <FiltersBody f={staged} q={q} onChange={set} />
        : <FiltersFoot f={staged} q={q} onClear={() => set({ ...NO_MF, where: m.where, cat: m.cat })} onApply={() => { closeTop(); go(staged); }} />;
    };
    openSheet(c.market.bar.filters, <Live part="body" />, <Live part="foot" />);
  };
  return <div className="locbar" role="group" aria-label={c.market.bar.aria}>
    <button className={`loc-pill press ${m.where ? 'on' : ''}`} data-act="where" aria-haspopup="dialog" onClick={() => openSheet(c.market.bar.whereSheet, <WhereSheet m={m} q={q} />)}>{m.where ? <Gov name={m.where} fallback={<L n="map-pin" />} /> : <L n="map-pin" />}<b>{whereName || c.market.bar.where}</b><L n="chevron-down" cls="chev" /></button>
    <button className={`loc-pill press ${cat ? 'on' : ''}`} data-act="category" aria-haspopup="dialog" onClick={() => openSheet(c.market.bar.category, <CategorySheet m={m} q={q} />)}><L n={cat ? CAT_ICON[cat] : 'party-popper'} /><b>{cat ? c.market.bar.cats[cat] : c.market.bar.category}</b><L n="chevron-down" cls="chev" /></button>
    <button className={`loc-pill filters press ${n ? 'on' : ''}`} data-act="mfilters" aria-haspopup="dialog" aria-label={c.market.bar.filters} onClick={open}><L n="sliders-horizontal" /><b>{c.market.bar.filters}</b>{n ? <em className="n-badge">{n}</em> : null}</button>
  </div>;
}
/** The bar reads the address with useSearchParams, which a kept (statically rendered) page loads inside a boundary. */
export const MarketBar = () => <Suspense fallback={null}><Bar /></Suspense>;

/**
 * What the top search shows while the Marketplace tab is active: the trips that match what is typed (title, destination,
 * date), or the next trips when nothing is typed yet. Enter on the field shows them all in the list.
 */
export function TripResults({ q, onGo }: { q: string; onGo: (term: string) => void }) {
  const { c, lang } = useK();
  const term = q.trim();
  const { data, isFetching, isError, error, refetch } = useTrips({ level: 'free', q: term || undefined });
  const hl = (text: string) => { const i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1; return i < 0 ? text : <>{text.slice(0, i)}<mark>{text.slice(i, i + term.length)}</mark>{text.slice(i + term.length)}</>; };
  if (!data && isFetching) return <>{[0, 1, 2].map((i) => <div key={i} className="sg-row skel" aria-hidden="true"><span className="tile-media sg-thumb"><Sk w={36} h={36} r={9} /></span><span className="grow"><b><span className="sk">Trip name here</span></b><span className="meta"><span className="cat-bubble sk">Destination</span></span></span></div>)}</>;
  if (!data && isError) return <Failed compact error={error} retry={refetch} />;
  const list = (data ?? []).slice(0, 5);
  const all = marketUrl(lang, term);
  return <>
    {list.length ? <><div className="sg-sec"><L n="route" /> {term ? c.market.title : c.market.search.upcoming}</div>
      {list.map((t) => <Link key={t.id} className="sg-row press" href={`${langPrefix(lang)}/marketplace/${t.id}/`} data-act="sg-go" onClick={() => onGo('')}>
        <span className="tile-media sg-thumb">{coverSrc(t) ? <FrameImg f={focusOf(t.focus)} decoding="async" src={coverSrc(t)} alt="" /> : <L n="route" />}</span>
        <span className="grow"><b dir="auto">{hl(tripTitle(t, lang))}</b><span className="bits"><span className="bit"><L n="map-pin" />{hl(t.destination)}</span><span className="bit"><L n="calendar" />{tripDate(t, lang)}</span></span></span>
        <span className="t-small">{fill(c.units.egp, { n: t.priceEgp })}</span></Link>)}
      <Link className="sg-row sg-all press" href={all} data-act="sg-go" onClick={() => onGo(term)}><L n="search" /><span className="grow">{term ? fill(c.market.search.seeAll, { q: term }) : c.market.title}</span><L n="arrow-right" /></Link></>
      : <div className="empty" style={{ padding: 18 }}><L n="search-x" /><p className="t-head">{term ? fill(c.market.search.nothing, { q: term }) : c.market.noTrips}</p></div>}
  </>;
}
