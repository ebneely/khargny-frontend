'use client';
/* eslint-disable @next/next/no-img-element -- the prototype's <img> markup, ported as is (photos come from the storage CDN in their sizes) */
// The shell from proto/app.js shell(): one top chrome (top bar with the search, the location bar folding under it),
// the sidebar on desktop, the page, the right rail; the tab bar lives in the layout (TabNav) so it persists across pages.
import * as React from 'react';
import { Suspense, createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { langPrefix } from '@5argny/core/rules/locale';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { PageTransition } from '@/components/animate-ui/components/page-transition';
import { TabBar } from './TabBar';
import { usePill } from './glide';
import { animate } from 'motion';
import { fill } from '@5argny/core/copy';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { useSearchPlaces } from '@/lib/api/hooks/use-search';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api/client';
import { regionLabel } from '@/lib/egypt-regions';
import { L, Ic, Gov } from './icons';
import { INTENTS, moment, k } from './rules';
import { intentFor, highlightRange, haversineKm } from '@5argny/core/rules';
import { toK, placeHref, type KPlace } from './data';
import { Meta, Stats, ShowingScope, useShowing, catIcon } from './place';
import { trackSearchResults, trackSearchTap } from '@/lib/analytics/track';
import { trackPromo } from '@/lib/ads/promo-send';
import { Failed, Sk } from './states';
import { FootLinks } from './footlinks';
import { hasLocBar, hasMarketBar, type Frame } from './frame';
import { MarketBar, TripResults, onMarket, marketUrl } from './market-bar';
import { usePosition } from './near';
import { SearchTrending } from './trend-data';
import { useK, useKS, haptic, reduce, spring, type Tab } from './KProvider';
import { useAreaCounts, CategoryPicker, readF } from './filters';
import { useMine, useSavedSections, useCollections } from './collections';
import { useSearchParams, usePathname, useSelectedLayoutSegments } from 'next/navigation';

// row 119: Home, Explore, Map, Marketplace, Account; Saved moved into Account (a row at its top), Settings became Account
export const NAV: [Tab, string, 'home' | 'explore' | 'map' | 'market' | 'account'][] = [['home', '/', 'home'], ['explore', '/explorer/', 'explore'], ['map', '/map/', 'map'], ['market', '/marketplace/', 'market'], ['profile', '/account/', 'account']];
const noop = () => () => {};

/** The desktop sidebar's tabs (owner 2026-12-02): one pill glides between the items on Animate UI's selection spring,
 *  on the compositor (glide.ts), from the press on. */
function NavItems({ cur }: { cur: Tab }) {
  const { lang, c, setTab } = useK();
  const { box: nav, pill, go } = usePill('.nav-item', NAV.findIndex((n) => n[0] === cur), 'y');
  // the tab takes the selection on press, before the page arrives; prefetch brings the page in while the finger is still on its way
  return <nav ref={nav} onPointerDown={(e) => { const i = [...nav.current!.querySelectorAll('.nav-item')].indexOf((e.target as Element).closest('.nav-item')!); if (i >= 0 && e.button === 0) go(i); }}>
    <span ref={pill} className="nav-pill" aria-hidden="true" />
    {NAV.map(([key, href, icon]) => <Link key={key} className="nav-item press" href={`${langPrefix(lang)}${href}`} prefetch onClick={() => setTab(key)} aria-current={cur === key ? 'page' : undefined}><Ic n={icon} /><span>{c.nav[key]}</span></Link>)}
  </nav>;
}

// React 19.3 (the canary the App Router bundles) has addTransitionType and ViewTransition; @types/react 19.0 knows neither yet
const { addTransitionType, ViewTransition } = React as unknown as { addTransitionType?: (type: string) => void; ViewTransition?: React.ComponentType<{ update?: string; children: ReactNode }> };
/** Changes inside a page (Reset re-asking the same page, the map's code arriving) are not page changes: no crossfade. */
/**
 * The chop runs on phones too (owner 2026-12-02, r60): its cost at rest and per touch is what slowed the site (see
 * page-transition.tsx), not the sweep itself, which measured clean on Chromium 4x and WebKit.
 */

const StillPage = ({ children }: { children: ReactNode }) => (ViewTransition ? <ViewTransition update="none">{children}</ViewTransition> : <>{children}</>);
/**
 * The chop's direction (owner 2026-12-02): a page opened by a tap (a link, or a button that calls the router) is
 * 'nav-forward'; in Arabic it is 'nav-back', because forward reads from the left there and the chop's 'nav-back' sweep is
 * the one that enters from the left. Marked as a short async action so the router's own transition, started by a later
 * listener of the same click, is entangled with it and carries the type. Back (history.back, the browser's or iOS's swipe) never chops: React flushes a popstate transition at once, with
 * the sync lane, and starts no view transition for it, which also keeps iOS's own swipe animation from playing twice.
 */
function useNavDirection() {
  useEffect(() => {
    if (!addTransitionType) return;
    const onClick = (e: globalThis.MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      // held until the click has finished dispatching (a task, not a microtask: one runs between two listeners of an event)
      startTransition(async () => { addTransitionType(document.documentElement.dir === 'rtl' ? 'nav-back' : 'nav-forward'); await new Promise((done) => setTimeout(done, 0)); });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
}

/**
 * The brand mark (the خرجني pin, as the app's splash draws it) with the 5argny! arrow at its top right. On hover (a mouse),
 * a keyboard focus, or a phone tap and a pen press the arrow takes a short 5argny! flight and comes home (as the app's logo
 * does); reduced motion keeps it still.
 */
export function BrandMark({ href, label }: { href: string; label: string }) {
  const go = useRef<HTMLSpanElement>(null);
  const run = useRef<{ stop: () => void } | null>(null);
  const fly = () => {
    const el = go.current; if (!el || reduce()) return;
    // interruptible: a new press (or hover) restarts from where the arrow is, never from home
    const live = run.current ? getComputedStyle(el) : null;
    run.current?.stop();
    const m = live && live.transform !== 'none' ? new DOMMatrixReadOnly(live.transform) : null;
    const at = { x: m?.e ?? 0, y: m?.f ?? 0, s: m ? Math.hypot(m.a, m.b) : 1, o: live ? Number(live.opacity) : 1 };
    // row 72: the app's flight exactly (Chrome.tsx Logo): 200 ms up and right (10, -10), growing to 1.4 and fading out, then
    // back from small and low-left (-6, 6, scale .5) on one critically damped 450 ms spring
    let stopped = false, cur: { stop: () => void } = animate(el, { x: [at.x, 10], y: [at.y, -10], scale: [at.s, 1.4], opacity: [at.o, 0] }, { duration: 0.2, ease: [0.4, 0, 0.2, 1] });
    const me = { stop: () => { stopped = true; cur.stop(); } };
    run.current = me;
    void (cur as unknown as { finished: Promise<void> }).finished.then(() => {
      if (stopped) return;
      cur = animate(el, { x: [-6, 0], y: [6, 0], scale: [0.5, 1], opacity: [0, 1] }, spring(0, 0.45));
      return (cur as unknown as { finished: Promise<void> }).finished;
    }).then(() => { if (run.current === me) run.current = null; }, () => {}); // a stop rejects: the newer flight owns it
  };
  return <Link className="wordmark brand-mark press" href={href} aria-label={label}
    onPointerDown={(e) => { if (e.pointerType === 'touch' || e.pointerType === 'pen') fly(); }}
    onPointerEnter={(e) => { if (e.pointerType === 'mouse') fly(); }} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) fly(); }}>
    <img src="/brand/khargny-mark.svg" alt="" width={27} height={34} draggable={false} /><span className="mark-go" ref={go}><L n="navigation" /></span></Link>;
}

/** placeName(): the area, else the city, else Egypt. */
export function usePlaceName() {
  const { c, lang } = useK(), loc = useKS((s) => s.loc); const { data: cities = [] } = useCities();
  const city = loc.city ? cities.find((x) => x.slug === loc.city) : null; // loc.city is the slug; people read the name
  return loc.area || (city ? (lang === 'ar' ? city.name : city.nameEn || city.name) : loc.city) || c.location.egypt;
}
/** The location bar as the API reads it: the city row and the area's catalog key (places.region). */
export function useLocKeys() {
  const { lang } = useK(), loc = useKS((s) => s.loc);
  const { data: cities = [] } = useCities();
  const city = cities.find((x) => x.slug === loc.city) ?? null;
  const areaKey = city && loc.area ? (city.areaKeys ?? []).find((key) => (regionLabel(key, lang, city.nameEn || city.name) || key) === loc.area) ?? null : null;
  return { city, areaKey };
}

const FrameCtx = createContext<(f: Frame) => void>(() => {});
let popped = false; // a back or forward move keeps the browser's own scroll; every other move starts at the top
if (typeof window !== 'undefined') addEventListener('popstate', () => { popped = true; });

/**
 * The frame every page shares, mounted once in the layout (owner 2026-11-14): the top bar, the location bar and the sidebar
 * never unmount when you change page, so their icons and the sliding pill stay exactly as they are. The page between them
 * is the only thing that changes.
 */
export function FrameHost({ initial, children }: { initial: Frame; children: ReactNode }) {
  const [frame, setFrame] = useState(initial);
  const tab = useKS((s) => s.tab);
  const set = useCallback((f: Frame) => setFrame((was) => (was.wide === f.wide && was.noLoc === f.noLoc && was.withFilters === f.withFilters ? was : f)), []);
  const showLoc = hasLocBar(tab, frame.noLoc), showMarket = hasMarketBar(tab, usePathname());
  // one CSS variable for the sticky header's full height: every sticky column (sidebar, right rail, place card) sits below it in either scroll direction
  useLayoutEffect(() => {
    const top = document.querySelector('.chrome-top'); if (!top) return;
    const put = () => document.documentElement.style.setProperty('--chrome-h', `${top.getBoundingClientRect().height}px`);
    put(); const ro = new ResizeObserver(put); ro.observe(top); return () => ro.disconnect();
  }, []);
  // row 73 (owner, like the app): the City / Area / Category row slides away on scroll down and back on scroll up; the logo +
  // search row never moves. Only a class flips (once per change, read in a frame), the slide is a transform, and the page
  // height (--chrome-h) never changes, so nothing under it jumps
  useEffect(() => {
    const top = document.querySelector('.chrome-top'); if (!top) return;
    let last = scrollY, away = false, queued = false;
    const tick = () => {
      queued = false;
      const y = scrollY, dy = y - last; last = y;
      const next = y < 80 ? false : dy > 6 ? true : dy < -6 ? false : away;
      if (next !== away) { away = next; top.classList.toggle('loc-away', away); }
    };
    const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(tick); } };
    addEventListener('scroll', onScroll, { passive: true });
    return () => { removeEventListener('scroll', onScroll); top.classList.remove('loc-away'); };
  }, []);
  useNavDirection();
  // the page's key for the chop: the route below this layout, never the address. A place sheet on a phone pushes its own
  // address (the page under it must not move or remount) and Explore's filters live in the query (no chop for those).
  const pageKey = useSelectedLayoutSegments().join('/');
  // one showing tracker for the frame (search results in the top bar); each page opens its own inside (one visit = one scope)
  return <FrameCtx.Provider value={set}><ShowingScope>
    {/* FIXED, like the tab bar (owner 2026-11-29, row 52): outside #app, because #app carries will-change: transform on touch
        phones (and recedes under a sheet), which would make it the containing block of a fixed child. Nothing here reacts to
        scroll: no collapse, no sticky. The page below starts under it through .chrome-space (its measured height). */}
    <div className="chrome-top"><TopBar />{showLoc ? <div className="locbar-wrap"><div className="locbar-in"><LocBar withFilters={frame.withFilters} /></div></div> : showMarket ? <div className="locbar-wrap"><div className="locbar-in"><MarketBar /></div></div> : null}</div>
    <div id="app" className="shell">
      <div className={`chrome-space ${showLoc || showMarket ? 'loc' : ''}`} aria-hidden="true" />
      {/* desktop: a page without the location bar keeps its height, so the sidebar and the page start at the same place on every page */}
      {showLoc || showMarket ? null : <div className="locbar-space" aria-hidden="true" />}
      <div className={`layout ${frame.wide ? 'wide' : ''}`}>
        <Sidebar cur={tab} />
        {/* the page (column and right rail) changes with Animate UI's chop; the top bar, sidebar and tab bar stay still */}
        <PageTransition effect="chop" pageKey={pageKey} className="pt-page"><StillPage>{children}</StillPage></PageTransition>
      </div>
    </div>
  </ShowingScope></FrameCtx.Provider>;
}

/** A page: its column and (unless wide) its right rail, set into the shared frame. */
export function Shell({ cur, wide, right, noLoc, withFilters, actionbar, children }: { cur: Tab; wide?: boolean; right?: ReactNode; noLoc?: boolean; withFilters?: boolean; actionbar?: ReactNode; children: ReactNode }) {
  const { setTab } = useK();
  const setFrame = useContext(FrameCtx);
  const filters = withFilters ?? cur === 'explore';
  useLayoutEffect(() => { setTab(cur); setFrame({ wide: !!wide, noLoc: !!noLoc, withFilters: filters }); }, [cur, wide, noLoc, filters, setTab, setFrame]);
  const chrome = useSyncExternalStore(noop, () => document.getElementById('chrome'), () => null);
  useEffect(() => { if (!popped) window.scrollTo(0, 0); popped = false; }, []);
  return <ShowingScope>
    <main className="page" id="view">{children}</main>
    {wide ? null : <aside className="rail-right">{right}</aside>}
    {actionbar && chrome ? createPortal(<div className="actionbar">{actionbar}</div>, chrome) : null}
  </ShowingScope>;
}

function Sidebar({ cur }: { cur: Tab }) {
  const { lang, c } = useK();
  // the person's own collections (device id, no accounts) and the team ones they saved, each with its first photo
  const { data: mine = [] } = useMine();
  const { data: saved = [] } = useSavedSections();
  const cols = useCollections([...mine.map((m) => m.slug), ...saved.map((x) => x.key)]);
  return (
    <aside className="sidebar"><NavItems cur={cur} />
      {cols.length ? <div className="side-section"><div className="t-micro">{c.sidebar.collections}</div>{cols.map((col) => <Link key={col.id} className="side-link press" href={`${langPrefix(lang)}/c/${col.slug}/`}>{col.places[0] ? <img decoding="async" src={col.places[0].photos[0]?.s} alt="" /> : <L n="library" />}{col.title}</Link>)}</div> : null}
      <div className="side-section"><div className="t-micro">{c.settings.help}</div><Link className="side-link press" href={`${langPrefix(lang)}/contact/`}><L n="message-circle" />{c.contact.title}</Link><Link className="side-link press" href={`${langPrefix(lang)}/settings/report/`}><Ic n="flag" />{c.settings.report}</Link></div>
      <div className="side-section side-quiet"><FootLinks cls="side-link press" /></div>
    </aside>
  );
}

/** The phone tab bar (TabBar: Animate UI's BottomNavigation). It lives in the layout, so it never remounts. */
export function TabNav() {
  const { lang, c } = useK(), tab = useKS((s) => s.tab);
  const items = useMemo(() => NAV.map(([key, href, icon]) => ({ key, href: `${langPrefix(lang)}${href}`, label: c.nav[key], icon })), [lang, c]);
  return <>
    <div id="chrome" />
    <TabBar items={items} current={tab} label={c.nav.tabsAria} dir={lang === 'ar' ? 'rtl' : 'ltr'} />
  </>;
}

// the searched word stays in the bar across pages until it is cleared (proto S.q); Explore's ?q= is the truth there
let barQ = '';
// the page the search was opened from: the × on the search field returns there (no origin, e.g. a direct link: Home)
let searchOrigin: string | null = null;
const onExplore = () => /^(\/ar)?\/explorer\/?$/.test(location.pathname);
const onQPage = () => onExplore() || onMarket(); // Explore and the Marketplace list keep the search word in the address (?q=)

/**
 * The address's ?q=, read on the client. Home and Explore are cached pages (ISR): their render must not depend on the
 * request, and `useSearchParams` asks for a Suspense boundary under that rule. The word in the bar only ever mattered
 * after the page was interactive, so this tiny boundary (it draws nothing) keeps the behaviour and the cache.
 */
function UrlQuerySync({ onQuery }: { onQuery: (urlQ: string | null) => void }) {
  const urlQ = useSearchParams().get('q');
  useEffect(() => { onQuery(urlQ); }, [urlQ, onQuery]);
  return null;
}

function TopBar() {
  const { c, lang, go } = useK();
  const [urlQ, setUrlQ] = useState<string | null>(null);
  const market = useKS((s) => s.tab) === 'market'; // the Marketplace tab searches trips
  const typing = useRef(false), live = useRef<ReturnType<typeof setTimeout>>(undefined); // typing: the address is catching up with the field, never the other way
  const [q, setQ] = useState(() => barQ);
  // an Explore deep link (or a new ?q= on it) puts its word in the bar; the server render starts empty, so no mismatch
  const applyUrlQuery = useCallback((next: string | null) => {
    setUrlQ(next);
    if (onQPage()) { if (!typing.current) { barQ = (next ?? '').trim(); setQ(barQ); } } else { setQ(barQ); searchOrigin = null; }
  }, []);
  const commit = (v: string) => { barQ = v.trim(); setQ(barQ); };
  const [searching, setSearching] = useState(false);
  const [hint, setHint] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const from = useRef<{ path: string; y: number } | null>(null);
  const hintEl = useRef<HTMLSpanElement>(null);
  // the hint rolls through real examples, like a voice inviting a tap
  useEffect(() => {
    const id = setInterval(() => {
      const h = hintEl.current; if (reduce() || document.hidden || !h || q || market) return;
      animate(h, { opacity: [1, 0], transform: ['translateY(0)', 'translateY(-60%)'] }, { duration: 0.22 }).finished.then(() => { setHint((n) => n + 1); animate(h, { opacity: [0, 1], transform: ['translateY(60%)', 'translateY(0)'] }, spring(0, 0.4)); });
    }, 3200);
    return () => clearInterval(id);
  }, [q, market]);
  const enter = () => { if (searching) return; from.current = { path: location.pathname + location.search, y: scrollY }; if (!(onQPage() && urlQ)) searchOrigin = from.current.path; setSearching(true); document.querySelector('.chrome-top')?.classList.remove('compact'); };
  const exit = () => { typing.current = false; setSearching(false); input.current?.blur(); };
  const cancel = () => { const back = from.current; if (!(onQPage() && urlQ)) searchOrigin = null; exit(); setQ(barQ); if (back) requestAnimationFrame(() => scrollTo({ top: back.y, behavior: 'instant' })); };
  // the × clears the word and takes the person back to the page they started the search from (Home when there is none)
  const clear = () => {
    barQ = ''; setQ(''); haptic();
    // the Marketplace: the word goes, the person stays on the list (its other choices stay too)
    if (market) { exit(); if (onMarket() && urlQ) go(marketUrl(lang, '')); return; }
    const target = searchOrigin;
    if (searching && (!target || target === location.pathname + location.search)) { cancel(); return; }
    if (searching || (onQPage() && urlQ != null)) { searchOrigin = null; exit(); go(target ?? `${langPrefix(lang)}/`); }
  };
  useEffect(() => { document.querySelector('.chrome-top')?.classList.toggle('searching', searching); }, [searching]);
  useEffect(() => { if (!searching) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); });
  const hints = c.search.hints, ph = market ? c.market.search.placeholder : c.search.placeholder;
  return <>
    <header className="topbar"><BrandMark href={`${langPrefix(lang)}/`} label={c.nav.homeAria} />
      <Suspense fallback={null}><UrlQuerySync onQuery={applyUrlQuery} /></Suspense>
      <label className={`search gsearch ${q ? 'has-text' : ''}`}><Ic n="search" /><span className="gs-hint" aria-hidden="true"><span ref={hintEl}>{market ? ph : hints[hint % hints.length]}</span></span>
        <input ref={input} type="search" placeholder={ph} data-act="gsearch" value={q} aria-label={ph} autoComplete="off" enterKeyHint="search"
          onFocus={enter} onChange={(e) => { const v = e.target.value; setQ(v); if (market && onMarket()) { typing.current = true; clearTimeout(live.current); live.current = setTimeout(() => history.replaceState(null, '', marketUrl(lang, v.trim())), 300); } }} // the list under the suggestions filters as you type
          onKeyDown={(e) => { if (e.key === 'Enter' && market) { clearTimeout(live.current); commit(q); exit(); go(marketUrl(lang, q.trim())); } else if (e.key === 'Enter') { putRecent(q); commit(q); exit(); go(`${langPrefix(lang)}/explorer/${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`); } }} />
        <button type="button" className="gs-clear press" data-act="gs-clear" aria-label={c.search.clear} onClick={(e) => { e.preventDefault(); clear(); }}><L n="x" /></button></label>
      <button className="gs-cancel press" data-act="gs-cancel" onClick={cancel}>{c.search.cancel}</button>
    </header>
    {searching ? <SearchPanel q={q} onCancel={cancel} onGo={(term) => { if (term) { if (!market) putRecent(term); commit(term); } exit(); }} /> : null}
  </>;
}

const RECENT_KEY = 'kh.recent', OPENED_KEY = 'kh.opened';
type Opened = { slug: string; citySlug: string; name: string; s: string };
const getL = <T,>(key: string): T[] => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } };
const putRecent = (q: string) => { q = q.trim(); if (!q) return; localStorage.setItem(RECENT_KEY, JSON.stringify([q, ...getL<string>(RECENT_KEY).filter((x) => x !== q)].slice(0, 6))); };
export const putOpened = (p: KPlace) => { try { localStorage.setItem(OPENED_KEY, JSON.stringify([{ slug: p.slug, citySlug: p.citySlug, name: p.name, s: p.photos[0]?.s || '' }, ...getL<Opened>(OPENED_KEY).filter((x) => x.slug !== p.slug)].slice(0, 8))); } catch {} };

function SearchPanel({ q, onCancel, onGo }: { q: string; onCancel: () => void; onGo: (term: string) => void }) {
  const { c, lang, now, go } = useK();
  const panel = useRef<HTMLDivElement>(null);
  const market = useKS((s) => s.tab) === 'market';
  // mounted only after the search field is focused, so the browser is there
  const [top] = useState(() => document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0);
  const [recent, setRecent] = useState(() => getL<string>(RECENT_KEY));
  const [opened] = useState(() => getL<Opened>(OPENED_KEY).slice(0, 6));
  const where = usePlaceName();
  const { city } = useLocKeys(); // terms are recorded per city: an area reads its city's terms
  const { data: trending = [] } = useQuery({
    queryKey: ['search', 'trending', city?.id ?? ''], staleTime: 5 * 60_000,
    queryFn: () => apiRequest<{ terms: { term: string; searches: number }[] }>('GET', '/v1/search/trending', { params: { limit: 5, ...(city ? { cityId: city.id } : {}) } }).then((r) => r.terms).catch(() => []),
  });
  useEffect(() => {
    const p = panel.current; if (!p) return;
    animate(p, { opacity: [0, 1], transform: ['translateY(-8px) scale(.985)', 'translateY(0) scale(1)'] }, spring(0, 0.32));
    [...p.children].forEach((ch, n) => animate(ch, { opacity: [0, 1], transform: ['translateY(6px)', 'translateY(0)'] }, { ...spring(0, 0.35), delay: 0.02 * n }));
    // a touch-scroll of the suggestions puts the phone's keyboard away (passive: the scroll is never delayed), so the
    // whole dropdown is visible
    const blur = () => { const a = document.activeElement; if (a instanceof HTMLElement) a.blur(); };
    p.addEventListener('touchmove', blur, { passive: true });
    return () => p.removeEventListener('touchmove', blur);
  }, []);
  const m = moment(now);
  const chips: [string, string, string][] = [[c.moments[m.title], `${langPrefix(lang)}/explorer/?intent=${m.x.key}&when=now`, m.x.icon], [c.search.zero.openLate, `${langPrefix(lang)}/explorer/?when=tonight`, 'moon'], [c.search.zero.workFrom, `${langPrefix(lang)}/explorer/?intent=coffee`, 'laptop']];
  const body = market ? <TripResults q={q} onGo={onGo} /> : q.trim() ? <Results q={q} onGo={onGo} /> : <>
    <div className="sg-sec"><L n="sparkles" /> {c.search.zero.rightNow}</div>
    <div className="sg-chips">{chips.map(([l, h, i]) => <Link key={l} className="chip press" href={h} data-act="sg-go" onClick={() => onGo(l)}><L n={i} />{l}</Link>)}<button className="chip press" data-act="shuffle-search" onClick={() => { onGo(''); go(`${langPrefix(lang)}/`); setTimeout(() => document.querySelector<HTMLElement>('[data-act="shuffle"]')?.click(), 450); }}><L n="dices" />{c.search.zero.surprise}</button></div>
    <SearchTrending onGo={() => onGo('')} />
    {recent.length ? <><div className="sg-sec"><L n="history" /> {c.search.zero.recent}</div>{recent.map((r) => <div key={r} className="sg-row"><Link className="grow press" href={`${langPrefix(lang)}/explorer/?q=${encodeURIComponent(r)}`} data-act="sg-go" onClick={() => onGo(r)} style={{ display: 'flex', alignItems: 'center', gap: 10 }}><L n="clock" /><b>{r}</b></Link><button className="icon-btn press" aria-label={c.search.remove} data-act="sg-forget" onClick={(e) => { const row = e.currentTarget.closest('.sg-row') as HTMLElement; localStorage.setItem(RECENT_KEY, JSON.stringify(getL<string>(RECENT_KEY).filter((x) => x !== r))); animate(row, { opacity: [1, 0], transform: ['translateX(0px)', 'translateX(-12px)'] }, spring(0, 0.25)).finished.then(() => setRecent((l) => l.filter((x) => x !== r))); }}><L n="x" /></button></div>)}</> : null}
    {trending.length ? <><div className="sg-sec"><L n="flame" /> {fill(c.search.zero.trendingIn, { place: where })}</div>{trending.map((x, n) => <Link key={x.term} className="sg-row press" href={`${langPrefix(lang)}/explorer/?q=${encodeURIComponent(x.term)}`} data-act="sg-go" onClick={() => onGo(x.term)}><span className="sg-rank">{n + 1}</span><b className="grow" dir="auto">{x.term}</b><em className="sg-n">{fill(x.searches === 1 ? c.search.zero.oneSearch : c.search.zero.searches, { n: x.searches })}</em></Link>)}</> : null}
    {opened.length ? <><div className="sg-sec"><L n="eye" /> {c.search.zero.youOpened}</div><div className="sg-opened">{opened.map((p) => <Link key={p.slug} className="press" href={placeHref(p, lang)} data-act="sg-go" onClick={() => onGo('')}><img decoding="async" src={p.s} alt="" /><b dir="auto">{p.name}</b></Link>)}</div></> : null}
  </>;
  return createPortal(<>
    <div id="search-scrim" style={{ top }} onPointerDown={onCancel} />
    <div id="suggest" role="listbox" ref={panel} style={{ top: top + 6 }}>{body}</div>
  </>, document.body);
}

// "Go": the intent a query names, in the chosen place and open now, with real counts (rows at 0 are left out)
/** The dashboard's search settings (Search tab); the built-in values apply until it answers or when it fails. */
const SEARCH_DEFAULTS = { defaultCitySlug: 'cairo', suggestInCity: true, suggestOpenNow: true, suggestPlaces: true };
function useSearchSettings() {
  const { data } = useQuery({ queryKey: ['settings', 'search'], staleTime: 5 * 60_000, retry: false,
    queryFn: () => apiRequest<Partial<typeof SEARCH_DEFAULTS>>('GET', '/v1/settings/search').catch(() => ({})) });
  return { ...SEARCH_DEFAULTS, ...data };
}

/** The city suggestions speak about: the one chosen in the location bar, else the nearest to the person, else the default city. Never Egypt. */
function useSuggestionCity() {
  const loc = useKS((s) => s.loc);
  const { data: cities = [] } = useCities();
  const pos = usePosition();
  const s = useSearchSettings();
  const chosen = cities.find((x) => x.slug === loc.city);
  if (chosen) return chosen;
  const km = (x: (typeof cities)[number]) => (x.lat != null && x.lng != null && pos ? haversineKm({ lat: x.lat, lng: x.lng }, pos) : Infinity);
  const near = pos ? [...cities].sort((a, b) => km(a) - km(b))[0] : null;
  return (near && km(near) < Infinity ? near : null) ?? cities.find((x) => x.slug === s.defaultCitySlug) ?? cities.find((x) => x.slug === 'cairo') ?? null;
}

function useGo(q: string) {
  const city = useSuggestionCity();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const it = intentFor(q);
  const cats = it ? categories.filter((cat) => (it.cats as readonly string[]).includes(cat.nameEn || cat.nameAr)) : [];
  const cityId = city?.id;
  const { data: open } = useQuery({ queryKey: ['places', 'counts', 'now', city?.slug ?? ''], queryFn: () => apiRequest<{ byCategory: Record<string, number> }>('GET', '/v1/places/counts', { params: { when: 'now', city: city?.slug } }).catch(() => null), enabled: !!it, staleTime: 60_000 });
  const { data: total } = useQuery({
    queryKey: ['places', 'total', cats.map((x) => x.id).join(','), cityId ?? ''], enabled: cats.length > 0, staleTime: 5 * 60_000,
    queryFn: async () => (await Promise.all(cats.map((cat) => apiRequest<{ meta?: { total?: number } }>('GET', '/v1/places', { params: { categoryId: cat.id, limit: 1, cityId } }).then((r) => r.meta?.total ?? 0).catch(() => 0)))).reduce((a, n) => a + n, 0),
  });
  if (!it) return null;
  return { key: it.key, icon: INTENTS.find((x) => x.key === it.key)!.icon, total: total ?? null, open: open ? cats.reduce((a, cat) => a + (open.byCategory[cat.slug] ?? 0), 0) : null };
}

function SearchRow({ p, q, position, onGo, hl, onPick }: { p: KPlace; q: string; position: number; onGo: (term: string) => void; hl: (text: string) => ReactNode; onPick?: (x: MapPick) => void }) {
  const { lang } = useK();
  const ref = useRef<HTMLAnchorElement>(null);
  useShowing(ref, 'search', p.id, position, p.promo);
  return <Link ref={ref} className="sg-row press" href={placeHref(p, lang)} data-act="sg-go" onClick={(e) => { trackSearchTap(q, p.id, position); trackPromo(p.promo, p.id, 'tap'); if (onPick) { e.preventDefault(); onPick({ place: p }); return; } onGo(q); }}><span className="tile-media sg-thumb"><img decoding="async" src={p.photos[0]?.s} alt="" /></span><span className="grow"><b dir="auto">{hl(p.name)}</b><Meta p={p} /></span><Stats p={p} /></Link>;
}

/** Row 94: on the map the same rows act in the map instead of leaving it: a place, an area, or a list address (intent / see everything). */
export type MapPick = { place?: KPlace; area?: { city: string; key: string }; href?: string };
export function Results({ q, onGo, onPick }: { q: string; onGo: (term: string) => void; onPick?: (x: MapPick) => void }) {
  const { c, lang, setLoc } = useK(), loc = useKS((s) => s.loc);
  const sug = useSearchSettings(), sugCity = useSuggestionCity();
  const go = useGo(q);
  const cityName = sugCity ? (lang === 'ar' ? sugCity.name : sugCity.nameEn || sugCity.name) : '';
  const comp = go && sugCity ? ([[fill(c.search.results.intentIn, { intent: c.intents[go.key], place: cityName }), `${langPrefix(lang)}/explorer/?intent=${go.key}`, go.icon, go.total, sug.suggestInCity], [fill(c.search.results.intentOpenNow, { intent: c.intents[go.key] }), `${langPrefix(lang)}/explorer/?intent=${go.key}&when=now`, 'clock', go.open, sug.suggestOpenNow]] as [string, string, string, number | null, boolean][]).filter((r) => r[4] && (r[3] ?? 0) > 0) : [];
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const { data, isFetching, isPlaceholderData, isError, error, refetch } = useSearchPlaces({ q, limit: 20 }, { locale: lang });
  // the location bar first, then paid places, then the server's relevance order (row 215: never re-ranked by views, so an exact name stays on top)
  const inLoc = (p: KPlace) => (!loc.city || p.citySlug === loc.city) && (!loc.area || p.area === loc.area);
  const places = (data?.items ?? []).map((raw) => toK(raw as never, { cities, categories }, lang))
    .sort((a, b) => Number(inLoc(b)) - Number(inLoc(a)) || Number(b.promoted) - Number(a.promoted)).slice(0, 5);
  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[ً-ٰٟ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  const s = norm(q);
  const areas = cities.flatMap((city) => (city.areaKeys ?? []).map((key) => ({ city, key, n: regionLabel(key, lang, city.nameEn || city.name) || key }))).filter((a) => norm(a.n).includes(s)).slice(0, 3);
  // a search answer is shown: the term and the places in order (once per term and answer)
  const shown = data && !isPlaceholderData ? places.map((x) => x.id).join() : '';
  useEffect(() => { if (shown) trackSearchResults(q, shown.split(',')); }, [q, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const hl = (text: string) => { const r = highlightRange(text, q); return !r ? text : <>{text.slice(0, r[0])}<mark>{text.slice(r[0], r[1])}</mark>{text.slice(r[1])}</>; };
  // the first answer for this query: rows in the result rows' own markup; failed: what failed and Try again (the typed query stays)
  if (!data && isFetching) return <><div className="sg-sec skel" aria-hidden="true"><span className="sk">{c.search.results.places}</span></div>{[0, 1, 2].map((i) => <div key={i} className="sg-row skel" aria-hidden="true"><span className="tile-media sg-thumb"><Sk w={36} h={36} r={9} /></span><span className="grow"><b><span className="sk">Place name here</span></b><span className="meta"><span className="cat-bubble sk">Restaurants</span><span className="cat-bubble sk">Area name here</span></span></span><span className="stats">{(['eye', 'heart', 'saved'] as const).map((n) => <span key={n} className="views sk"><Ic n={n} /><span className="n">00</span></span>)}</span></div>)}</>;
  if (!data && isError) return <Failed compact error={error} retry={refetch} />;
  return <>
    {comp.length ? <><div className="sg-sec"><L n="navigation" /> {c.search.results.go}</div>{comp.map(([l, h, i, n]) => <Link key={h} className="sg-row sg-comp press" href={h} data-act="sg-go" onClick={(e) => { if (sugCity && loc.city !== sugCity.slug) setLoc({ city: sugCity.slug, area: null }); if (onPick) { e.preventDefault(); onPick({ href: h }); return; } onGo(q); }}><span className="sg-ic"><L n={i} /></span><b className="grow">{l}</b><em className="sg-n"><i className="live" />{n}</em></Link>)}</> : null}
    {places.length && sug.suggestPlaces ? <><div className="sg-sec"><L n="map-pin" /> {c.search.results.places}</div>{places.map((p, i) => <SearchRow key={p.id} p={p} q={q} position={i + 1} onGo={onGo} hl={hl} onPick={onPick} />)}</> : null}
    {areas.length ? <><div className="sg-sec"><L n="map" /> {c.search.results.areas}</div>{areas.map((a) => <Link key={a.city.id + a.key} className="sg-row press" href={`${langPrefix(lang)}/explorer/`} data-act="sg-area" onClick={(e) => { if (onPick) { e.preventDefault(); onPick({ area: { city: a.city.slug, key: a.key } }); return; } onGo(a.n); setLoc({ city: a.city.slug, area: a.n }); }}><span className="sg-ic"><Gov name={a.city.slug} fallback={<L n="map-pin" />} /></span><span className="grow"><b>{hl(a.n)}</b><span className="t-small">{lang === 'ar' ? a.city.name : a.city.nameEn || a.city.name}</span></span></Link>)}</> : null}
    {places.length || areas.length || comp.length
      ? <Link className="sg-row sg-all press" href={`${langPrefix(lang)}/explorer/?q=${encodeURIComponent(q.trim())}`} data-act="sg-go" onClick={(e) => { if (onPick) { e.preventDefault(); onPick({ href: `/explorer/?q=${encodeURIComponent(q.trim())}` }); return; } onGo(q); }}><L n="search" /><span className="grow">{fill(c.search.results.seeEverything, { q: q.trim() })}</span><L n="arrow-right" /></Link>
      : <div className="empty" style={{ padding: 18 }}><L n="search-x" /><p className="t-head">{fill(c.search.results.nothing, { q: q.trim() })}</p><Link className="btn secondary press" href={`${langPrefix(lang)}/explorer/`} data-act="sg-go" onClick={(e) => { if (onPick) { e.preventDefault(); onPick({ href: '/explorer/' }); return; } onGo(''); }}>{c.states.search.action}</Link></div>}
  </>;
}

/** Views in the last 30 days per city or area (GET /v1/aggregates/views): one request for a whole sheet, asked before it opens. */
function useGroupViews(kind: 'city' | 'area', ids: string[]) {
  return useQuery({
    queryKey: ['aggregates', 'views', kind, ids.join(',')], enabled: ids.length > 0, staleTime: 5 * 60_000,
    queryFn: () => apiRequest<Record<string, number>>('GET', '/v1/aggregates/views', { params: { kind, ids: ids.join(',') } }).catch(() => null),
  }).data;
}
/** A city or area row's numbers (proto Options): views in the last 30 days and how many places. Hidden until known. */
function LocNums({ v, count }: { v?: number | null; count?: number | null }) {
  const { c } = useK();
  return <>{v != null ? <span className="gv" title={c.stats.viewsGroup}><Ic n="eye" />{k(v)}</span> : null}{count != null ? <span className="t-small">{count}</span> : null}</>;
}
type City = NonNullable<ReturnType<typeof useCities>['data']>[number];
const cityLabel = (x: City, lang: string) => (lang === 'ar' ? x.name : x.nameEn || x.name);
function LocOption({ on, icon, label, act, then, nums }: { on: boolean; icon: ReactNode; label: string; act: string; then: () => void; nums?: ReactNode }) {
  const { closeTop } = useK();
  // a choice closes the sheet at once, then applies
  return <button className="option press" role="radio" aria-checked={on} data-act={act} onClick={() => { haptic(); closeTop(); then(); }}>{icon}<span className="grow">{label}</span>{nums}<Ic n="check" cls="check" /></button>;
}
/** The Area sheet of one city: places per area in one request, areas with the most places first. */
function AreaSheet({ city, pick }: { city: City; pick?: WherePick }) {
  const { setLoc: setPage, c, lang } = useK(), loc = useKS((s) => s.loc);
  // Surprise me (row 103) picks into its own choice (an area KEY), never the page's location
  const setLoc = (l: { city: string; area: string | null }) => (pick ? pick.set(l.city, l.area) : setPage(l));
  const counts = useAreaCounts(city.id), ids = city.areaKeys ?? [], views = useGroupViews('area', ids);
  const keys = [...ids].sort((a, b) => (counts?.[b] ?? -1) - (counts?.[a] ?? -1)), here = pick ? (pick.value.city === city.slug ? pick.value.area : null) : loc.city === city.slug ? loc.area : null;
  return <div role="radiogroup">
    <LocOption on={!here} icon={<L n="layers" />} label={c.location.allAreas} act="pick-area" then={() => setLoc({ city: city.slug, area: null })} nums={<LocNums count={city.visiblePlacesCount} />} />
    {keys.map((key) => { const n = regionLabel(key, lang, city.nameEn || city.name) || key; return <LocOption key={key} on={here === (pick ? key : n)} icon={<L n="map-pin" />} label={n} act="pick-area" then={() => setLoc({ city: city.slug, area: pick ? key : n })} nums={<LocNums v={views?.[key]} count={counts ? counts[key] ?? 0 : null} />} />; })}
  </div>;
}
/** The City sheet: cities by most places (they carry their counts, so the order never changes). Opened from the Area pill
 *  with no city yet (`thenArea`), a pick opens that city's areas next. */
export type WherePick = { value: { city: string | null; area: string | null }; set: (city: string | null, area: string | null) => void };
export function CitySheet({ thenArea, pick }: { thenArea: boolean; pick?: WherePick }) {
  const { setLoc: setPage, c, lang, toast, openSheet } = useK(), page = useKS((s) => s.loc);
  const loc = pick ? pick.value : page;
  const setLoc = (l: { city: string | null; area: string | null }) => (pick ? pick.set(l.city, l.area) : setPage(l));
  const { data: cities = [] } = useCities(), views = useGroupViews('city', cities.map((x) => x.id));
  const byCount = [...cities].sort((a, b) => (b.visiblePlacesCount ?? -1) - (a.visiblePlacesCount ?? -1));
  const egypt = cities.length && cities.every((x) => typeof x.visiblePlacesCount === 'number') ? cities.reduce((a, x) => a + x.visiblePlacesCount!, 0) : null;
  return <div role="radiogroup">
    <LocOption on={!loc.city} icon={<L n="map" />} label={c.location.allEgypt} act="pick-city" then={() => setLoc({ city: null, area: null })} nums={<LocNums count={egypt} />} />
    {byCount.map((x) => { const n = cityLabel(x, lang); return <LocOption key={x.id} on={x.slug === loc.city} icon={<Gov name={x.slug} fallback={<Ic n="pin" />} />} label={n} act="pick-city"
      then={() => { setLoc({ city: x.slug, area: null }); if (thenArea || (pick && x.areaKeys?.length)) openSheet(fill(c.location.areaSheet, { city: n }), <AreaSheet city={x} pick={pick && { ...pick, value: { city: x.slug, area: null } }} />); else if (!pick) toast(fill(c.location.cityPicked, { city: n })); }}
      nums={<LocNums v={views?.[x.id]} count={x.visiblePlacesCount} />} />; })}
  </div>;
}

/**
 * The 3rd dropdown (owner 2026-11-29, row 34): it IS the categories picker — the same one the Mood round renamed —
 * labelled Category again while the mood copy and this component's mood names stay for later. Its sheet lists our
 * default category names exactly as Filters did (the intents, then "All categories"); a pick writes the same
 * ?intent / ?cat Filters writes and closes the sheet. On Home it opens Explore with that choice; on Explore it
 * re-ranks in place.
 */
function MoodPill({ explore }: { explore: boolean }) {
  const { c, lang, openSheet, go, dismissAll } = useK();
  const sp = useSearchParams();
  const { data: categories = [] } = useCategories();
  const intentKey = sp.get('intent') || '', catKey = sp.get('cat') || '';
  const intent = INTENTS.find((x) => x.key === intentKey);
  const cat = catKey ? categories.find((x) => (x.nameEn || x.nameAr) === catKey || x.slug === catKey || x.id === catKey) : null;
  const catLabel = cat ? (lang === 'ar' ? cat.nameAr : cat.nameEn || cat.nameAr) || cat.slug : catKey;
  const openNow = readF(sp).when === 'now'; // r78: the Filters sheet's own state, shown on the chip too
  const label = intent ? c.intents[intent.key] : cat ? catLabel : c.location.category;
  const icon = intent ? intent.icon : cat ? catIcon(cat.nameEn || '') : 'party-popper'; // row 137: Activity's own icon
  const inPlace = () => explore || !!document.querySelector('.map-page'); // row 154: on the Map page the choice filters the map in place, it never leaves for Explore
  const setOpenNow = (on: boolean) => { // the switch applies at once where the page filters in place
    const q = new URLSearchParams(location.search);
    if (on) q.set('when', 'now'); else q.delete('when'); q.delete('open'); if (q.get('sort') === 'open') q.delete('sort');
    history.replaceState(null, '', `${location.pathname}${q.toString() ? '?' + q : ''}`);
  };
  const apply = (next: { intent: string; cat: string; open: boolean }) => {
    if (inPlace()) {
      const q = new URLSearchParams(location.search);
      q.delete('intent'); q.delete('cat');
      if (next.intent) q.set('intent', next.intent);
      if (next.cat) q.set('cat', next.cat);
      history.replaceState(null, '', `${location.pathname}${q.toString() ? '?' + q : ''}`);
    } else {
      const qs = [next.intent && `intent=${next.intent}`, !next.intent && next.cat && `cat=${encodeURIComponent(next.cat)}`, next.open && 'when=now'].filter(Boolean).join('&');
      go(`${langPrefix(lang)}/explorer/${qs ? '?' + qs : ''}`);
    }
  };
  return <button className={`loc-pill press ${intent || cat || openNow ? 'on' : ''}`} data-act="mood" aria-haspopup="dialog" aria-label={c.location.category}
    onClick={() => openSheet(c.location.category, <CategoryPicker intent={intentKey} cat={catKey} onPick={(next) => { haptic(); dismissAll(() => apply(next)); }} onOpen={inPlace() ? setOpenNow : undefined} />)}>
    <L n={icon} /><b>{label}</b>{openNow ? <L n="clock" cls="loc-open" /> : null}<L n="chevron-down" cls="chev" /></button>;
}
/** The Mood pill reads ?intent/?cat with useSearchParams, which a kept (statically rendered) page loads inside a boundary. */
function MoodSlot({ explore }: { explore: boolean }) {
  const { c } = useK();
  return <Suspense fallback={<button className="loc-pill press" data-act="mood" aria-haspopup="dialog"><L n="party-popper" /><b>{c.location.category}</b><L n="chevron-down" cls="chev" /></button>}><MoodPill explore={explore} /></Suspense>;
}

/** Reset (owner 2026-11-29, row 51; it lived here until eff77c8): shown with a quick spring while a city, an area, a category
 *  or any filter is set, gone when nothing is; one tap clears them all. Under reduced motion it appears without the spring. */
const RESET_KEYS = ['intent', 'cat', 'when', 'f', 'open', 'badge', 'q'];
function ResetPill({ cls }: { cls: string }) {
  const { c, setLoc, go, toast } = useK(), loc = useKS((s) => s.loc), sp = useSearchParams();
  const on = !!(loc.city || loc.area || RESET_KEYS.some((k) => sp.get(k))); // row 66: Popular / Nearest are not filters: they never show Reset
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { if (on && ref.current && !reduce()) animate(ref.current, { opacity: [0, 1], transform: ['scale(.6)', 'scale(1)'] }, spring(0.25, 0.32)); }, [on]);
  if (!on) return null;
  const reset = (e: MouseEvent<HTMLButtonElement>) => {
    const ic = e.currentTarget.querySelector('.lucide'); if (ic && !reduce()) animate(ic, { transform: ['rotate(0deg)', 'rotate(-360deg)'] }, spring(0, 0.5));
    haptic();
    setTimeout(() => { setLoc({ city: null, area: null }); const keep = new URLSearchParams(location.search); RESET_KEYS.forEach((k) => keep.delete(k)); go(`${location.pathname}${keep.toString() ? '?' + keep : ''}`); toast(c.location.cleared); }, reduce() ? 0 : 220);
  };
  return <button ref={ref} className={`${cls} reset-btn press`} data-act="reset-all" aria-label={c.location.reset} onClick={reset}><L n="rotate-ccw" /><span className="reset-txt">{c.location.resetBtn}</span></button>;
}
/** The Reset pill reads the address with useSearchParams, which a kept (statically rendered) page loads inside a boundary. */
// row 58 (owner): it sits beside the Filters button on Explore, not in the City / Area / Category bar
export const ResetSlot = ({ cls }: { cls: string }) => <Suspense fallback={null}><ResetPill cls={cls} /></Suspense>;

/** ONE location bar, pinned under the top bar on Home, Explore and Marketplace: the three dropdowns City, Area, Category (row 34; the Mood naming stays in the copy and code for later)
 *  (owner 2026-11-26; the chip rail is gone and Filters/Reset live under the count on Explore). */
export function LocBar({ withFilters, inMap }: { withFilters: boolean; inMap?: boolean }) {
  const { c, lang, openSheet } = useK(), loc = useKS((s) => s.loc);
  const { data: cities = [] } = useCities();
  const city = cities.find((x) => x.slug === loc.city || (x.nameEn || x.name) === loc.city);
  const cityName = city ? cityLabel(city, lang) : null;
  useGroupViews('city', cities.map((x) => x.id)); useGroupViews('area', city?.areaKeys ?? []); useAreaCounts(city?.id); // asked now, so the sheets open with their numbers
  const openCity = (thenArea: boolean) => openSheet(c.location.citySheet, <CitySheet thenArea={thenArea} />);
  const openArea = (cty: City) => openSheet(fill(c.location.areaSheet, { city: cityLabel(cty, lang) }), <AreaSheet city={cty} />);
  return (
    <div className={`locbar${inMap ? ' in-map' : ''}`} role="group" aria-label={c.location.aria}>
      <button className={`loc-pill press ${loc.city ? 'on' : ''}`} data-act="city" aria-haspopup="dialog" onClick={() => openCity(false)}>{loc.city ? <Gov name={loc.city} fallback={<L n="map-pin" />} /> : <L n="map" />}<b>{cityName || c.location.allEgypt}</b><L n="chevron-down" cls="chev" /></button>
      <button className={`loc-pill press ${loc.area ? 'on' : ''}`} data-act="area" aria-haspopup="dialog" onClick={() => (city ? openArea(city) : openCity(true))}><L n="map-pin" /><b>{loc.area || (loc.city ? c.location.allAreas : c.location.area)}</b><L n="chevron-down" cls="chev" /></button>
      <MoodSlot explore={withFilters} />
    </div>
  );
}
