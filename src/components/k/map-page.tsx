'use client';
// The Map tab (row 119): today's map sheet as a page of its own. The chunk with map-view and gl-map (maplibre-gl rides in its own)
// is fetched with this page, never on another tab's first load.
import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { Shell } from './Shell';

const MapSheet = dynamic(() => import('./map-view').then((m) => m.MapSheet), {
  ssr: false,
  loading: () => <div className="map-sheet-load" aria-busy="true"><span className="sk" aria-hidden="true">…</span></div>,
});

export function MapPage() {
  // row 130: an invisible 2 px page scroll as the Map opens (the page is 4 px taller than the screen on phones), the old signal
  // for iPhone Safari to tuck its bar away; newer Safari may only do it on a real swipe, which the extra height also allows
  useEffect(() => { const t = setTimeout(() => scrollTo({ top: 2, behavior: 'instant' as ScrollBehavior }), 350); return () => clearTimeout(t); }, []);
  return <Shell cur="map" wide noLoc><div className="map-page"><MapSheet /></div></Shell>;
}
