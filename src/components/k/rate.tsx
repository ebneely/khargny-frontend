'use client';
// Row 21 (W65, spec briefs/b43/w64-ratings-ui-spec.md; the app's W64 Rate.tsx on the website): rate a trip and its organizer,
// and read reviews. The rate sheet (two parts, either may be skipped, not both), the My trips Past action, a review row
// (reply indented, report from its menu), the listing's Reviews section, the organizer summary (averages, 5..1 bars, top tags)
// and the paged "See all" sheet. Rules: reviews.ts (Vitest). Motion: transform/opacity only (star pop, bars grow, part reveal).
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { animate } from 'motion';
import { fill } from '@5argny/core/copy';
import { ApiError } from '@/lib/api/client';
import { deleteReview, reportReview, reviewState, saveReview, useReviewPages, useReviews, useTripsToken, type RatingSummary, type Review } from '@/lib/trips/api';
import { L, Ic } from './icons';
import { Btn, Group, IconBtn } from './bits';
import { Sk } from './states';
import { useK, haptic, reduce, spring } from './KProvider';
import { HOST_TAGS, REPORT_REASONS, averageLabel, distributionRows, draftOf, reviewAction, reviewBody, reviewErrorKey, type Draft, type HostTag, type OwnReview } from './reviews';

type Copy = ReturnType<typeof useK>['c'];
const errorText = (c: Copy, e: unknown) => c.rate.errors[reviewErrorKey(e instanceof ApiError ? e.code : 'NETWORK') as keyof Copy['rate']['errors']];
const dateOf = (iso: string, lang: string) => new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Read-only stars, the listing's existing look (a half star at .5). */
export function Stars({ r }: { r: number }) {
  const { c } = useK();
  return <span className="stars" role="img" aria-label={fill(c.rate.starsAria, { n: Math.round(r * 10) / 10 })}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={r >= i - 0.25 ? 'on' : r >= i - 0.75 ? 'half' : ''}><L n="star" /></i>)}</span>;
}

/** 1..5 stars, 0 = not rated: a radio group (arrow keys move), each tap pops its star (transform only). */
function StarPicker({ value, onChange, label, part }: { value: number; onChange: (n: number) => void; label: string; part: string }) {
  const { c } = useK();
  const r = c.rate;
  const pick = (i: number, el: HTMLElement) => {
    haptic(); onChange(i);
    if (!reduce()) animate(el.firstElementChild!, { transform: ['scale(.86)', 'scale(1.18)', 'scale(1)'] }, { duration: 0.3, ease: 'easeOut' });
  };
  const key = (e: React.KeyboardEvent) => {
    // Right/Left follow the reading direction (Left is "more" in Arabic); Up/Down never flip
    const flip = (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1;
    const d = (e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0) * flip;
    if (!d) return;
    e.preventDefault();
    onChange(Math.max(1, Math.min(5, value + d)));
  };
  return <div className="rate-stars" role="radiogroup" aria-label={label} onKeyDown={key} data-stars={part}>
    {[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" role="radio" aria-checked={i === value} aria-label={`${fill(r.starsAria, { n: i })}, ${r.stars[i as 1]}`}
      tabIndex={i === (value || 1) ? 0 : -1} className={`rate-star press${i <= value ? ' on' : ''}`} data-act={`star-${part}-${i}`} onClick={(e) => pick(i, e.currentTarget)}><L n="star" /></button>)}
    <span className="rate-word" aria-hidden="true">{value ? r.stars[value as 1] : ''}</span>
  </div>;
}

/** One part of the review: its title, the stars and, once rated, what goes with them (fades in). */
function Part({ title, part, stars, onStars, onClear, children }: { title: string; part: string; stars: number; onStars: (n: number) => void; onClear: () => void; children: ReactNode }) {
  const { c } = useK();
  const more = useRef<HTMLDivElement>(null);
  const shown = stars > 0;
  useEffect(() => { if (shown && more.current && !reduce()) animate(more.current, { opacity: [0, 1], transform: ['translateY(-4px)', 'translateY(0)'] }, spring(0, 0.25)); }, [shown]);
  return <section className="rate-part" data-part={part}>
    <div className="row" style={{ minHeight: 32 }}><b className="grow t-head">{title}</b>{shown ? <Btn label={c.rate.clear} kind="plain" act={`skip-${part}`} onClick={(e) => { e.preventDefault(); onClear(); }} /> : null}</div>
    <StarPicker value={stars} onChange={onStars} label={title} part={part} />
    {shown ? <div ref={more} style={{ display: 'grid', gap: 8 }}>{children}</div> : null}
  </section>;
}

/** Opens the rate sheet for a booking: a new review, or an edit of the one given. */
export function useRateSheet() {
  const { c, openSheet } = useK();
  return (bookingId: string, review: OwnReview | null) => { haptic(); openSheet(review ? c.rate.editTitle : c.rate.title, <RateSheet bookingId={bookingId} review={review} />); };
}

export function RateSheet({ bookingId, review }: { bookingId: string; review: OwnReview | null }) {
  const { c, lang, openSheet, closeTop, toast } = useK();
  const r = c.rate, qc = useQueryClient();
  const [d, setD] = useState<Draft>(() => draftOf(review));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editing = !!review;
  const put = <K extends keyof Draft>(k: K, v: Draft[K]) => { setError(''); setD((x) => ({ ...x, [k]: v })); };
  const toggle = (t: string) => { haptic(); setError(''); setD((x) => ({ ...x, hostTags: x.hostTags.includes(t) ? x.hostTags.filter((y) => y !== t) : [...x.hostTags, t] })); };
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const body = reviewBody(d);
    if (body === 'empty') return setError(r.errors.empty);
    setBusy(true); setError('');
    try {
      await saveReview(bookingId, body, editing);
      void qc.invalidateQueries({ queryKey: ['trips'] });
      toast(editing ? r.saved : r.sent);
      closeTop();
    } catch (x) { setError(errorText(c, x)); } finally { setBusy(false); }
  };
  return <form className="corr rate-sheet" noValidate onSubmit={(e) => void send(e)} style={{ padding: '4px 0 16px' }} data-form="rate">
    <p className="t-small" style={{ margin: '0 0 4px' }}>{r.skipNote}</p>
    <Part title={r.trip} part="trip" stars={d.tripStars} onStars={(n) => put('tripStars', n)} onClear={() => put('tripStars', 0)}>
      <label className="corr-field" style={{ margin: 0 }}><textarea rows={2} value={d.tripText} onChange={(e) => put('tripText', e.target.value)} placeholder={r.tripPlaceholder} aria-label={r.tripPlaceholder} maxLength={1000} dir="auto" data-field="trip-text" /></label>
    </Part>
    <Part title={r.host} part="host" stars={d.hostStars} onStars={(n) => put('hostStars', n)} onClear={() => put('hostStars', 0)}>
      <div className="rate-tags" role="group" aria-label={r.host}>{HOST_TAGS.map((t) => <button key={t} type="button" className="chip press" aria-pressed={d.hostTags.includes(t)} data-tag={t} onClick={() => toggle(t)}>{d.hostTags.includes(t) ? <L n="check" /> : null}{r.tags[t]}</button>)}</div>
      <label className="corr-field" style={{ margin: 0 }}><textarea rows={2} value={d.hostText} onChange={(e) => put('hostText', e.target.value)} placeholder={r.hostPlaceholder} aria-label={r.hostPlaceholder} maxLength={1000} dir="auto" data-field="host-text" /></label>
    </Part>
    {review ? <p className="t-small" style={{ margin: '8px 0 0' }}>{fill(r.editUntil, { date: dateOf(review.editableUntil, lang) })}</p> : null}
    {error ? <p className="t-small" role="alert" data-problem style={{ color: 'var(--warn)', fontWeight: 700, margin: '10px 0 0' }}>{error}</p> : null}
    <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
      <button type="submit" className="btn primary wide press" disabled={busy} aria-busy={busy} data-act="rate-send">{busy ? r.sending : editing ? r.save : r.send}</button>
      {review ? <Btn label={<><L n="trash-2" />{r.delete}</>} kind="plain" act="rate-delete" wide onClick={(e) => { e.preventDefault(); openSheet(r.deleteQ, <DeleteSheet bookingId={bookingId} />); }} /> : null}
    </div>
  </form>;
}

function DeleteSheet({ bookingId }: { bookingId: string }) {
  const { c, closeTop, dismissActions, toast } = useK();
  const r = c.rate, qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await deleteReview(bookingId); void qc.invalidateQueries({ queryKey: ['trips'] }); toast(r.deleted); dismissActions(); }
    catch (x) { setError(errorText(c, x)); setBusy(false); }
  };
  return <div style={{ padding: '4px 0 16px', display: 'grid', gap: 8 }} data-form="rate-delete">
    {error ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: 0 }}>{error}</p> : null}
    <Btn label={r.keep} kind="secondary" act="delete-keep" wide onClick={() => closeTop()} />
    <button type="button" className="btn primary wide press" style={{ background: '#F05252', color: '#fff' }} disabled={busy} aria-busy={busy} data-act="delete-confirm" onClick={() => void remove()}>{r.deleteYes}</button>
  </div>;
}

/** Under a Past row that ended: "Rate your trip", or the stars given + Edit (48 h), or only the stars. */
export function RateAction({ bookingId }: { bookingId: string }) {
  const { c } = useK();
  const open = useRateSheet();
  const q = useQuery({ queryKey: ['trips', 'review', bookingId], staleTime: 60_000, retry: false, queryFn: () => reviewState(bookingId) });
  const s = q.data, action = reviewAction(s);
  if (!action || !s) return null;
  if (action === 'rate') return <div className="rate-act" data-rate={action}><Btn label={<><L n="star" />{c.rate.rate}</>} kind="primary" act="rate-open" onClick={() => open(bookingId, null)} /></div>;
  const given = s.review!.tripStars ?? s.review!.hostStars ?? 0;
  return <div className="rate-act" data-rate={action}><span className="t-small">{c.rate.yourRating}</span><Stars r={given} />
    {action === 'edit' ? <Btn label={<><L n="pencil-line" />{c.rate.edit}</>} kind="secondary" act="rate-edit" onClick={() => open(bookingId, s.review)} /> : null}</div>;
}

/** Report a review: the reasons in a sheet. Signed out: a toast asks to sign in. */
export function useReportReview() {
  const { c, openSheet, dismissActions, toast } = useK();
  const token = useTripsToken();
  const r = c.rate;
  return (id: string) => {
    haptic();
    if (!token) return toast(r.signInToReport);
    openSheet(r.reportQ, <div data-form="report-review">{REPORT_REASONS.map((k) => <button key={k} type="button" className="option press" data-reason={k} onClick={() => {
      dismissActions();
      reportReview(id, k).then(() => toast(r.reported), (e) => toast(errorText(c, e)));
    }}><Ic n="flag" /><span className="grow">{r.reasons[k]}</span></button>)}</div>);
  };
}

const tagWords = (c: Copy, lang: string, tags: string[]) => tags.map((t) => c.rate.tags[t as HostTag] ?? t).join(lang === 'ar' ? '، ' : ', ');

/** One review: who, stars, when, text (+ the organizer's tags on the organizer side), the trip on the organizer's list, the reply indented. */
export function ReviewRow({ r, side, onReport }: { r: Review; side: 'trip' | 'host'; onReport: (id: string) => void }) {
  const { c, lang } = useK();
  const host = side === 'host' && r.hostStars != null;
  const stars = host ? r.hostStars! : r.tripStars ?? r.hostStars ?? 0;
  const text = host ? r.hostText : r.tripText ?? (r.tripStars == null ? r.hostText : null);
  const trip = lang === 'en' ? r.tripTitleEn || r.tripTitle : r.tripTitle || r.tripTitleEn;
  return <article className="rev" data-review={r.id}>
    <div className="rev-top"><span className="rev-av" aria-hidden="true">{r.name[0] ?? '?'}</span><b dir="auto">{r.name}</b><Stars r={stars} /><span className="t-small grow">{dateOf(r.createdAt, lang)}</span>
      <IconBtn icon="more" label={c.rate.report} cls="rev-more" act="review-more" onClick={() => onReport(r.id)} /></div>
    {side === 'host' && trip ? <p className="t-small" style={{ marginTop: 2 }} dir="auto">{fill(c.rate.wentOn, { trip })}</p> : null}
    {host && r.hostTags.length ? <p className="rev-tags">{tagWords(c, lang, r.hostTags)}</p> : null}
    {text ? <p dir="auto">{text}</p> : null}
    {r.reply ? <div className="rev-reply" data-reply><b className="t-small">{c.rate.reply}</b><p dir="auto">{r.reply.text}</p></div> : null}
  </article>;
}

function ListSkeleton() {
  return <div aria-busy="true" style={{ display: 'grid', gap: 12, padding: '12px 0' }}>{[180, 240, 140].map((w) => <Sk key={w} w={w} h={14} r={7} />)}</div>;
}
function LoadFailed({ retry }: { retry: () => unknown }) {
  const { c } = useK();
  return <div style={{ display: 'grid', gap: 10, justifyItems: 'start', padding: '8px 0' }} data-state="reviews-failed"><p className="t-small" role="alert">{c.rate.loadFailed}</p><Btn label={c.rate.retry} act="reviews-retry" onClick={() => void retry()} /></div>;
}

/** "See all": the paged list in its own sheet; the next page loads when the end scrolls into view. */
export function AllReviews({ path, side }: { path: string; side: 'trip' | 'host' }) {
  const { c } = useK();
  const q = useReviewPages(path);
  const onReport = useReportReview();
  const end = useRef<HTMLDivElement>(null);
  const list = q.data?.pages.flat() ?? [];
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    const el = end.current; if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !isFetchingNextPage) void fetchNextPage(); }, { rootMargin: '200px' });
    io.observe(el); return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, list.length]);
  return <div style={{ padding: '0 0 16px' }} data-list="all-reviews">
    {q.isPending ? <ListSkeleton /> : q.isError && !list.length ? <LoadFailed retry={q.refetch} /> : !list.length ? <p className="t-small">{c.rate.noReviews}</p>
      : list.map((r) => <ReviewRow key={r.id} r={r} side={side} onReport={onReport} />)}
    <div ref={end} aria-hidden="true" />
    {isFetchingNextPage ? <ListSkeleton /> : null}
  </div>;
}

/** The big number (or "New") with the stars and the count; `label` on the organizer page. */
function Average({ s, label, kind }: { s: RatingSummary; label?: string; kind: string }) {
  const { c, lang } = useK();
  const avg = averageLabel(s, lang);
  return <div className="rev-sum" data-average={kind}>{label ? <span className="rev-sum-label t-small">{label}</span> : null}<b>{avg ?? c.rate.isNew}</b>{avg ? <Stars r={s.avg!} /> : null}
    <span className="t-small">{s.count === 1 ? c.rate.countOne : fill(c.rate.count, { n: s.count })}</span></div>;
}

/** The listing's Reviews section: the trip's average and count, the newest three, See all. Asked after the listing has drawn. */
export function TripReviews({ tripId, summary }: { tripId: string; summary: RatingSummary }) {
  const { c, openSheet } = useK();
  const path = `/trips/${encodeURIComponent(tripId)}/ratings`;
  const q = useReviews(path, 3);
  const onReport = useReportReview();
  const list = q.data;
  const count = Math.max(summary.count, list?.length ?? 0);
  return <Group title={c.rate.reviews} label="reviews">
    {list === undefined ? (q.isError ? <LoadFailed retry={q.refetch} /> : <ListSkeleton />)
      : !list.length ? <p className="t-small" data-state="no-reviews">{c.rate.noReviews}</p>
      : <>
        <Average s={{ ...summary, count }} kind="trip" />
        {list.map((r) => <ReviewRow key={r.id} r={r} side="trip" onReport={onReport} />)}
        {count > list.length ? <Btn label={c.rate.seeAll} act="reviews-all" onClick={() => openSheet(c.rate.reviews, <AllReviews path={path} side="trip" />)} /> : null}
      </>}
  </Group>;
}

/** The 5..1 bars: each grows from the reading-start edge (scaleX, transform only). */
function Bars({ d }: { d?: Record<string, number> }) {
  const { c } = useK();
  const ref = useRef<HTMLDivElement>(null);
  const rows = distributionRows(d);
  useEffect(() => { const el = ref.current; if (el && !reduce()) animate(el.querySelectorAll('.rate-bar i'), { transform: ['scaleX(0)', 'scaleX(1)'] }, spring(0, 0.5)); }, []);
  return <div className="rate-bars" ref={ref} data-bars>{rows.map((b) => <div key={b.stars} className="rate-bar-row" role="img" aria-label={`${fill(c.rate.starsAria, { n: b.stars })}: ${b.count}`} data-bar={b.stars}>
    <span aria-hidden="true">{b.stars}</span><span className="rate-bar" aria-hidden="true"><i style={{ width: `${Math.round(b.share * 100)}%` }} /></span><span aria-hidden="true">{b.count}</span></div>)}</div>;
}

/** How many reviews the organizer page shows before See all (a full first page means there may be more). */
const HOST_PREVIEW = 5;

/** The organizer page: host and trip averages, the 5..1 bars of the host stars, the top three tags, the newest reviews, See all. */
export function HostReviews({ agencyId, host, trip, distribution, topTags }: { agencyId: string; host: RatingSummary; trip: RatingSummary; distribution?: Record<string, number>; topTags?: { tag: string; count: number }[] }) {
  const { c, openSheet } = useK();
  const path = `/listers/${encodeURIComponent(agencyId)}/reviews`;
  const q = useReviews(path, HOST_PREVIEW);
  const onReport = useReportReview();
  const list = q.data;
  const empty = list !== undefined && !list.length && !host.count && !trip.count;
  return <Group title={c.rate.reviews} label="reviews">
    {empty ? <p className="t-small" data-state="no-reviews">{c.rate.noReviews}</p> : <>
      <Average s={host} label={c.rate.hostRating} kind="host" />
      <Average s={trip} label={c.rate.tripRating} kind="trip" />
      {host.count ? <Bars d={distribution} /> : null}
      {topTags?.length ? <div className="rate-top" data-top-tags><span className="t-small" style={{ fontWeight: 700 }}>{c.rate.topTags}</span>
        <div className="rate-tags">{topTags.map((t) => <span key={t.tag} className="chip" data-tag={t.tag}>{c.rate.tags[t.tag as HostTag] ?? t.tag}<em>{t.count}</em></span>)}</div></div> : null}
      {list === undefined ? (q.isError ? <LoadFailed retry={q.refetch} /> : <ListSkeleton />) : list.map((r) => <ReviewRow key={r.id} r={r} side="host" onReport={onReport} />)}
      {list && list.length >= HOST_PREVIEW ? <Btn label={c.rate.seeAll} act="reviews-all" onClick={() => openSheet(c.rate.reviews, <AllReviews path={path} side="host" />)} /> : null}
    </>}
  </Group>;
}
