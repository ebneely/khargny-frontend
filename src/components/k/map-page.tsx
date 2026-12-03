'use client';
// The Map tab (row 119): today's map sheet as a page of its own. The chunk with map-view and gl-map (MapKit JS loads on the first map build)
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
      const bar = document.querySelector('.bnav') as HTMLElement | null, el = page.current; if (!el) return;
      const top = bar && bar.getClientRects().length && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : null;
      const h = el.getBoundingClientRect().bottom;
      if (top == null || top >= h) el.style.removeProperty('--tab-clear'); else el.style.setProperty('--tab-clear', `${Math.ceil(h - top + 12)}px`);
    };
    fit(); const t = setTimeout(fit, 400);
    addEventListener('resize', fit); visualViewport?.addEventListener('resize', fit);
    return () => { clearTimeout(t); removeEventListener('resize', fit); visualViewport?.removeEventListener('resize', fit); };
  }, []);
  // row 220: the top bar is hidden on this page, so the logo sits on the map itself
  return <Shell cur="map" wide noLoc><div className="map-brand"><BrandMark href={`${langPrefix(lang)}/`} label={c.nav.homeAria} /></div><div ref={page} className="map-page"><MapSheet /></div></Shell>;
}
