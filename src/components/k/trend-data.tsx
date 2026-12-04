'use client';
/* eslint-disable @next/next/no-img-element -- the prototype's <img> markup, ported as is (photos come from the storage CDN in their sizes) */
// Trending data shared by the right rail card and the Search zero state (rows 217, 218).
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { fill } from '@5argny/core/copy';
import { apiRequest } from '@/lib/api/client';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { L, Ic } from './icons';
import { FrameImg } from './frame-img';
import { k } from './rules';
import { placeHref, toK } from './data';
import { useLocKeys, usePlaceName } from './Shell';
import { useK } from './KProvider';

export type TrendWin = '10m' | '24h' | '7d';
export type TrendLive = { taps: number; views: number };
type Raw = { id: string; taps10?: number; views10?: number; views?: number };

/** The last 10 minutes; when nothing happened anywhere (empty list) the last 24 hours with `quiet` set. */
export async function fetchTrending(win: TrendWin, city: string | undefined, area: string | undefined, limit: number) {
  const get = (window: TrendWin) => apiRequest<{ places: Raw[] }>('GET', '/v1/places/trending', { params: { window, limit, ...(city ? { city } : {}), ...(area ? { area } : {}) } }).then((r) => r.places).catch(() => null);
  const first = await get(win);
  if (win !== '10m' || first?.length) return { places: first ?? [], quiet: false };
  return { places: (await get('24h')) ?? [], quiet: first !== null };
}

export function useTrendList(win: TrendWin | null, limit: number) {
  const { lang } = useK();
  const { city, areaKey } = useLocKeys();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const q = useQuery({
    queryKey: ['places', 'trending', win ?? '', city?.slug ?? '', areaKey ?? '', limit], enabled: !!win, staleTime: win === '10m' ? 30_000 : 60_000,
    queryFn: () => fetchTrending(win!, city?.slug, areaKey ?? undefined, limit),
  });
  const raw = q.data?.places;
  const places = raw?.length ? raw.map((r) => toK(r as never, { cities, categories }, lang)) : null;
  const live = new Map<string, TrendLive>((raw ?? []).map((r) => [r.id, { taps: r.taps10 ?? 0, views: r.views10 ?? 0 }]));
  const views = new Map<string, number>((raw ?? []).map((r) => [r.id, r.views ?? 0]));
  return { places, live, views, quiet: !!q.data?.quiet, loading: q.isPending && !!win };
}

/** The compact Trending block of the Search zero state: top 5, the same rows as the card. Phones only (desktop keeps the card). */
export function SearchTrending({ onGo }: { onGo: () => void }) {
  const { c, lang } = useK();
  const where = usePlaceName();
  const t = useTrendList('10m', 5);
  const rows = t.places?.filter((p) => p.photos.length).slice(0, 5);
  if (!t.loading && !rows?.length) return null;
  return <div className="sg-trend phone-only"><div className="sg-sec"><L n="flame" /> {c.trending.title} <span className="t-small">{fill(c.trending.in, { place: where })}</span></div>
    {t.loading ? Array.from({ length: 5 }, (_, i) => <div key={i} className="sg-row sg-trend-skel" aria-hidden="true" />) : null}
    {rows?.map((p, i) => { const l = t.live.get(p.id); return <Link key={p.id} className="sg-row press" href={placeHref(p, lang)} data-act="sg-go" onClick={onGo}><span className="sg-rank">{i + 1}</span><FrameImg f={p.photos[0]?.f} decoding="async" src={p.photos[0]?.s} alt="" />
      <span className="grow"><b dir="auto">{p.name}</b><span className="trend-stat">{t.quiet || !l ? <span><Ic n="eye" />{k(t.views.get(p.id) ?? 0)}</span> : <span><i className="live" />{fill(c.trending.liveTaps, { n: l.taps })} · {fill(c.trending.liveViews, { n: l.views })}</span>}</span></span></Link>; })}
    {t.quiet && rows?.length ? <p className="t-small sg-quiet">{c.trending.quiet}</p> : null}</div>;
}
