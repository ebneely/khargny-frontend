'use client';
/* eslint-disable @next/next/no-img-element -- the prototype's <img> markup, ported as is (photos come from the storage CDN in their sizes) */
// Home from proto/app.js Home(): Stories, TakeMe, Near you, Earned, Collections by 5argny, 5argny Social, and the right rail.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { langPrefix } from '@5argny/core/rules/locale';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { blend, pickNear, kmText, type BlendPlace } from '@5argny/core/rules';
import { apiRequest } from '@/lib/api/client';
import { normalizePlaceList } from '@/lib/api/normalize-place-list';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { likeStore } from '@/lib/likes';
import { saveStore } from '@/lib/saves';
import { frameStyle } from '@/lib/photo-frame';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { animate } from 'motion';
import { fill } from '@5argny/core/copy';
import { placesText } from '@5argny/core/plural';
import { L, Ic } from './icons';
import { FrameImg } from './frame-img';
import { Brand, Btn, Tag, Bit } from './bits';
import { pickTiles, splitPhotos } from '@5argny/core/rules/tiles';
import { INTENTS, moment, t12, k, openState as openStateOf, type Intent } from './rules';
import { placeHref, photoMedium, toK, type KPlace } from './data';
import { Post, PostSkel, Tile, Go5, StatePill, Meta, useShowing, usePlaceStats, catIcon, type CardTrack } from './place';
import { Shell, usePlaceName, useLocKeys } from './Shell';
import { useTrendList } from './trend-data';
import { useK, useKS, haptic, reduce, spring } from './KProvider';
import { ColCard, useGroupViews } from './collections';
import { MarketCard } from './market';
import { usePosition, useNearPlaces, nearParam, KmAway } from './near';
import { NearLive } from './near-live';
import { useCatTotals, useEarned, useTileCounts } from './filters';
import { whereParams } from './where';
import { CatTile, tileShown } from './cat-tile';
import { Failed, Sk, StateBlock, useReveal } from './states';
import { SurpriseSheet, readChoice, saveChoice, noChoice, useChoiceLabel, type SurpriseChoice } from './surprise';
import { CycleImg } from './cycle';

export type HomeCollection = { id: string; slug: string; title: string; places: KPlace[] };
export type HomeData = { pool: KPlace[]; trending: KPlace[]; collections: HomeCollection[]; categories: { id: string; en: string; label: string }[]; openByCategory: Record<string, number> | null };

/** "Earned on {brand}" with the brand drawn as the brand. */
export function withBrand(s: string) { const [a, b = ''] = s.split('{brand}'); return <>{a}<Brand />{b}</>; }

/**
 * Home's rows for the location bar: the server's Egypt-wide rows until a city is picked, then the pool and the counts
 * fetched again for that city and area, so every number says what it counts.
 */
/** Home's pool for a city and area (the feed and Stories read its loading and failed states too). */
const poolQuery = (scope: { cityId?: string; region?: string }) => ({
  queryKey: ['home', 'pool', scope.cityId ?? '', scope.region ?? ''], staleTime: 60_000,
  queryFn: async () => normalizePlaceList(await apiRequest('GET', '/v1/places', { params: { limit: 40, ...scope } })).items,
});
/** The pool's state once a city is picked: Egypt-wide, the rows come with the page and never load here. */
function usePoolState() {
  const { city, areaKey } = useLocKeys();
  const q = useQuery({ ...poolQuery({ cityId: city?.id, ...(areaKey ? { region: areaKey } : {}) }), enabled: !!city });
  return { on: !!city, loading: !!city && q.isPending, error: !!city && q.isError && !q.data ? q.error : null, retry: q.refetch, busy: q.isFetching, empty: !!city && !!q.data && q.data.length === 0 };
}

function useHere(data: HomeData) {
  const { lang } = useK();
  const { city, areaKey } = useLocKeys();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const on = !!city;
  const scope = { cityId: city?.id, ...(areaKey ? { region: areaKey } : {}) };
  const { data: pool } = useQuery({ ...poolQuery(scope), enabled: on, placeholderData: (prev) => prev,
  });
  // places and a photo per category: one shared query with Filters (Egypt-wide it arrives with the page)
  const totals = useCatTotals();
  const byId = (r: Record<string, number | string | null> | undefined) => Object.fromEntries(categories.map((x) => [x.id, r?.[x.slug] ?? null]));
  const counts = { totalByCategory: totals ? byId(totals.n) as Record<string, number | null> : {}, coverByCategory: byId(totals?.cover) as Record<string, string | null> };
  if (!on) return { pool: data.pool, ...counts, areaKey: null, city: null };
  return {
    pool: (pool ?? []).map((raw) => toK(raw as never, { cities, categories }, lang)).filter((p) => p.photos.length),
    ...counts, areaKey, city: city.slug,
  };
}

// ads shown this session and per place today (proto SEEN/SHOWN); production counts them server-side
const adSeen = new Set<string>(), adShown: Record<string, number> = {};
const DAY = 864e5;
/** Stories and 5argny Social through the one blend (organic rank, paid places blended in under the caps and the relevance floor). */
function useBlend(pool: KPlace[], city: string | null, area: string | null) {
  const { now } = useK();
  const today = Math.floor(now.at / DAY) * DAY; // the day, not the minute: picks don't reshuffle every tick, and server and browser agree
  const out = useMemo(() => {
    const affinity: Record<string, number> = {};
    for (const p of pool) affinity[p.cat] = (affinity[p.cat] ?? 0) + (likeStore.liked(p.id) ? 3 : 0) + (saveStore.saved(p.id) ? 5 : 0);
    const byId = new Map(pool.map((p) => [p.id, p]));
    // popularity is the card's 30-day views; the tap rate reads loves and 5argny taps, which are all-time by design
    const bp: BlendPlace[] = pool.map((p) => ({ id: p.id, cat: p.cat, city: p.citySlug, area: p.region, promoted: p.promoted, views30: p.d30?.views ?? 0, likes30: p.likes, go30: p.dir,
      photos: p.photos.length, hasHours: p.hours.length > 0, amenities: p.amen.length, badges: p.badges.length,
      // freshness is measured against the provider's clock, not the wall clock: a cached page must hydrate with the
      // time its HTML was rendered with (issue #34's deferred Date.now() here was the same hydration hazard)
      freshness: p.updatedAt ? Math.max(0, 1 - (today - Date.parse(p.updatedAt)) / (90 * DAY)) : 0 }));
    const ctx = { affinity, city, area, seen: adSeen, shownToday: adShown };
    const pick = (list: ReturnType<typeof blend>) => list.map((x) => byId.get(x.p.id)!);
    const stories = blend('stories', bp, 8, ctx), social = blend('social', bp, 14, ctx);
    return { stories: pick(stories), social: pick(social), ads: [...stories, ...social].filter((x) => x.ad).map((x) => x.p.id) };
  }, [pool, city, area, today]);
  useEffect(() => { out.ads.forEach((id) => { adSeen.add(id); adShown[id] = (adShown[id] ?? 0) + 1; }); }, [out]);
  return out;
}

/**
 * Decision 0006: Stories and 5argny Social come from GET /v1/feed (hype, fair-chance and ad slots filled by the backend).
 * Until it answers, or when it fails or is not deployed (404), the client-side blend above fills in, so Home never breaks.
 * Each item's `mark` ("rising" / "new") becomes the small chip; scores never reach the client.
 */
type FeedMark = CardTrack['mark'];
function useFeed(surface: 'stories' | 'social', limit: number, fallback: KPlace[]): { list: KPlace[]; marks: Record<string, FeedMark> } {
  const { lang } = useK();
  const { city, areaKey } = useLocKeys();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const near = nearParam(usePosition());
  const { data } = useQuery({
    queryKey: ['feed', surface, city?.id ?? '', areaKey ?? '', near ?? ''], staleTime: 60_000, retry: false,
    queryFn: () => apiRequest<{ items: { place: unknown; mark?: FeedMark }[] }>('GET', '/v1/feed', { params: { surface, limit, cityId: city?.id, region: areaKey, near } }).then((r) => r.items),
  });
  return useMemo(() => {
    const rows = (data ?? []).map((it) => ({ p: toK(it.place as never, { cities, categories }, lang), mark: it.mark ?? null })).filter((x) => x.p.photos.length);
    if (!rows.length) return { list: fallback, marks: {} };
    return { list: rows.map((x) => x.p), marks: Object.fromEntries(rows.map((x) => [x.p.id, x.mark])) };
  }, [data, cities, categories, lang, fallback]);
}

/** Row 223: Social is endless, 10 a page; the server's cursor keeps the order (distance ranking, no repeats) across pages. */
const SOCIAL_PAGE = 10;
type SocialPage = { items: { place: unknown; mark?: FeedMark }[]; nextCursor?: string | null };
function useSocial(fallback: KPlace[]) {
  const { lang } = useK();
  const { city, areaKey } = useLocKeys();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const near = nearParam(usePosition());
  const q = useInfiniteQuery({
    queryKey: ['feed', 'social-pages', city?.id ?? '', areaKey ?? '', near ?? ''], staleTime: 60_000, retry: false,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiRequest<SocialPage>('GET', '/v1/feed', { params: { surface: 'social', limit: SOCIAL_PAGE, cityId: city?.id, region: areaKey, near, cursor: pageParam } }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const out = useMemo(() => {
    // append only, deduped by id: loaded posts never move
    const seen = new Set<string>();
    const rows = (q.data?.pages ?? []).flatMap((pg) => pg.items ?? []).map((it) => ({ p: toK(it.place as never, { cities, categories }, lang), mark: it.mark ?? null }))
      .filter((x) => x.p.photos.length && !seen.has(x.p.id) && (seen.add(x.p.id), true));
    if (!rows.length) return { list: fallback, marks: {} as Record<string, FeedMark>, paged: false };
    return { list: rows.map((x) => x.p), marks: Object.fromEntries(rows.map((x) => [x.p.id, x.mark])), paged: true };
  }, [q.data, cities, categories, lang, fallback]);
  const { list, paged } = out;
  // the next page's first photos load before it is shown
  // The first page is on screen already (its photos load as the cards need them); only pages added later are warmed.
  const warmed = useRef(-1);
  useEffect(() => {
    if (!paged) return;
    if (warmed.current < 0) { warmed.current = list.length; return; }
    for (const p of list.slice(warmed.current)) { const u = p.photos[0] && photoMedium(p.photos[0]); if (u) new Image().src = u; }
    warmed.current = list.length;
  }, [list, paged]);
  return { ...out, more: paged && !!q.hasNextPage, busy: q.isFetchingNextPage, fetchMore: () => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); } };
}

export function HomeView({ data }: { data: HomeData }) {
  const { c, lang } = useK();
  const here = useHere(data);
  const pool = here.pool;
  const blended = useBlend(pool, here.city, here.areaKey);
  const stories = useFeed('stories', 8, blended.stories), social = useSocial(blended.social);
  return (
    <Shell cur="home" right={<><TrendCard list={data.trending} /><MarketCard /></>}>
      <Stories {...stories} />
      <TakeMe data={data} totalByCategory={here.totalByCategory} coverByCategory={here.coverByCategory} pool={pool} />
      <NearLive />
      <Earned />
      <TeamCollections list={data.collections} />
      <h1 className="t-display page-pad social-h" style={{ margin: '6px 0 10px' }}>{withBrand(c.home.social)}</h1>
      <Social {...social} />
    </Shell>
  );
}

// the feed after a city is picked: its skeleton, what failed, or a city with nothing yet and a way back to all of Egypt
function Social({ list, marks, paged, more, busy, fetchMore }: { list: KPlace[]; marks: Record<string, FeedMark>; paged: boolean; more: boolean; busy: boolean; fetchMore: () => void }) {
  const { c, setLoc } = useK();
  const where = usePlaceName();
  const st = usePoolState();
  const reveal = useReveal(st.loading);
  if (st.loading) return <><PostSkel /><PostSkel /></>;
  if (st.error) return <Failed error={st.error} retry={st.retry} busy={st.busy} />;
  if (st.empty) return <StateBlock icon="map-pin-off" title={fill(c.states.feed.empty, { place: where })} body={c.states.feed.emptyBody} action={<Btn label={c.states.feed.allEgypt} kind="primary" act="all-egypt" onClick={() => setLoc({ city: null, area: null })} />} />;
  // the sentinel sits 5 posts before the end, 1500px early: the next page lands before the person gets there
  const at = Math.max(0, list.length - 5);
  return <div className={reveal}>
    {list.map((p, i) => <Fragment key={p.id}>{i === at && more ? <FeedSentinel key={list.length} onNear={fetchMore} /> : null}<Post p={p} surface="social" position={i + 1} mark={marks[p.id]} /></Fragment>)}
    {busy ? <PostSkel /> : paged && !more && list.length > 0 ? <p className="t-body page-pad" style={{ textAlign: 'center', opacity: 0.6, margin: '24px 0 40px' }}>{c.states.feed.end}</p> : null}
  </div>;
}

function FeedSentinel({ onNear }: { onNear: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = el.current; if (!node || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([en]) => { if (en?.isIntersecting) onNear(); }, { rootMargin: '1500px 0px' });
    io.observe(node);
    return () => io.disconnect();
  }, [onNear]);
  return <div ref={el} aria-hidden="true" style={{ height: 1 }} />;
}

function Stories({ list, marks }: { list: KPlace[]; marks: Record<string, FeedMark> }) {
  const { lang } = useK();
  if (usePoolState().loading) return <div className="rail-row stories skel" aria-hidden="true" style={{ paddingTop: 4, paddingBottom: 12 }}>{Array.from({ length: 8 }, (_, i) => <Sk key={i} w={96} h={150} r={16} style={{ flex: 'none' }} />)}</div>;
  return <div className="rail-row stories" style={{ paddingTop: 4, paddingBottom: 12 }}>{list.map((p, i) => <Story key={p.id} p={p} position={i + 1} mark={marks[p.id]} />)}</div>;
}
      
function Story({ p, position, mark }: { p: KPlace; position: number; mark: FeedMark }) {
  const { lang } = useK(), router = useRouter();
  const ref = useRef<HTMLAnchorElement>(null);
  useShowing(ref, 'stories', p.id, position);
  return (
    <Link ref={ref} className="story press" data-item href={placeHref(p, lang)} prefetch={false} onPointerDown={() => router.prefetch(placeHref(p, lang))} style={{ flex: 'none', position: 'relative', width: 96, height: 150, borderRadius: 16, overflow: 'hidden', boxShadow: 'var(--sh1)' }}>
      <img decoding="async" src={p.photos[0]?.s} alt="" loading={position <= 4 ? 'eager' : 'lazy'} style={{ width: '100%', height: '100%', objectFit: 'cover', ...frameStyle(p.photos[0]?.f) }} />
      <b dir="auto" style={{ position: 'absolute', left: 8, right: 8, bottom: 7, color: '#fff', fontSize: 12, fontWeight: 750, lineHeight: 1.2, textShadow: '0 1px 8px rgba(0,0,0,.6)' }}>{p.name}</b>
    </Link>
  );
}


// Earned on 5argny: the places holding a badge in the location bar (asked of the API: they are rarely in Home's pool)
function Earned() {
  const { c, lang } = useK();
  const raw = useEarned();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const list = (raw ?? []).map((r) => toK(r as never, { cities, categories }, lang)).filter((p) => p.photos.length && p.badges.length).sort((a, b) => b.badges.length - a.badges.length);
  if (!list.length) return null;
  return <section className="rail earned"><div className="rail-head"><h2 className="t-head"><L n="award" /> {withBrand(c.home.earned)}</h2><Link className="btn plain press" href={`${langPrefix(lang)}/explorer/?badge=1`}>{fill(c.home.earnedAll, { n: list.length })}</Link></div>
    <div className="rail-row">{list.map((p) => <Tile key={p.id} p={p} />)}</div></section>;
}

function TeamCollections({ list }: { list: HomeCollection[] }) {
  const { c } = useK();
  const views = useGroupViews(list.map((col) => col.id));
  if (!list.length) return null;
  return <section className="rail cols"><div className="rail-head"><h2 className="t-head"><L n="library" /> {withBrand(c.home.teamCollections)}</h2></div>
    <div className="rail-row">{list.map((col) => <ColCard key={col.id} col={col} views={views[col.id]} />)}</div></section>;
}

/* ---------- "Take me out" card: answer first, photo tiles, Surprise me ---------- */
function TakeMe({ data, pool, totalByCategory, coverByCategory }: { data: HomeData; pool: KPlace[]; totalByCategory: Record<string, number | null>; coverByCategory: Record<string, string | null> }) {
  const { c, lang, now, openSheet, setLoc, closeTop, toast } = useK();
  const m = moment(now), lead = m.x;
  const inCats = (x: Intent) => pool.filter((p) => (x.cats as readonly string[]).includes(p.cat));
  const photoFor = (cats: readonly string[], n = 0) => { const list = pool.filter((p) => cats.includes(p.cat)); const pl = list[n % Math.max(1, list.length)] || pool[n % Math.max(1, pool.length)]; return photoMedium(pl?.photos[0]) || undefined; };
  const leadPhotos = inCats(lead).slice(0, 4).map((p) => photoMedium(p.photos[0])).filter(Boolean);
  const total = (x: Intent) => { const ns = data.categories.filter((cat) => (x.cats as readonly string[]).includes(cat.en)).map((cat) => totalByCategory[cat.id]); return ns.some((n) => n == null) ? null : ns.reduce<number>((a, n) => a + (n ?? 0), 0); };
  const counts = useTileCounts();
  // two tiles that suit the hour, shuffled once per mount (owner 2026-12-03), then All: never more than three. The shuffle starts
  // after the first paint so the server HTML and the first render agree; a kind with 0 places is skipped (row 24)
  const [rank, setRank] = useState<Record<string, number>>(() => Object.fromEntries(INTENTS.map((x, i) => [x.key, i])));
  useEffect(() => { setRank(Object.fromEntries(INTENTS.map((x) => [x.key, Math.random()]))); }, []);
  const rest = pickTiles(now.h, lead.key, (k) => { const x = INTENTS.find((i) => i.key === k); const t = x ? total(x) : null; return !!x && (t == null || t > 0); }, (k) => rank[k] ?? 0)
    .map((k) => INTENTS.find((x) => x.key === k)!);
  const card = useRef<HTMLElement>(null);
  const [deal, setDeal] = useState<KPlace | null>(null);
  const nearList = useNearPlaces();
  // row 243: no 3D turn any more (like the app, row 229): the pick is uncovered behind a 2 px line that sweeps from the
  // start edge (Surprise me, Shuffle again) and back (X). Transforms only: a clip of fixed shape slides one way while its
  // content slides the other, so the content stands still; the line rides the clip's end edge.
  const [flipped, setFlipped] = useState(false);
  const [shown, setShown] = useState(false); // the pick is whole, at rest: the front hides under it, the pick's shadow shows
  const [settled, setSettled] = useState(true); // back on the front AND the sweep back has ended: its loops may run
  const [under, setUnder] = useState<KPlace | null>(null); // Shuffle again: the old pick stays under the line until covered
  const [sweep, setSweep] = useState(0);
  const flippedRef = useRef(false), rollId = useRef(0), sweepAnims = useRef<Animation[]>([]);
  const qc = useQueryClient();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const pos = usePosition();
  const [rolling, setRolling] = useState(false);
  const recent = useRef<string[]>([]);
  // what Surprise me loops on (row 36): read after the first paint so the server HTML and the first render agree
  const [choice, setChoice] = useState<SurpriseChoice>(noChoice);
  useEffect(() => { setChoice(readChoice()); }, []);
  // the lead names the person's real city: the nearest place's city (Near you's position, never asked for here), else Cairo;
  // its number is that city's open-now count (GET /v1/places/counts?when=now), the same places Explore lists for it
  const leadCity = cities.find((x) => x.id === nearList?.[0]?.cityId) ?? cities.find((x) => x.slug === 'cairo') ?? null;
  const leadName = leadCity ? (lang === 'ar' ? leadCity.name : leadCity.nameEn || leadCity.name) : '';
  const { data: leadNow } = useQuery({
    queryKey: ['places', 'counts', 'now', leadCity?.id ?? '', ''], enabled: !!leadCity, staleTime: 60_000,
    queryFn: () => apiRequest<{ byCategory: Record<string, number> }>('GET', '/v1/places/counts', { params: { when: 'now', ...whereParams({ cityId: leadCity!.id }) } }).catch(() => null),
  });
  const open = leadNow ? categories.filter((x) => (lead.cats as readonly string[]).includes(x.nameEn || '')).reduce((a, x) => a + (leadNow.byCategory[x.slug] ?? 0), 0) : null;

  // the old animated route is back (owner, row 53): a curve from "Can't pick?" to Surprise me that draws in, rests and
  // runs on. Kept consistent with its two old bugs: row 2 (it ran outside the card) - both ends are clamped inside the
  // head and it is redrawn on every layout change; row 23 (no line on iPhone) - no calc() in stroke-dasharray, which
  // Safari dropped: the path carries pathLength="100" and the dash animation uses plain numbers.
  useLayoutEffect(() => {
    const draw = () => {
      if (card.current?.classList.contains('tm-covered')) return;
      const head = card.current?.querySelector<HTMLElement>('.tm-head'); if (!head) return;
      const svgs = head.querySelectorAll<SVGSVGElement>('.tm-route'), svg = svgs[0], rb = head.querySelector<HTMLElement>('.tm-rb'), from = head.querySelector<HTMLElement>('.tm-nudge'), to = head.querySelector<HTMLElement>('.tm-dice'); if (!svg || !rb || !from || !to) return;
      // layout boxes relative to the head (offsets ignore transforms, so a turning card can never skew them; iOS)
      const box = (el: HTMLElement) => { let x = 0, y = 0, n: HTMLElement | null = el; while (n && n !== head) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; } return { left: x, top: y, right: x + el.offsetWidth, height: el.offsetHeight }; };
      const a = box(from), b = box(to), rtl = lang === 'ar', headW = head.offsetWidth, pad = 4;
      if (!headW || !b.height) return; // not laid out yet: the observer draws it once it is
      const clamp = (v: number) => Math.max(pad, Math.min(headW - pad, v));
      let sx = clamp(rtl ? a.left - 8 : a.right + 8), ex = clamp(rtl ? b.right + 6 : b.left - 6);
      const sy = a.top + a.height / 2, by = b.top + b.height / 2;
      const room = rtl ? sx - ex : ex - sx;
      svgs.forEach((v) => v.classList.toggle('off', room < 24)); // too little room on a narrow phone: no line rather than a broken one
      if (room < 24) return;
      if (!rtl) sx = Math.min(sx, ex - 14); else sx = Math.max(sx, ex + 14); // RTL runs right to left: the start stays right of the end (the old code flipped it, row 2's inverted run)
      const w = ex - sx;
      const d = `M${sx},${sy} C${sx + w * 0.38},${sy + 7} ${ex - w * 0.38},${by - 7} ${ex},${by}`;
      head.querySelectorAll('.tm-route path').forEach((pa) => pa.setAttribute('d', d));
      // the line's draw runs as two sliding windows on the compositor (no stroke-dashoffset: it repainted the card every frame); the windows are in head widths, mirrored in RTL, 2% beyond both ends so the round caps stay whole
      const k = (x: number) => (rtl ? 1 - x / headW : x / headW);
      rb.style.setProperty('--m', rtl ? '-1' : '1'); rb.style.setProperty('--s', String(k(sx) - 0.02)); rb.style.setProperty('--e', String(k(ex) + 0.02));
      const ci = svg.querySelector('circle'); if (ci) { ci.setAttribute('cx', String(ex)); ci.setAttribute('cy', String(by)); }
    };
    draw(); addEventListener('resize', draw); visualViewport?.addEventListener('resize', draw); void document.fonts?.ready.then(draw);
    const head = card.current?.querySelector<HTMLElement>('.tm-head');
    const ro = head ? new ResizeObserver(() => draw()) : null;
    if (head && ro) { ro.observe(head); head.querySelectorAll<HTMLElement>('.tm-nudge,.tm-dice').forEach((el) => ro.observe(el)); }
    // the front is uncovered again: draw again (it was skipped while covered)
    const mo = card.current ? new MutationObserver(() => draw()) : null; if (card.current && mo) mo.observe(card.current, { attributes: true, attributeFilter: ['class'] });
    return () => { removeEventListener('resize', draw); visualViewport?.removeEventListener('resize', draw); ro?.disconnect(); mo?.disconnect(); };
  }, [lang]);
  // the lead photos cross-fade every 4.5 s
  useEffect(() => {
    const id = setInterval(() => { if (reduce() || document.hidden || card.current?.classList.contains('tm-covered')) return; const box = card.current?.querySelector('.tm-photos'); if (!box || box.children.length < 2) return;
      const imgs = [...box.children], i = imgs.findIndex((x) => x.classList.contains('on')); imgs[i]?.classList.remove('on'); imgs[(i + 1) % imgs.length].classList.add('on'); }, 4500);
    return () => clearInterval(id);
  }, []);
  // the dashed line and the dice hold still while the card is off screen
  useEffect(() => {
    const el = card.current; if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([en]) => el.classList.toggle('tm-still', !en?.isIntersecting), { rootMargin: '200px 0px' });
    io.observe(el); return () => io.disconnect();
  }, []);

  // the pick card sits in the middle of the space between the top chrome and the tab bar (both measured), never under
  // the bar; a plain scroll with no overshoot, instant under reduced motion
  const centrePick = () => {
    const el = card.current?.querySelector<HTMLElement>('.tm-deal') ?? card.current;
    if (!el) return;
    const chrome = document.querySelector('.chrome-top')?.getBoundingClientRect().bottom ?? 0;
    const tr = document.querySelector('.bnav, .tabbar')?.getBoundingClientRect();
    const tab = tr && tr.height > 0 && tr.top > 0 ? tr.top : window.innerHeight;
    const r = el.getBoundingClientRect();
    if (r.top >= chrome + 8 && r.bottom <= tab - 8) return; // already whole on screen: no movement at all
    const dy = r.top + r.height / 2 - (chrome + tab) / 2;
    if (Math.abs(dy) > 1) scrollBy({ top: dy, behavior: reduce() ? 'auto' : 'smooth' });
  };

  // one roll on the choice: open now first, then any time; city and area as chosen, else near the person, else Egypt
  const roll = async (ch: SurpriseChoice, dice?: Element | null) => {
    if (rolling) return;
    const my = ++rollId.current; // X (or a newer roll) while this one loads drops it: nothing is revealed after
    if (dice) animate(dice, { transform: ['rotate(0deg)', 'rotate(360deg)'] }, spring(0.2, 0.6));
    haptic();
    setRolling(true);
    try {
      const intent = INTENTS.find((x) => x.key === ch.intent);
      const cats = intent ? categories.filter((x) => (intent.cats as readonly string[]).includes(x.nameEn || '')) : [];
      const city = cities.find((x) => x.slug === ch.city);
      const where = city ? { cityId: city.id, region: ch.area ?? undefined } : pos ? { near: nearParam(pos)!, sort: 'distance', radiusKm: 50 } : {};
      // every tap asks the server again (no cache), one ask per category of the mood
      const ask = async (when?: string) => (await Promise.all((cats.length ? cats.map((x) => x.id) : [undefined]).map((categoryId) =>
        apiRequest<unknown>('GET', '/v1/places', { params: { ...where, categoryId, when, limit: 30 } }).then((r) => normalizePlaceList(r).items).catch(() => [] as unknown[])))).flat();
      let items = await ask('now');
      if (!items.length) items = await ask();
      const list = items.map((r) => toK(r as never, { cities, categories }, lang)).filter((p) => p.photos.length);
      const next = list.length ? pickNear(list, recent.current, Math.random) : null;
      if (my !== rollId.current) return;
      if (!next) { toast(c.home.takeMe.none); return; }
      // the pick's photo is fetched before the sweep (at most 900 ms), so the pick never arrives with an empty photo
      const src = photoMedium(next.photos[0]);
      if (src) await Promise.race([new Promise((r) => { const im = new Image(); im.src = src; im.decode().then(() => r(null), () => r(null)); }), new Promise((r) => setTimeout(r, 900))]);
      if (my !== rollId.current) return; // closed (X) while it loaded: nothing to reveal
      recent.current = [...recent.current, next.id].slice(-5);
      if (flippedRef.current) setUnder(deal); // Shuffle again: the old pick stays under the line until the new one covers it
      else {
        flippedRef.current = true; setFlipped(true); setSettled(false);
        // one movement: the page centres the card while the pick is revealed (row 54), never as a second jump after it
        requestAnimationFrame(centrePick);
      }
      setShown(false); setDeal(next); setSweep((n) => n + 1); // the sweep starts once both are rendered (layout effect below)
    } finally {
      setRolling(false);
    }
  };
  const total2 = (key: string) => { const x = INTENTS.find((i) => i.key === key); return x ? total(x) : null; };
  // Surprise me opens the choice first (owner, row 36); the pick card's "again" loops on it without asking
  const choose = (e?: React.MouseEvent<HTMLButtonElement>) => {
    const dice = e?.currentTarget.querySelector('.lucide') ?? null;
    openSheet(c.home.takeMe.surprise, <SurpriseSheet initial={choice} totals={total2} onGo={(ch) => { closeTop(); setChoice(ch); saveChoice(ch); void roll(ch, dice); }} />);
  };
  const again = (e: React.MouseEvent<HTMLButtonElement>) => void roll(choice, e.currentTarget.querySelector('.lucide'));
  // p 0 → 1: how much of the pick is uncovered. Web Animations on transform only (compositor), from the live value, so X
  // mid-sweep turns it back from where it is; a new pick starts from 0. Reduced motion: an instant swap.
  const sweepTo = (to: 0 | 1, from?: number) => {
    const clip = card.current?.querySelector<HTMLElement>('.tm-clip'), body = clip?.firstElementChild as HTMLElement | null;
    if (!clip || !body) return;
    const dir = lang === 'ar' ? -1 : 1, w = clip.offsetWidth;
    const p0 = from ?? (w ? 1 - Math.abs(new DOMMatrixReadOnly(getComputedStyle(clip).transform).m41) / w : 1 - to);
    const at = (p: number) => [`translateX(${-dir * (1 - p) * 100}%)`, `translateX(${dir * (1 - p) * 100}%)`];
    const [c0, b0] = at(p0), [c1, b1] = at(to);
    const opts: KeyframeAnimationOptions = { duration: reduce() ? 0 : 600 * Math.abs(to - p0), easing: 'cubic-bezier(.65,0,.35,1)', fill: 'both' }; // ease in-out cubic
    sweepAnims.current.forEach((a) => a.cancel());
    const a = clip.animate([{ transform: c0 }, { transform: c1 }], opts);
    sweepAnims.current = [a, body.animate([{ transform: b0 }, { transform: b1 }], opts)];
    a.finished.then(() => { if (to) { setUnder(null); setShown(true); } else setSettled(true); }, () => {}); // cancelled: a newer sweep took over
  };
  // runs after React committed the new pick and the old one under it, before the paint: no frame shows the front through the clip
  useLayoutEffect(() => { if (sweep) sweepTo(1, 0); }, [sweep]); // eslint-disable-line react-hooks/exhaustive-deps -- sweepTo reads only refs and stable setters
  const unflip = () => { rollId.current++; flippedRef.current = false; setFlipped(false); setShown(false); setUnder(null); sweepTo(0); };
  // most places first (proto), each with a photo of its own: the pool's, else the one its count request brought
  const cats = [...data.categories].sort((a, b) => (totalByCategory[b.id] ?? -1) - (totalByCategory[a.id] ?? -1));
  const photo = (cat: HomeData['categories'][number]) => photoMedium(pool.find((p) => p.cat === cat.en)?.photos[0]) || coverByCategory[cat.id] || photoFor([cat.en], 0);
  // every real photo the page already has for some categories: the pool's places, then the few each category's totals brought (no new request)
  const covers = useCatTotals()?.covers;
  const photosOf = (names: readonly string[], first?: string) => [...new Set([first, ...pool.filter((p) => names.includes(p.cat)).map((p) => photoMedium(p.photos[0])), ...categories.filter((x) => names.includes(x.nameEn || '')).flatMap((x) => covers?.[x.slug] ?? [])].filter((u): u is string => !!u))].slice(0, 8);
  // All cycles photos from every category: the first two of each, taken round by round so the kinds alternate
  const allPhotos = [0, 1].flatMap((r) => cats.map((cat) => photosOf([cat.en], photo(cat))[r])).filter((u, i, a): u is string => !!u && a.indexOf(u) === i);
  // row 99: each photo of All carries its category's name, so the person sees which kinds they roll over
  // row 141: the lead's own categories can have no place at all (Parks, the golden hour's, has none anywhere): its photos fall back to the
  // category covers, then every category's, then any place of the page, so the banner is never empty
  const leadShown = ([leadPhotos, photosOf(lead.cats), allPhotos, [...pool, ...data.pool].map((p) => photoMedium(p.photos[0]))] as (string | undefined)[][]).map((l) => l.filter((u): u is string => !!u)).find((l) => l.length)?.slice(0, 4) ?? [];
  // b45 #3: the banner, the two tiles and All share no photo (Eat and All both opened on the same Restaurants photo); a list left
  // empty takes an unused photo of the page, never a used one
  const split = splitPhotos([leadShown, ...rest.map((x, n) => photosOf(x.cats, photoFor(x.cats, n))), allPhotos], [4], [...pool, ...data.pool].map((p) => photoMedium(p.photos[0])));
  const leadUrls = split[0], tileUrls = split.slice(1, -1), allUrls = split[split.length - 1];
  // row 112: the same photo tile as the Category sheet; row 118: a kind with 0 places is not shown, one with none open says Closed
  const allCats = () => {
    openSheet(c.home.takeMe.everythingSheet, <div className="tm-sheet">{cats.map((cat) => ({ cat, n: counts([cat.en]) })).filter((r) => tileShown(r.n)).map(({ cat, n }, i) => <CatTile key={cat.id} i={i} icon={catIcon(cat.en)} label={cat.label} urls={photosOf([cat.en], photo(cat))} n={n} href={`${langPrefix(lang)}/explorer/?cat=${encodeURIComponent(cat.en)}`} />)}</div>);
  };
  // nothing with 0 places is shown (owner 2026-11-26, row 24): a tile stays only while its count loads, or when it has a place
  const tile = (x: Intent, n: number) => { const t = total(x); if (t != null && t < 1) return null; return <Link key={x.key} className="tm-pick press" href={`${langPrefix(lang)}/explorer/?intent=${x.key}`}><span className="tm-pick-img"><CycleImg urls={tileUrls[n] ?? []} /></span>
    <span className="tm-pick-name"><L n={x.icon} /><b>{c.intents[x.key]}</b></span><span className="tm-pick-n">{t != null ? placesText(lang, t) : ' '}</span></Link>; };
  return (
    <section className={`tm tm3${flipped ? ' flipped' : ''}${shown ? ' shown' : ''}${flipped || !settled ? ' tm-covered' : ''}`} aria-label={c.home.takeMe.aria} ref={card}>
      <div className="tm-front" inert={flipped}>
        <div className="tm-head"><div><b className="tm-q">{lang === 'ar' ? 'خرجني فين؟' : c.home.takeMe.question}</b><span className="tm-time" aria-label={`${c.home.takeMe.timeNow} ${t12(now, lang)}`} suppressHydrationWarning><L n="clock" />{t12(now, lang)}<span className="tm-nudge">{c.home.takeMe.cantPick}</span></span></div>
          <span className="tm-gap" aria-hidden="true" />
          <svg className="tm-route" aria-hidden="true"><path className="tm-route-base" /><circle className="tm-route-end" r="3" /></svg><div className="tm-rb" aria-hidden="true"><div className="tm-ra"><svg className="tm-route"><path className="tm-route-line" /></svg></div></div>
          <button className="tm-dice press" data-act="shuffle" aria-label={c.home.takeMe.surprise} aria-busy={rolling} disabled={rolling} onClick={choose}>{rolling ? <span className="tm-spin" aria-hidden="true" /> : <L n="dices" />}<span>{rolling ? c.home.takeMe.surpriseLoading : c.home.takeMe.surprise}</span></button></div>
        <Link className="tm-lead press" href={`${langPrefix(lang)}/explorer/?intent=${lead.key}${open ? '&when=now' : ''}${leadCity ? `&city=${leadCity.slug}` : ''}`} onClick={() => { if (leadCity) setLoc({ city: leadCity.slug, area: null }); }}><span className="tm-photos">{leadUrls.map((u, n) => <img decoding="async" key={String(u) + n} src={u} alt="" className={n ? '' : 'on'} loading={n === 0 ? 'eager' : 'lazy'} fetchPriority={n === 0 ? 'high' : undefined} />)}</span><span className="tm-fade" />
          <span className="tm-lead-text"><b>{c.moments[m.title]}</b>{leadCity ? <span className="tm-sub">{open ? <><i className="live" />{fill(c.home.takeMe.leadOpen, { n: open, place: leadName })}</> : <><L n="map-pin" />{leadName}</>}</span> : null}</span>
          <span className="tm-go"><L n="arrow-right" /></span></Link>
        <div className="tm-picks">{rest.map(tile)}<button className="tm-pick tm-pick-all press" data-act="all-cats" onClick={allCats}><span className="tm-pick-img"><CycleImg urls={allUrls} /></span><span className="tm-pick-name"><L n="compass" /><b>{c.home.takeMe.all}</b></span><span className="tm-pick-n">{fill(c.home.takeMe.kinds, { n: data.categories.length })}</span></button></div>
      </div>
      {under && flipped ? <div className="tm-back" aria-hidden="true" inert><DealCard key={`under-${under.id}`} p={under} rolling={false} onShuffle={() => {}} onBack={() => {}} choice={choice} onChange={() => {}} /></div> : null}
      {/* the pick, uncovered from the start edge up to the line; the line is the clip's end edge (line only, no knob: owner) */}
      <div className="tm-back tm-clip" aria-live="polite" inert={!flipped}><div className="tm-clip-in">{deal ? <DealCard key={deal.id} p={deal} rolling={rolling} onShuffle={again} onBack={unflip} choice={choice} onChange={() => choose()} /> : null}</div><i className="tm-sweep" aria-hidden="true" /></div>
    </section>
  );
}

// Surprise me: one random place that fits the city and area (variable reward)
function DealCard({ p, rolling, onShuffle, onBack, choice, onChange }: { p: KPlace; rolling: boolean; onShuffle: (e: React.MouseEvent<HTMLButtonElement>) => void; onBack: () => void; choice: SurpriseChoice; onChange: () => void }) {
  const { c, lang, now } = useK();
  const where = useChoiceLabel(choice);
  const st = openStateOf(p, now, lang);
  const href = placeHref(p, lang);
  const ref = useRef<HTMLDivElement>(null);
  useShowing(ref, 'takeme', p.id, 1);
  // no entrance of its own: it arrives by the card's sweep (row 243)
  // the photo and the name open the place like every other card; the buttons keep their own actions
  return <div className="tm-deal" ref={ref}><Link className="tm-deal-photo press" href={href} tabIndex={-1} aria-hidden="true"><img decoding="async" src={photoMedium(p.photos[0])} alt="" style={frameStyle(p.photos[0]?.f)} /></Link><span className="tm-fade" />
    <div className="tm-deal-top"><span className="tm-kicker"><L n="dices" />{c.home.takeMe.yourPick}</span><button type="button" className="tm-where press" data-act="surprise-change" onClick={onChange}><L n="sliders-horizontal" /><span>{where}</span></button><button className="icon-btn press tm-x" data-act="unflip" aria-label={c.common.back} onClick={onBack}><L n="x" /></button></div>
    <div className="tm-deal-text"><Link className="tm-deal-name press" href={href}><b dir="auto">{p.name}</b></Link><Meta p={p} extra={<><KmAway p={p} cls="meta-area" />{st ? <StatePill st={st} /> : null}</>} />
      <div className="tm-deal-actions"><Go5 p={p} /><button className="btn secondary press" data-act="shuffle" disabled={rolling} aria-busy={rolling} onClick={onShuffle}>{rolling ? <span className="tm-spin" aria-hidden="true" /> : <L n="dices" />}{rolling ? c.home.takeMe.surpriseLoading : c.home.takeMe.shuffleAgain}</button></div></div></div>;
}

/* ---------- right rail: Trending with its window menu ---------- */
const WINDOWS = ['live', '24h', '7d', '30d'] as const;
type Win = (typeof WINDOWS)[number];
export function TrendCard({ list }: { list: KPlace[] }) {
  const { c, lang } = useK(), loc = useKS((s) => s.loc);
  const where = usePlaceName();
  const [win, setWin] = useState<Win>('24h');
  // ranked for the chosen window in the chosen place: the trending route for 24 h and 7 days (Live reads the last 24 h),
  // the cards' 30-day views for 30 days; the Egypt-wide list only while those load
  const api = win === '30d' ? null : win === 'live' ? '10m' : win;
  const { places: ranked, live, quiet } = useTrendList(api, 5);
  const here = list.filter((p) => (!loc.city || p.citySlug === loc.city) && (!loc.area || p.area === loc.area));
  const base = here.length >= 3 ? here : list;
  const shown = (api && ranked?.length ? ranked : win === '30d' ? [...base].sort((a, b) => (b.d30?.views ?? 0) - (a.d30?.views ?? 0)) : base).filter((p) => p.photos.length);
  const [menu, setMenu] = useState(false);
  const rows = useRef<HTMLDivElement>(null);
  const played = useRef<string | null>(null); // a kept Home (KeepAlive) runs its effects again on return: the rows come in once per window, not per visit
  useEffect(() => { if (played.current === win) return; played.current = win; rows.current?.querySelectorAll('.trend-row').forEach((r, n) => animate(r, { opacity: [0, 1], transform: ['translateY(6px)', 'translateY(0)'] }, { ...spring(0, 0.35), delay: 0.03 * n })); }, [win]);
  if (!shown.length) return null;
  const rowWin: Win = quiet ? '24h' : win;
  return <section className="card rail-card trend-card"><div className="trend-head"><h2 className="t-head"><L n="flame" /> {c.trending.title} <span className="t-small">{fill(c.trending.in, { place: where })}</span></h2>
    <span className="trend-pick"><button className="trend-win press" data-act="trend-win" aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu((x) => !x)}>{win === 'live' ? <i className="live" /> : <L n="clock" />}{c.trending.windows[win]}<L n="chevron-down" /></button>
      {menu ? <TrendMenu win={win} onPick={(w) => { haptic(); setWin(w); setMenu(false); }} /> : null}</span></div>
    {win === 'live' && quiet ? <p className="t-small trend-quiet">{c.trending.quiet}</p> : null}
    <div ref={rows} style={{ display: 'contents' }}>{shown.slice(0, 5).map((p, i) => <TrendRow key={p.id} p={p} i={i} win={rowWin} live={live.get(p.id)} href={placeHref(p, lang)} />)}</div></section>;
}
function TrendMenu({ win, onPick }: { win: Win; onPick: (w: Win) => void }) {
  const { c } = useK();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) animate(ref.current, { opacity: [0, 1], transform: ['scale(.94)', 'scale(1)'] }, spring(0, 0.3)); }, []);
  return <div className="trend-menu" role="menu" ref={ref}>{WINDOWS.map((v) => <button key={v} className="option press" role="menuitemradio" aria-checked={v === win} data-act="trend-set" onClick={() => onPick(v)}>{v === 'live' ? <i className="live" /> : <L n="clock" />}<span className="grow">{c.trending.windows[v]}</span><Ic n="check" cls="check" /></button>)}</div>;
}
// views in the window and growth against the window before it (viewsPrev) come from the stats route; hidden until it answers
function TrendRow({ p, i, win, live, href }: { p: KPlace; i: number; win: Win; live?: { taps: number; views: number }; href: string }) {
  const { c } = useK();
  const s = usePlaceStats(p.id);
  const w = win === 'live' ? undefined : win === '24h' ? s?.d1 : win === '7d' ? s?.d7 : s?.d30;
  const n = w?.views, g = w?.viewsPrev ? w.views / w.viewsPrev - 1 : 0; // nothing before: no growth figure (proto)
  return <div className="trend-row" data-item><span className="trend-n">{i + 1}</span><Link className="trend-main press" href={href}><FrameImg f={p.photos[0]?.f} decoding="async" src={p.photos[0]?.s} alt="" /><span className="grow"><b dir="auto">{p.name}</b>
    <span className="trend-stat">{win === 'live' ? (live ? <span><i className="live" />{fill(c.trending.liveTaps, { n: live.taps })} · {fill(c.trending.liveViews, { n: live.views })}</span> : null) : n == null ? null : <><span><Ic n="eye" />{k(n)}</span>
      {g > 0.02 ? <span className="up"><L n="trending-up" />{Math.round(g * 100)}%</span> : g < -0.02 ? <span className="down"><L n="trending-down" />{Math.round(-g * 100)}%</span> : null}</>}</span></span></Link><Go5 p={p} small /></div>;
}


