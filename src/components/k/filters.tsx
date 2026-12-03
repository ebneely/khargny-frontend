'use client';
// Explore's filter state and the Filters sheet (proto app.js readF/FiltersBody/FiltersFoot/refreshFilters).
// The state lives in the URL (?intent ?cat ?when ?f=amenityId,band:N ?q ?sort ?badge) so the query is kept on reload and Back.
import { useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { langPrefix } from '@5argny/core/rules/locale';
import { useQuery } from '@tanstack/react-query';
import { animate } from 'motion';
import { fill } from '@5argny/core/copy';
import { amenityIcons, amenityIconFallback } from '@5argny/core/icons';
import { apiRequest } from '@/lib/api/client';
import { normalizePlaceList } from '@/lib/api/normalize-place-list';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { useAmenities } from '@/lib/api/hooks/use-taxonomy';
import { regionLabel } from '@/lib/egypt-regions';
import { L, Ic } from './icons';
import { catIcon } from './place';
import { CatTile, tileShown, type TileCount } from './cat-tile';
import { searchNormalize } from '@5argny/core/rules';
import { Btn, Seg } from './bits';
import { INTENTS } from './rules';
import { useK, useKS, haptic, spring } from './KProvider';
import { catTotals, catTotalsKey, COVER_PHOTOS } from './data';
import { usePosition, nearParam } from './near';

export type When = '' | 'now' | 'tonight' | 'weekend';
/** The list order. Popular and Nearest are on the Explore row; Open first lives inside Filters (owner 2026-11-26). */
const SHOW_MOODS = false;
export type Sort = 'popular' | 'near';
export const SORTS: Sort[] = ['popular', 'near'];
export type F = { intent: string; cat: string; when: When; filters: Set<string>; sort: Sort; open: boolean };
export const WHENS: When[] = ['', 'now', 'tonight', 'weekend'];

export function readF(q: URLSearchParams): F {
  const when = q.get('when') as When, sort = q.get('sort');
  // row 96 (owner): the switch is "Open now" (only open places, the server's when=now); open places are always listed
  // first anyway. Old ?open=1 and ?sort=open addresses mean Open now
  const openNow = q.get('open') === '1' || sort === 'open';
  return { intent: q.get('intent') || '', cat: q.get('cat') || '', when: WHENS.includes(when) && when ? when : openNow ? 'now' : '', filters: new Set((q.get('f') || '').split(',').filter(Boolean)), sort: sort === 'near' ? 'near' : 'popular', open: false };
}
/** The Filters badge counts only what lives inside the sheet (owner 2026-11-26, round 2): the category is the Mood pill's, and the row's order never counts here. */
export const nF = (f: F) => (f.when ? 1 : 0) + f.filters.size + (f.open ? 1 : 0);
export function writeF(f: F, keep: URLSearchParams) {
  const q = new URLSearchParams();
  if (f.intent) q.set('intent', f.intent); if (f.cat) q.set('cat', f.cat); if (f.when) q.set('when', f.when); if (f.filters.size) q.set('f', [...f.filters].join(','));
  if (f.sort !== 'popular') q.set('sort', f.sort); if (f.open) q.set('open', '1');
  ['q', 'badge'].forEach((k) => { const v = keep.get(k); if (v) q.set(k, v); });
  return q;
}

/** The location bar's city id and area key (the bar keeps the area's label). */
export function useLocIds() {
  const { lang } = useK(), loc = useKS((s) => s.loc);
  const { data: cities = [] } = useCities();
  const city = cities.find((x) => x.slug === loc.city || (x.nameEn || x.name) === loc.city);
  const area = city && loc.area ? (city.areaKeys ?? []).find((k) => k === loc.area || regionLabel(k, lang, city.nameEn || city.name) === loc.area) ?? null : null;
  return { cityId: city?.id ?? null, citySlug: city?.slug ?? null, area };
}

/** The category ids a filter state names: one category, or every category of an intent. */
export function useCatIds(f: Pick<F, 'intent' | 'cat'>) {
  const { data: categories = [] } = useCategories();
  const intent = INTENTS.find((x) => x.key === f.intent);
  return categories.filter((c) => (f.cat ? (c.nameEn || c.nameAr) === f.cat || c.slug === f.cat || c.id === f.cat : intent ? (intent.cats as readonly string[]).includes(c.nameEn || '') : false));
}

/** Places per category for the location bar, all time, with a photo each (one shared query; Egypt-wide it comes with the page). */
export function useCatTotals(enabled = true) {
  const { cityId, area } = useLocIds();
  const { data: categories = [] } = useCategories();
  return useQuery({
    queryKey: catTotalsKey(cityId, area), enabled: enabled && categories.length > 0, staleTime: 5 * 60_000,
    queryFn: async () => catTotals(await Promise.all(categories.map(async (c) => [c.slug, await apiRequest<unknown>('GET', '/v1/places', { params: { categoryId: c.id, cityId: cityId ?? undefined, region: area ?? undefined, limit: COVER_PHOTOS } }).catch(() => null)] as [string, unknown]))),
  }).data;
}

/** Places open in a When, per category slug and in total (GET /v1/places/counts, one request). */
export function useTimed(when: When) {
  const { citySlug, area } = useLocIds();
  return useQuery({
    queryKey: ['places', 'counts', when, citySlug ?? '', area ?? ''], enabled: !!when, staleTime: 60_000,
    queryFn: () => apiRequest<{ byCategory: Record<string, number>; total: number }>('GET', '/v1/places/counts', { params: { when, city: citySlug ?? undefined, area: area ?? undefined } }).catch(() => null),
  }).data;
}

/** Places per category: all-time totals, or for a When, GET /v1/places/counts. */
export function useCounts(when: When) {
  const { data: categories = [] } = useCategories();
  const timed = useTimed(when);
  const totals = useCatTotals(!when);
  const by = when ? timed?.byCategory : totals?.n;
  // a count that failed to load stays hidden, never a false 0
  return (cats: readonly string[]) => { if (!by) return null; const ns = categories.filter((c) => cats.includes(c.nameEn || '')).map((c) => by[c.slug]); return ns.some((n) => n === null) ? null : ns.reduce<number>((a, n) => a + (n ?? 0), 0); };
}

/** The price bands with western digits in both languages (the API's Arabic labels use Arabic digits). */
export function usePriceBands() {
  const { lang } = useK();
  const { data = [] } = useQuery({ queryKey: ['price-bands'], staleTime: Infinity, queryFn: () => apiRequest<{ level: number; labelEn: string }[]>('GET', '/v1/price-bands').catch(() => []) });
  return data.map((b) => ({ level: b.level, label: lang === 'ar' ? b.labelEn.replace('EGP', 'جنيه') : b.labelEn }));
}

/** Total and open-now places of some categories, the two counts every tile needs (rows 112, 118). */
export function useTileCounts() {
  const total = useCounts(''), open = useCounts('now');
  return (names: readonly string[]): TileCount => ({ total: total(names), open: open(names) });
}

/** The photos of real places of some categories, taken round by round so the kinds alternate (the tiles' cover). */
function usePhotosOf() {
  const { data: categories = [] } = useCategories();
  const covers = useCatTotals()?.covers;
  return (names: readonly string[]) => {
    const lists = categories.filter((x) => names.includes(x.nameEn || '')).map((x) => covers?.[x.slug] ?? []);
    return [0, 1, 2, 3].flatMap((r) => lists.map((l) => l[r])).filter((u, i, a): u is string => !!u && a.indexOf(u) === i);
  };
}

/** The Mood sheet of Surprise me (row 103): "Any mood" as a text button, then the mood photo tiles (0 places hidden, none open: Closed). */
export function MoodPicker({ intent, onPick }: { intent: string; onPick: (intent: string) => void }) {
  const { c } = useK();
  const counts = useTileCounts(), photosOf = usePhotosOf();
  const moods = INTENTS.map((x) => ({ x, n: counts(x.cats) })).filter((r) => tileShown(r.n));
  return <div className="cat-pick">
    <button type="button" className={`mp-any press${intent ? '' : ' on'}`} data-act="pick-mood-any" aria-pressed={!intent} onClick={() => onPick('')}>{c.location.allMoods}</button>
    <div className="tm-sheet">{moods.map(({ x, n }, i) => <CatTile key={x.key} i={i} icon={x.icon} label={c.intents[x.key]} urls={photosOf(x.cats)} n={n} on={intent === x.key} act="pick-mood" onClick={() => onPick(x.key)} />)}</div>
  </div>;
}

/**
 * The category picker the Category pill opens: ONE sheet, as tall as a sheet goes (web.css .cat-pick). Every mood first, then every
 * category, both as the photo tiles of the Everything sheet (row 112); a category with 0 places is not shown, one with none open
 * says Closed (row 118). It only reports the choice; the caller applies it to the address (the same ?intent / ?cat Filters writes).
 */
export function CategoryPicker({ intent, cat, onPick, onOpen }: { intent: string; cat: string; onPick: (next: { intent: string; cat: string; open: boolean }) => void; onOpen?: (open: boolean) => void }) {
  const { c, lang } = useK();
  // r78: Open now, the SAME state as the Filters sheet's switch (the address's `when`, read through readF); here it applies at once
  // where the page filters in place (onOpen), else it rides with the pick
  const sp = useSearchParams(), [open, setOpen] = useState(() => readF(sp).when === 'now');
  const { data: categories = [] } = useCategories();
  const counts = useTileCounts();
  const photosOf = usePhotosOf();
  const [q, setQ] = useState('');
  const n = searchNormalize(q);
  const rows = categories.map((x) => ({ x, key: x.nameEn || x.nameAr, label: (lang === 'ar' ? x.nameAr : x.nameEn || x.nameAr) || x.slug, n: counts([x.nameEn || '']) }))
    .filter((r) => tileShown(r.n) && (!n || searchNormalize(`${r.x.nameEn ?? ''} ${r.x.nameAr ?? ''}`).includes(n)));
  const moods = INTENTS.map((x) => ({ x, n: counts(x.cats) })).filter((r) => tileShown(r.n));
  const any = !!(intent || cat);
  return <div className="cat-pick">
    <label className="fl-open press" style={{ marginBottom: 10 }}>
      <span className="fl-ic"><L n="clock" /></span><b className="grow">{c.filters.sort}</b>
      <button type="button" className="switch press" role="switch" aria-checked={open} aria-label={c.filters.sort} data-act="cat-open" onClick={(e) => { e.preventDefault(); haptic(); const on = !open; setOpen(on); onOpen?.(on); }}><i /></button>
    </label>
    {categories.length > 8 ? <div style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--card)', paddingBottom: 8 }}><label className="search"><Ic n="search" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={c.filters.findCat} aria-label={c.filters.findCat} autoComplete="off" enterKeyHint="search" /></label></div> : null}
    {/* row 136: Moods are hidden from the Activity sheet for now (owner); flip SHOW_MOODS to bring them back */}
    {n || !SHOW_MOODS ? null : <section className="sp-group" aria-label={c.filters.moods}>
      <h3 className="sp-title"><L n="sparkles" />{c.filters.moods}{any ? <button type="button" className="cp-clear press" data-act="f-any" onClick={() => onPick({ intent: '', cat: '', open })}>{c.filters.clear}</button> : null}</h3>
      <div className="tm-sheet">{moods.map(({ x, n: cn }, i) => <CatTile key={x.key} i={i} icon={x.icon} label={c.intents[x.key]} urls={photosOf(x.cats)} n={cn} on={intent === x.key} act="pick-mood" onClick={() => onPick({ intent: intent === x.key ? '' : x.key, cat: '', open })} />)}</div>
    </section>}
    {rows.length ? <section className="sp-group" aria-label={c.filters.categories}>
      <h3 className="sp-title"><L n="party-popper" />{c.filters.categories}{any && !SHOW_MOODS ? <button type="button" className="cp-clear press" data-act="f-any" onClick={() => onPick({ intent: '', cat: '', open })}>{c.filters.clear}</button> : null}</h3>
      <div className="tm-sheet">{rows.map((r, i) => <CatTile key={r.x.id} i={i} icon={catIcon(r.x.nameEn || '')} label={r.label} urls={photosOf([r.x.nameEn || ''])} n={r.n} on={cat === r.key} act="f-cat" onClick={() => onPick({ intent: '', cat: r.key, open })} />)}</div>
    </section> : <div className="empty" style={{ padding: 18 }}><L n="search-x" /><p className="t-head">{fill(c.filters.noCat, { q: q.trim() })}</p></div>}
  </div>;
}

function FiltersBody({ f, onChange }: { f: F; onChange: (f: F) => void }) {
  const { c, lang } = useK();
  const bands = usePriceBands();
  const { data: amenities = [] } = useAmenities();
  const counts = useAmenityCounts();
  // every amenity the dashboard has that the places of the chosen city or area have, most first (owner, row 57);
  // while the counts load or if they fail, every amenity, so nothing the person could pick is hidden
  const must = counts ? amenities.filter((a) => (counts[a.id] ?? 0) > 0).sort((x, y) => (counts[y.id] ?? 0) - (counts[x.id] ?? 0)) : amenities;
  const toggle = (v: string) => { const s = new Set(f.filters); if (s.has(v)) s.delete(v); else s.add(v); onChange({ ...f, filters: s }); };
  // row 62 (owner: "more comfort for eyes"): equal price tiles, then the amenities as a calm two-column list (icon, name, a
  // muted count; the top 8 first, the rest behind "Show all"), and Open first as its own card row. A picked amenity always
  // stays visible, even when the list is folded
  const [all, setAll] = useState(false);
  const shown = all ? must : must.filter((a, i) => i < 8 || f.filters.has(a.id));
  return <div className="fl">
    {/* the category is the Mood pill's own dropdown now (owner 2026-11-26, round 2): Filters holds no Category section */}
    {/* Open first lives inside Filters (owner 2026-11-26, round 3): ONE switch; the row's Popular or Nearest order stays on the Explore row */}
    <label className="fl-open press">
      <span className="fl-ic"><L n="clock" /></span><b className="grow">{c.filters.sort}</b>
      <button className="switch press" role="switch" aria-checked={f.when === 'now'} aria-label={c.filters.sort} data-act="f-open" onClick={(e) => { e.preventDefault(); haptic(); onChange({ ...f, when: f.when === 'now' ? '' : 'now' }); }}><i /></button>
    </label>
    {bands.length ? <section><h3 className="fl-title">{c.filters.price}</h3>
      <div className="fl-bands">{bands.map((b) => <button key={b.level} className="fl-band press" aria-pressed={f.filters.has('band:' + b.level)} onClick={() => toggle('band:' + b.level)}>{b.label}</button>)}</div></section> : null}
    {must.length ? <section><h3 className="fl-title">{c.filters.mustHave}</h3>
      <div className="fl-amen">{shown.map((a) => { const on = f.filters.has(a.id), n = counts?.[a.id];
        return <button key={a.id} className="fl-opt press" aria-pressed={on} onClick={() => toggle(a.id)}>
          <span className="fl-ic"><L n={on ? 'check' : amenityIcons[a.nameEn || ''] || amenityIconFallback} /></span>
          <span className="fl-name" dir="auto">{(lang === 'ar' ? a.name : a.nameEn) || a.name}</span>{n != null ? <em>{n}</em> : null}</button>; })}</div>
      {must.length > 8 ? <button className="fl-more press" data-act="f-more" aria-expanded={all} onClick={() => setAll((x) => !x)}>{all ? c.filters.fewer : fill(c.filters.all, { n: must.length })}<L n={all ? 'chevron-up' : 'chevron-down'} /></button> : null}
    </section> : null}
  </div>;
}

/** The /v1/places question a filter state asks: one request per category of an intent (the route takes one categoryId). */
export function useListQuery(f: F) {
  const { cityId, area } = useLocIds();
  const cats = useCatIds(f);
  const { data: categories = [] } = useCategories();
  const bands = [...f.filters].filter((x) => x.startsWith('band:')).map((x) => x.slice(5)).join(',');
  const amen = [...f.filters].filter((x) => !x.startsWith('band:')).join(',');
  const wantCats = !!(f.intent || f.cat);
  // row 131: with no city or area chosen and the person's position known, Popular is popular around them (30 km), never
  // a place 600 km away; the ranking itself is unchanged (near + radiusKm only filter)
  const pos = nearParam(usePosition());
  const around = !cityId && !area && pos ? pos : null;
  return {
    // categories still loading: wait, never the whole of Egypt by mistake; a category name that matches none finds nothing
    ready: !wantCats || cats.length > 0, none: wantCats && categories.length > 0 && !cats.length,
    // row 215: an activity of several categories is ONE request (the route takes categoryIds), so the server's order, cursor and paid places hold across all of them
    catParam: (wantCats && cats.length > 1 ? { categoryIds: cats.map((x) => x.id).join(',') } : wantCats && cats.length === 1 ? { categoryId: cats[0].id } : {}) as { categoryId?: string; categoryIds?: string },
    params: { cityId: cityId ?? undefined, region: area ?? undefined, priceRange: bands || undefined, amenityIds: amen || undefined, when: f.when || undefined, near: around ?? undefined, radiusKm: around ? 30 : undefined },
    key: [cats.map((x) => x.id).join(','), cityId ?? '', area ?? '', bands, amen, f.when, around ?? ''] as const,
  };
}
export const totalKey = (key: ReturnType<typeof useListQuery>['key']) => ['places', 'total', ...key] as const;

/** Places per area of the chosen city, in one request (GET /v1/places/counts?by=area). */
export function useAreaCounts(cityId: string | null | undefined) {
  return useQuery({
    queryKey: ['places', 'counts', 'byArea', cityId ?? ''], enabled: !!cityId, staleTime: 5 * 60_000,
    queryFn: () => apiRequest<{ byArea: { area: string; places: number }[] }>('GET', '/v1/places/counts', { params: { city: cityId!, by: 'area' } }).then((r) => Object.fromEntries(r.byArea.map((x) => [x.area, x.places])) as Record<string, number>).catch(() => null),
  }).data;
}

/** Places per amenity in the chosen city or area (GET /v1/places/counts?by=amenity); null while loading or on failure. */
export function useAmenityCounts(): Record<string, number> | null {
  const { citySlug, area } = useLocIds();
  return useQuery({
    queryKey: ['places', 'counts', 'byAmenity', citySlug ?? '', area ?? ''], staleTime: 5 * 60_000, retry: false,
    queryFn: () => apiRequest<{ byAmenity?: { amenityId: string; places: number }[] }>('GET', '/v1/places/counts', { params: { city: citySlug ?? undefined, area: area ?? undefined, by: 'amenity' } })
      .then((r) => (r.byAmenity ? Object.fromEntries(r.byAmenity.map((x) => [x.amenityId, x.places])) : null)),
  }).data ?? null;
}

/** How many places the location bar alone holds: the cities already carry their counts, an area is one shared request. */
export function usePlaceCount() {
  const { data: cities = [] } = useCities();
  const { cityId, area } = useLocIds();
  const areas = useAreaCounts(area ? cityId : null);
  if (area) return areas ? areas[area] ?? 0 : null;
  const list = cityId ? cities.filter((x) => x.id === cityId) : cities;
  return list.length && list.every((x) => typeof x.visiblePlacesCount === 'number') ? list.reduce((a, x) => a + x.visiblePlacesCount!, 0) : null;
}

/** How many places a filter state finds, with the fewest requests: none for the location alone, one for a When, else one per category. */
export function useResultCount(f: F, q: string, badge: boolean) {
  const L = useListQuery(f);
  const cats = useCatIds(f);
  const plain = !f.intent && !f.cat && !f.when && !f.filters.size, whenOnly = !!f.when && !f.filters.size;
  const place = usePlaceCount();
  const timed = useTimed(whenOnly ? f.when : '');
  const list = useQuery({
    queryKey: totalKey(L.key), enabled: !q && !badge && !plain && !whenOnly && L.ready && !L.none, staleTime: 60_000,
    queryFn: () => apiRequest<{ meta?: { total?: number } }>('GET', '/v1/places', { params: { ...L.params, ...L.catParam, limit: 1 } }).then((r) => r.meta?.total ?? 0),
  });
  if (q || badge) return null;
  if (L.none) return 0;
  if (plain) return place;
  if (whenOnly) return !timed ? null : f.intent || f.cat ? cats.reduce((a, x) => a + (timed.byCategory[x.slug] ?? 0), 0) : timed.total;
  return list.data ?? null;
}

/** Places that earned a badge (the cards carry achievement badges), for the location bar; one small request per badge kind. */
const EARNED_KEYS = ['most_viewed', 'most_saved', 'most_5argnyd'] as const;
export function useEarned(enabled = true) {
  const { cityId, area } = useLocIds();
  return useQuery({
    queryKey: ['places', 'earned', cityId ?? '', area ?? ''], enabled, staleTime: 5 * 60_000,
    queryFn: async () => {
      const lists = await Promise.all(EARNED_KEYS.map((badge) => apiRequest<unknown>('GET', '/v1/places', { params: { badge, cityId: cityId ?? undefined, region: area ?? undefined, limit: 20 } }).then((r) => normalizePlaceList(r).items).catch(() => [])));
      const seen = new Set<string>();
      return lists.flat().filter((p) => !seen.has(p.id) && seen.add(p.id));
    },
  }).data;
}

function FiltersFoot({ get, onApply, onClear }: { get: () => F; onApply: () => void; onClear: () => void }) {
  const { c } = useK();
  const f = get();
  const n = useResultCount(f, '', false);
  return <><Btn label={c.filters.clear} act="filters-clear" onClick={onClear} /><Btn label={n == null ? c.filters.showPlaces : fill(c.filters.show, { n })} kind="primary" act="filters-apply" wide onClick={onApply} /></>;
}

/** Filters: staged, nothing behind the sheet changes until "Show N places"; the count is live. */
export function useOpenFilters() {
  const { openSheet, closeTop, c, go, lang } = useK();
  return () => {
    const keep = new URLSearchParams(location.search);
    let staged = readF(keep);
    const listeners = new Set<() => void>();
    const set = (f: F) => { staged = f; haptic(); listeners.forEach((l) => l()); requestAnimationFrame(() => { const b = document.querySelector('.sheet [data-act="filters-apply"]'); if (b) animate(b, { transform: ['scale(.97)', 'scale(1)'] }, spring(0.3, 0.3)); }); };
    const Live = ({ part }: { part: 'body' | 'foot' }) => {
      const [, tick] = useState(0);
      const sub = useRef(false); if (!sub.current) { sub.current = true; listeners.add(() => tick((n) => n + 1)); }
      return part === 'body' ? <FiltersBody f={staged} onChange={set} />
        : <FiltersFoot get={() => staged} onClear={() => set({ intent: '', cat: '', when: '', filters: new Set(), sort: 'popular', open: false })} onApply={() => { closeTop(); const q = writeF(staged, keep); go(`${langPrefix(lang)}/explorer/${q.toString() ? '?' + q : ''}`); }} />;
    };
    openSheet(c.filters.title, <Live part="body" />, <Live part="foot" />);
  };
}
