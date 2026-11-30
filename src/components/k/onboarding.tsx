'use client';
// The intro for a new guest (row 122): the app's five pages, shown once on the first page load, then `kh.onboarded`.
// Only this small gate is in the page's bundle; the flow itself (onboarding-flow.tsx) is fetched when it is needed.
// Never rendered on the server (the gate mounts after hydration, so the SEO HTML is unchanged), never for automation or
// crawlers, never on the Map, Account or legal pages or a form. Account > "Show the intro again" calls showOnboarding.
// While it is open <html data-intro> is set, and the love-gesture tip and the get-app sheet wait (they read it).
import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react';

const KEY = 'kh.onboarded';
const SKIP = /^(\/ar)?\/(map|account|settings|privacy|contact|trips)(\/|$)|\/(correct|report)\/?$/;
const BOT = /bot|crawl|spider|lighthouse|headless|prerender/i;
// a chunk that fails to load (offline) just means no intro this time: it is not remembered, the tips are released
const Flow = lazy(() => import('./onboarding-flow').catch(() => { set(false); return { default: () => null }; }));

let open = false;
/** The six photos, fetched as soon as the intro is wanted (alongside its chunk), so no page shows an empty card. */
export let photosReady: Promise<unknown> = Promise.resolve();
const fetchPhotos = () => {
  photosReady = Promise.race([
    Promise.all([1, 2, 3, 4, 5, 6].map((n) => { const i = new Image(); i.src = `/images/intro/h${n}.jpg`; return i.decode().catch(() => {}); })),
    new Promise((r) => setTimeout(r, 1500)), // slow network: show it anyway
  ]);
};
const subs = new Set<() => void>();
const set = (v: boolean) => {
  open = v;
  const d = document.documentElement.dataset;
  if (v) { d.intro = '1'; fetchPhotos(); } else { delete d.intro; d.introEnd = String(Date.now()); window.dispatchEvent(new Event('kh-intro-end')); }
  subs.forEach((f) => f());
};
/** Account > Show the intro again. */
export const showOnboarding = () => { try { localStorage.removeItem(KEY); } catch {} set(true); };
/** Finishing, skipping or Esc: remembered for good. */
export const closeOnboarding = () => { try { localStorage.setItem(KEY, '1'); } catch {} set(false); };

export function Onboarding() {
  const on = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => open, () => false);
  useEffect(() => {
    if (navigator.webdriver || BOT.test(navigator.userAgent) || SKIP.test(location.pathname)) return;
    try { if (localStorage.getItem(KEY)) return; } catch { return; }
    set(true);
  }, []);
  return on ? <Suspense fallback={null}><Flow /></Suspense> : null;
}
