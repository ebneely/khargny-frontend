'use client';
// The five tab pages stay mounted after their first visit (owner 2026-12-03: a tab tap cost ~700 ms of main thread because the
// page and the map were rebuilt every time). The router still drives everything: the address, back and forward, deep links and
// the server-rendered HTML are Next's. Only the page it is leaving is kept instead of dropped, inside React's <Activity>
// hidden mode: its DOM stays (display: none), its effects, timers and observers stop, its state and scroll stay.
//
// Why not Next's own cacheComponents: it keeps only the last 3 routes (five tabs need five), and it forbids the
// `revalidate` / `dynamic` route config that Home, Explore and every ISR page here rely on.
//
// How a kept page keeps rendering its own route: the router hands the layout ONE live `children` element that always draws
// the current route. A page that is no longer current is drawn from the copy taken the last time it was current, inside
// the router contexts of that moment (layout tree, path, query, params), so it neither shows the new route nor reads the
// new address. Those contexts come from next/dist (internal): if a Next upgrade renames them the build fails loudly.
import * as React from 'react';
import { useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePathname, useRouter, useSelectedLayoutSegments } from 'next/navigation';
import { LayoutRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext, PathParamsContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { bare, langPrefix } from '@5argny/core/rules/locale';
import { useK } from './KProvider';
import { MAP_ON } from './map-on';
import { PageTransition } from '@/components/animate-ui/components/page-transition';

// React 19.2 (bundled by the App Router) has Activity; @types/react 19.0 does not know it yet
const { Activity } = React as unknown as { Activity: React.ComponentType<{ mode: 'visible' | 'hidden'; children: ReactNode }> };

const TABS = new Set(['/', '/explorer', '/map', '/marketplace', '/account']);
/** The tab page an address is (its path only, no deeper address), else null. */
export const tabPageOf = (path: string | null) => { const p = bare(path || '/').replace(/\/+$/, '') || '/'; return TABS.has(p) ? p : null; };
// The current page is read from the router's own route, never from the address: a place sheet on a phone pushes its own address
// over the page under it, and that page must stay where it is.
// The Map page is NOT kept (owner 2026-12-03, live bug): its MapLibre map hidden in Activity crashed/froze iPhone Safari, so no tab
// tap went anywhere. It is built on each visit and dropped when left, as before r75; the other four tabs stay kept.
const KEPT = new Set([...TABS].filter((p) => p !== '/map'));
const tabOfRoute = (segments: string[]) => { const p = '/' + segments.join('/'); return segments.length < 2 && KEPT.has(p) ? p : null; };

type Layout = React.ContextType<typeof LayoutRouterContext>;
type Snap = { children: ReactNode; layout: Layout; off: Layout; path: string | null; search: React.ContextType<typeof SearchParamsContext>; params: React.ContextType<typeof PathParamsContext> };

export function KeepAlive({ pageKey, children }: { pageKey: string; children: ReactNode }) {
  const path = usePathname();
  const tab = tabOfRoute(useSelectedLayoutSegments());
  const layout = useContext(LayoutRouterContext), search = useContext(SearchParamsContext), params = useContext(PathParamsContext);
  const { lang } = useK(), router = useRouter();
  // once the first page has settled, the other tabs' routes and code are fetched one idle moment at a time, so the first tap on a tab
  // waits for nothing (the Map's own heavy chunk stays lazy: it comes with the first Map visit)
  useEffect(() => {
    const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 5000 }) : setTimeout(f, 1500));
    const steps = [...[...TABS].filter((p) => MAP_ON || p !== '/map').map((p) => () => router.prefetch(`${langPrefix(lang)}${p === '/' ? '/' : p + '/'}`)), () => import('./explore'), () => import('./market'), ...(MAP_ON ? [() => import('./map-page')] : []), () => import('./settings')];
    let n = 0, stopped = false;
    const next = () => { if (stopped || n >= steps.length) return; void Promise.resolve(steps[n++]()).catch(() => {}); idle(next); };
    idle(next);
    return () => { stopped = true; };
  }, [lang, router]);
  const live: Snap = { children, layout, off: layout && { ...layout, isActive: false }, path, search, params };
  const kept = useRef(new Map<string, Snap>()); // visited tab pages, in order of first visit; only committed renders write (below)
  // shortcut: nothing evicts a kept page (five at most, a page and its data are small next to the map); upgrade if the tab list grows
  useLayoutEffect(() => {
    if (!tab) return;
    // a sheet over the page changes the address and the query: the copy keeps the page's own
    const was = kept.current.get(tab), own = tabPageOf(path) === tab;
    kept.current.set(tab, was && !own ? { ...live, path: was.path, search: was.search } : live);
  });
  // row 32: the page scroll is the window's, one shared by every tab page, and Next scrolls it to the top on each
  // navigation, so a kept page came back at the top. Where each tab is scrolled to is kept from the window's own
  // scroll events, not read at the moment of the switch: the page transition (React ViewTransition) clamps the
  // scroller for its snapshot during the commit, and what window.scrollY reads there is not where the person was.
  // The saved place is put back when the tab is current again, before the frame paints. A first visit has nothing
  // saved (the top, as always); a tap on the tab already current keeps today's behavior (its own scroll-to-top
  // arrives as an event and re-saves itself); the Map is never kept, so it always starts fresh at the top.
  const scrollAt = useRef(new Map<string, number>());
  const curTab = useRef<string | null>(null);
  const raf = useRef(0);
  useEffect(() => {
    const save = () => { if (curTab.current) scrollAt.current.set(curTab.current, window.scrollY); };
    addEventListener('scroll', save, { passive: true });
    return () => removeEventListener('scroll', save);
  }, []);
  useLayoutEffect(() => {
    const from = curTab.current; curTab.current = tab;
    if (from === tab) return;
    const back = tab ? scrollAt.current.get(tab) : undefined;
    if (back == null) return;
    window.scrollTo(0, back); // no smooth: the page is simply where it was
    // Next resets the window for the navigation after this commit's effects; have the last word before the paint
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => window.scrollTo(0, back));
  });
  // the kept pages are read in the render that hides them: they were written when they were last current
  const tabs = [...kept.current.keys()];
  if (tab && !tabs.includes(tab)) tabs.push(tab);
  return <>
    {tabs.map((t) => <Slot key={t} on={t === tab} s={t === tab ? live : kept.current.get(t)!} />)}
    {/* any other address (a place, a collection, contact): drawn live and dropped when left, as before */}
    {tab ? null : <PageTransition pageKey={pageKey} className="pt-page">{children}</PageTransition>}
  </>;
}

// One element tree for a tab whether it is current or not (so React keeps its state); only the values it reads differ.
function Slot({ on, s }: { on: boolean; s: Snap }) {
  return <Activity mode={on ? 'visible' : 'hidden'}>
    <PageTransition pageKey="tab" className="pt-page" data-off={on ? undefined : ''}>
      <LayoutRouterContext.Provider value={on ? s.layout : s.off}>
        <PathnameContext.Provider value={s.path}>
          <SearchParamsContext.Provider value={s.search}>
            <PathParamsContext.Provider value={s.params}>{s.children}</PathParamsContext.Provider>
          </SearchParamsContext.Provider>
        </PathnameContext.Provider>
      </LayoutRouterContext.Provider>
    </PageTransition>
  </Activity>;
}
