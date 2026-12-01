'use client';
// The Map tab (row 119): today's map sheet as a page of its own. The chunk with map-view and gl-map (maplibre-gl rides in its own)
// is fetched with this page, never on another tab's first load.
import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { langPrefix } from '@5argny/core/rules/locale';
import { BrandMark, Shell } from './Shell';
import { useK } from './KProvider';

const MapSheet = dynamic(() => import('./map-view').then((m) => m.MapSheet), {
  ssr: false,
  loading: () => <div className="map-sheet-load" aria-busy="true"><span className="sk" aria-hidden="true">…</span></div>,
});

export function MapPage() {
  const { c, lang } = useK();
  // row 149: the bottom pieces sit 12 px above the REAL tab bar, measured, not a fixed 78 px (iPhone Safari lifts the bar higher)
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fit = () => {
      const bar = document.querySelector('.gbar') as HTMLElement | null, el = page.current; if (!el) return;
      const top = bar && bar.getClientRects().length && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : null;
      const h = el.getBoundingClientRect().bottom;
      if (top == null || top >= h) el.style.removeProperty('--tab-clear'); else el.style.setProperty('--tab-clear', `${Math.ceil(h - top + 12)}px`);
    };
    fit(); const t = setTimeout(fit, 400);
    addEventListener('resize', fit); visualViewport?.addEventListener('resize', fit);
    return () => { clearTimeout(t); removeEventListener('resize', fit); visualViewport?.removeEventListener('resize', fit); };
  }, []);
  // row 219: leaving the page fades it out (the reverse of its entrance) while the next page loads; the bars and the logo stay put.
  // Not cancelled when the link keeps the map mounted (a place over it): the class comes off after 900 ms.
  useEffect(() => {
    const el = page.current; if (!el) return;
    let t: ReturnType<typeof setTimeout>;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || el.contains(a) || a.closest('.place-over') || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname) return;
      el.classList.add('map-leaving'); clearTimeout(t); t = setTimeout(() => el.classList.remove('map-leaving'), 900);
    };
    document.addEventListener('click', onClick);
    return () => { clearTimeout(t); document.removeEventListener('click', onClick); };
  }, []);
  // row 220: the top bar is hidden on this page, so the logo sits on the map itself
  return <Shell cur="map" wide noLoc><div className="map-brand"><BrandMark href={`${langPrefix(lang)}/`} label={c.nav.homeAria} /></div><div ref={page} className="map-page"><MapSheet /></div></Shell>;
}
