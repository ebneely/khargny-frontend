'use client';
/* eslint-disable @next/next/no-img-element -- covers come from the tourism API, drawn as the Marketplace draws them */
// W52 (rows 13 + 14): book a Marketplace trip and see your trips. Book: sign in (the Account sheet), finish the tourism
// profile (the existing /trips/sign-in step, reused), then "Who's coming?" (adults + kids, the total, the pay line) and
// POST /tourism/customer/bookings. My trips: GET /tourism/customer/bookings?scope=, one booking as a sheet, its messages, cancel.
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { animate } from 'motion';
import { langPrefix } from '@5argny/core/rules/locale';
import { fill } from '@5argny/core/copy';
import { coverSrc, tripsRequest, useMe, useTrip, useTripsToken, type Message, type Reward, type Trip } from '@/lib/trips/api';
import { focusOf, frameStyle } from '@/lib/photo-frame';
import { L } from './icons';
import { FrameImg } from './frame-img';
import { Btn, Bit, Seg, Tag } from './bits';
import { Shell } from './Shell';
import { Failed, StateBlock, Sk } from './states';
import { useK, haptic, spring } from './KProvider';
import { AuthSheet } from './account';
import { tripDate, tripTitle } from './market-filters';
import { RateAction } from './rate';
import { useLength } from './trip-length';
import { tripRoute } from '@/lib/trips/route';
import { adultsMax, bookProblem, clampParty, egpNumber, kidPrice, kidsMax, partyLine, partyTotal, pastStatus, tripTime, type BookProblem } from './booking-rules';

/** A row of GET /tourism/customer/bookings (W43 My trips). */
export type BookingRow = {
  id: string; status: 'booked' | 'cancelled'; adults: number; kids: number; seats: number; totalEgp: number | null; createdAt: string; cancelledAt: string | null; rated: boolean;
  trip: { id: string; title: string; titleEn: string | null; destination: string; startsAt: string; endsAt: string; status: string; priceEgp: number; kidPriceEgp: number | null; monitored: boolean; coverUrl: string | null; focus?: unknown };
  agency: { id: string; name: string };
};
type Booked = { booking: { id: string; adults?: number; kids?: number; seats: number }; reward: Reward | null };

/** "1,250 EGP" / "1,250 ج.م"; 0 is "Free". */
function useMoney() {
  const { c } = useK();
  return (n: number) => (n ? fill(c.book.egp, { n: egpNumber(n) }) : c.book.free);
}

/**
 * Tap Book: signed out → sign in, then on; else the sheet. b47 #8: no national ID or profile step any more, a phone-verified
 * customer just books (an unverified phone is refused by the server and the phone gate takes over, see BookSheet).
 */
export function useBook() {
  const { c, openSheet } = useK();
  const me = useMe();
  const sheet = (id: string) => openSheet(c.book.title, <BookSheet id={id} />);
  return (t: Pick<Trip, 'id'>) => {
    haptic();
    if (!me.token || me.isError) return openSheet(c.account.signIn, <AuthSheet start="in" onDone={() => sheet(t.id)} />);
    sheet(t.id);
  };
}

function Stepper({ label, value, min, max, onChange, act }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; act: string }) {
  const { c } = useK();
  const step = (d: number) => { haptic(); onChange(Math.min(max, Math.max(min, value + d))); };
  return <div className="row book-step" role="group" aria-label={label} data-step={act}><span className="grow"><b>{label}</b></span>
    <span className="stepper">
      <button type="button" className="icon-btn filled press" aria-label={`${c.book.fewer}: ${label}`} disabled={value <= min} data-act={`${act}-minus`} onClick={() => step(-1)}><L n="minus" /></button>
      <output aria-live="polite">{value}</output>
      <button type="button" className="icon-btn filled press" aria-label={`${c.book.more}: ${label}`} disabled={value >= max} data-act={`${act}-plus`} onClick={() => step(1)}><L n="plus" /></button>
    </span></div>;
}

/** "Who's coming?": the party, its price, the pay line, Book; then "You're booked" in the same sheet. */
export function BookSheet({ id }: { id: string }) {
  const { c, lang, openSheet, dismissAll, go } = useK();
  const b = c.book, money = useMoney(), length = useLength();
  const qc = useQueryClient();
  const { data: t, refetch } = useTrip(id);
  const [adults, setAdults] = useState(1);
  const [kids, setKids] = useState(0);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<BookProblem | null>(null);
  const [done, setDone] = useState<Booked | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = doneRef.current; if (!done || !el) return;
    animate(el.querySelector('.book-check')!, { transform: ['scale(.4)', 'scale(1)'], opacity: [0, 1] }, spring(0.45, 0.5));
    animate(el.querySelectorAll('.book-done > :not(.book-check)'), { opacity: [0, 1], transform: ['translateY(8px)', 'translateY(0)'] }, { ...spring(0, 0.4), delay: 0.1 });
  }, [done]);
  if (!t) return <div style={{ padding: '4px 0 16px', display: 'grid', gap: 10 }}><Sk w="100%" h={44} r={12} /><Sk w="100%" h={44} r={12} /><Sk w="100%" h={90} r={12} /></div>;

  const kidsOn = t.kidsAllowed !== false, k = kidsOn ? kids : 0;
  const free = !t.monitored; // a free (unmonitored) trip needs the disclaimer ticked (422 DISCLAIMER_REQUIRED)
  const total = partyTotal(t, adults, k), seats = adults + k;
  const route = tripRoute(t, lang, c.market.from);
  const myTrips = () => dismissAll(() => go(`${langPrefix(lang)}/account/trips/`));
  const message = (bookingId: string) => openSheet(b.message, <ThreadSheet bookingId={bookingId} />);

  if (done) {
    const a = done.booking.adults ?? adults, kk = done.booking.kids ?? k;
    return <div className="book-done" ref={doneRef} data-book="done" role="status">
      <span className="book-check"><L n="check" /></span>
      <h2 className="t-display">{b.booked}</h2>
      <p style={{ fontWeight: 700 }}>{tripTitle(t, lang)}</p>
      <p className="t-small" data-party>{partyLine(b, a, kk)}</p>
      {done.reward ? <p className="book-reward t-small"><L n="banknote" /><span>{fill(b.reward, { n: egpNumber(done.reward.amountEgp), agency: t.agency.name })}</span></p> : null}
      <div className="book-done-acts"><Btn label={b.myTrips} kind="primary" act="book-my-trips" wide onClick={myTrips} /><Btn label={b.message} kind="secondary" act="book-message" wide onClick={() => message(done.booking.id)} /></div>
    </div>;
  }

  const left = t.seatsLeft;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(null);
    if (free && !ok) return setProblem('disclaimer');
    setBusy(true);
    try {
      const r = await tripsRequest<Booked>('POST', '/customer/bookings', { tripId: t.id, adults, kids: k, ...(free ? { acceptDisclaimer: true } : {}) });
      setDone(r);
      void qc.invalidateQueries({ queryKey: ['trips'] });
    } catch (x) {
      const p = bookProblem(x);
      // an unverified phone: the verify screen (PhoneGate) takes over, as for "Message the host"
      if (x && typeof x === 'object' && (x as { code?: string }).code === 'PHONE_NOT_VERIFIED') void qc.invalidateQueries({ queryKey: ['phone', 'me'] });
      if (p === 'seats') {
        // the seats moved under us: read them again and bring the party back inside them
        const fresh = (await refetch()).data;
        const cp = clampParty(adults, k, fresh?.seatsLeft ?? 0, kidsOn);
        setAdults(cp.adults); setKids(cp.kids);
      }
      setProblem(p);
    } finally { setBusy(false); }
  };
  const seatsMsg = left <= 0 ? b.errors.seatsNone : left === 1 ? b.errors.seatsOne : fill(b.errors.seats, { n: left });
  const problemText = problem === 'seats' ? seatsMsg : problem === 'already' ? b.errors.already : problem === 'closed' ? b.errors.closed : problem === 'disclaimer' ? b.errors.disclaimer : problem === 'signin' ? b.errors.signIn : problem === 'ownTrip' ? b.errors.ownTrip : problem ?b.errors.other : '';
  const kidsLine = k === 1 ? b.kidOne : fill(b.kidsN, { n: k });
  return <form className="corr book-sheet" noValidate onSubmit={(e) => void send(e)} style={{ padding: '4px 0 16px' }} data-form="book">
    <div className="book-trip" data-book-trip style={{ margin: '0 0 8px' }}>
      <p className="t-small" style={{ margin: 0, fontWeight: 600 }}>{tripTitle(t, lang)}</p>
      <p className="bits" style={{ marginTop: 4 }}><Bit icon="calendar">{tripDate(t, lang)}</Bit><Bit icon="clock">{length(t)}</Bit></p>
      {route ? <p className="t-small" data-route style={{ marginTop: 2 }}>{route}</p> : null}
    </div>
    <Stepper label={b.adults} value={adults} min={1} max={adultsMax(left, k)} onChange={setAdults} act="adults" />
    {kidsOn ? <>
      <Stepper label={b.kids} value={kids} min={0} max={kidsMax(left, adults)} onChange={setKids} act="kids" />
      <p className="t-small book-babies"><L n="baby" />{b.babies}</p>
    </> : null}
    <div className="book-lines" data-lines>
      {t.priceEgp ? <div className="row" data-line="adults"><span className="grow">{fill(b.priceLine, { party: partyLine(b, adults, 0), price: money(t.priceEgp) })}</span><span>{money(adults * t.priceEgp)}</span></div> : null}
      {k && kidPrice(t) ? <div className="row" data-line="kids"><span className="grow">{fill(b.priceLine, { party: kidsLine, price: money(kidPrice(t)) })}</span><span>{money(k * kidPrice(t))}</span></div> : null}
      {k && !kidPrice(t) && t.priceEgp ? <div className="row" data-line="kids"><span className="grow">{kidsLine}</span><span>{b.free}</span></div> : null}
      <div className="row book-total" data-line="total"><b className="grow">{b.total}</b><b data-total>{money(total)}</b></div>
    </div>
    {free ? <label className="row" style={{ alignItems: 'flex-start', marginBottom: 10 }}><input type="checkbox" checked={ok} onChange={(e) => { setOk(e.target.checked); if (problem === 'disclaimer') setProblem(null); }} style={{ marginTop: 4 }} data-act="book-accept" /><span className="t-small grow">{b.disclaimer}</span></label> : null}
    <p className="t-small book-pay"><L n="wallet" />{b.pay}</p>
    {problemText ? <div className="book-problem" role="alert" data-problem={problem}><p className="t-small" style={{ color: 'var(--warn)', fontWeight: 700, margin: 0 }}>{problemText}</p>
      {problem === 'already' ? <Btn label={b.myTrips} kind="secondary" act="book-my-trips" onClick={myTrips} /> : null}
      {problem === 'signin' ? <Btn label={c.account.signIn} kind="secondary" act="book-sign-in" onClick={() => openSheet(c.account.signIn, <AuthSheet start="in" />)} /> : null}</div> : null}
    <button type="submit" className="btn primary wide press" disabled={busy || left <= 0 || problem === 'closed'} aria-busy={busy} data-act="book-confirm">
      {seats === 1 ? b.confirmOne : fill(b.confirm, { n: seats })}<span aria-hidden="true">·</span>{money(total)}
    </button>
  </form>;
}

/** The booking's messages with the organizer (GET|POST bookings/:id/messages, every 5 s while open). */
export function ThreadSheet({ bookingId }: { bookingId: string }) {
  const { c } = useK();
  const m = c.myTrips;
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: ['trips', 'messages', bookingId], queryFn: () => tripsRequest<Message[]>('GET', `/customer/bookings/${encodeURIComponent(bookingId)}/messages`), refetchInterval: 5000 });
  const n = q.data?.length ?? 0;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [n]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setError('');
    try { await tripsRequest('POST', `/customer/bookings/${encodeURIComponent(bookingId)}/messages`, { body }); setBody(''); await q.refetch(); }
    catch { setError(c.book.errors.other); }
  };
  return <form className="corr" onSubmit={(e) => void send(e)} style={{ padding: '4px 0 16px' }} data-form="thread">
    <p className="t-small book-pay"><L n="shield-check" />{m.messagesNote}</p>
    <div className="book-thread" ref={list} role="log" aria-live="polite">
      {n ? q.data!.map((x) => <p key={x.id} className={`book-msg${x.sender === 'customer' ? ' mine' : ''}`} dir="auto">{x.body}</p>) : <p className="t-small">{m.noMessages}</p>}
    </div>
    <div className="row" style={{ gap: 8 }}><label className="corr-field grow" style={{ margin: 0 }}><input value={body} onChange={(e) => setBody(e.target.value)} placeholder={m.placeholder} aria-label={m.placeholder} maxLength={2000} dir="auto" /></label>
      <button type="submit" className="btn primary press" data-act="thread-send">{m.send}</button></div>
    {error ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: '8px 0 0' }}>{error}</p> : null}
  </form>;
}

/** The bookings of one scope; a customer without a profile gets []. */
export function useBookings(scope: 'upcoming' | 'past' | 'cancelled', enabled = true) {
  const token = useTripsToken();
  return useQuery({ queryKey: ['trips', 'bookings', scope, token], enabled: Boolean(token) && enabled, queryFn: () => tripsRequest<BookingRow[]>('GET', `/customer/bookings?scope=${scope}&limit=50`) });
}

const rowTotal = (b: BookingRow) => b.totalEgp ?? partyTotal(b.trip, b.adults, b.kids);
function useStatusText() {
  const { c } = useK();
  return (b: BookingRow) => c.myTrips[pastStatus(b)];
}

/** Sat 13 Dec · 7:00 AM: the trip's day in the visitor's language, the time in English AM/PM. */
const When = ({ at }: { at: string }) => { const { lang } = useK(); return <>{tripDate({ startsAt: at }, lang)}<span aria-hidden="true"> · </span><span dir="ltr">{tripTime(at)}</span></>; };

function BookingSheet({ b, upcoming }: { b: BookingRow; upcoming: boolean }) {
  const { c, openSheet } = useK();
  const m = c.myTrips, money = useMoney(), status = useStatusText();
  return <div style={{ padding: '4px 0 16px' }} data-booking-sheet={b.id}>
    {b.trip.coverUrl ? <div className="book-cover"><img decoding="async" src={coverSrc(b.trip)} alt="" style={frameStyle(focusOf(b.trip.focus))} /></div> : null}
    <div className="row"><L n="calendar" /><span className="grow"><span className="t-small" style={{ display: 'block' }}>{m.when}</span><b><When at={b.trip.startsAt} /></b></span></div>
    <div className="row"><L n="users" /><span className="grow"><span className="t-small" style={{ display: 'block' }}>{m.party}</span><b>{partyLine(c.book, b.adults, b.kids)}</b></span></div>
    <div className="row"><L n="user" /><span className="grow"><span className="t-small" style={{ display: 'block' }}>{m.organizer}</span><b dir="auto">{b.agency.name}</b></span></div>
    <div className="row"><L n="wallet" /><span className="grow"><span className="t-small" style={{ display: 'block' }}>{m.total}</span><b>{money(rowTotal(b))}</b></span>{upcoming ? null : <Tag label={status(b)} tone={pastStatus(b) === 'ended' ? '' : 'warn'} />}</div>
    <p className="t-small book-pay" style={{ marginTop: 10 }}><L n="wallet" />{c.book.pay}</p>
    <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
      {b.status === 'booked' ? <Btn label={c.book.message} kind="secondary" act="booking-message" wide onClick={() => openSheet(c.book.message, <ThreadSheet bookingId={b.id} />)} /> : null}
      {upcoming && b.status === 'booked' ? <Btn label={m.cancel} kind="plain" act="booking-cancel" wide onClick={() => openSheet(m.cancelAsk, <CancelSheet id={b.id} />)} /> : null}
    </div>
  </div>;
}

function CancelSheet({ id }: { id: string }) {
  const { c, closeTop, dismissActions, toast } = useK();
  const m = c.myTrips, qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await tripsRequest('POST', `/customer/bookings/${encodeURIComponent(id)}/cancel`);
      await qc.invalidateQueries({ queryKey: ['trips'] });
      toast(m.cancelledToast);
      dismissActions();
    } catch { setError(c.book.errors.other); setBusy(false); }
  };
  return <div style={{ padding: '4px 0 16px' }} data-form="cancel">
    <p className="t-small" style={{ margin: '0 0 12px' }}>{m.cancelBody}</p>
    {error ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: '0 0 10px' }}>{error}</p> : null}
    <div style={{ display: 'grid', gap: 8 }}>
      <Btn label={m.keep} kind="secondary" act="cancel-keep" wide onClick={() => closeTop()} />
      <button type="button" className="btn primary wide press" style={{ background: '#F05252', color: '#fff' }} disabled={busy} aria-busy={busy} data-act="cancel-confirm" onClick={() => void cancel()}>{m.cancel}</button>
    </div>
  </div>;
}

type Tab = 'upcoming' | 'past';
/** Account > My trips: Upcoming / Past (past and cancelled bookings), each booking a sheet. */
export function MyTripsView() {
  const { c, lang, openSheet } = useK();
  const m = c.myTrips;
  const me = useMe();
  // the switch flips at once (local state), the address follows quietly (as the Marketplace's Verified switch)
  const [tab, setTab] = useState<Tab>('upcoming');
  useEffect(() => { if (new URLSearchParams(location.search).get('tab') === 'past') setTab('past'); }, []); // eslint-disable-line react-hooks/set-state-in-effect -- the address is read after mount, like Settings' theme
  const pick = (v: Tab) => { setTab(v); history.replaceState(history.state, '', `${location.pathname}${v === 'past' ? '?tab=past' : ''}`); };
  const up = useBookings('upcoming', tab === 'upcoming');
  const past = useBookings('past', tab === 'past');
  const gone = useBookings('cancelled', tab === 'past');
  const status = useStatusText();
  const rows = tab === 'upcoming' ? up.data : past.data && gone.data ? [...past.data, ...gone.data].sort((a, b) => Date.parse(b.trip.startsAt) - Date.parse(a.trip.startsAt)) : undefined;
  const failed = tab === 'upcoming' ? up : past.isError ? past : gone;
  // a booking notification lands here with ?booking=<id>: its sheet opens from Upcoming, else from Past (past + cancelled)
  const target = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (target.current === undefined) target.current = new URLSearchParams(location.search).get('booking');
    const id = target.current;
    if (!id || !rows) return;
    const b = rows.find((x) => x.id === id);
    if (!b && tab === 'upcoming') { setTab('past'); return; } // eslint-disable-line react-hooks/set-state-in-effect -- the address is read after mount, as the tab switch above
    target.current = null;
    const p = new URLSearchParams(location.search); p.delete('booking'); if (tab === 'past') p.set('tab', 'past');
    history.replaceState(history.state, '', `${location.pathname}${p.toString() ? '?' + p : ''}`);
    if (b) openSheet(tripTitle(b.trip, lang), <BookingSheet b={b} upcoming={tab === 'upcoming'} />);
  }, [rows, tab, lang, openSheet]);
  const head = <div className="page-pad" style={{ margin: '4px 0 12px' }}><h1 className="t-display" style={{ marginBottom: 10 }}>{m.title}</h1>
    <Seg opts={[['upcoming', m.upcoming], ['past', m.past]]} val={tab} onPick={pick} /></div>;
  let body;
  if (me.token === undefined) body = null;
  else if (!me.token) body = <StateBlock icon="user" title={m.signIn} action={<Btn label={c.account.signIn} kind="primary" act="trips-sign-in" onClick={() => openSheet(c.account.signIn, <AuthSheet start="in" />)} />} />;
  else if (failed.isError) body = <Failed error={failed.error} retry={failed.refetch} busy={failed.isFetching} />;
  else if (!rows) body = <div className="group" aria-busy="true">{[0, 1].map((i) => <div key={i} className="row trip-row"><Sk w={56} h={56} r={12} /><span className="grow"><b className="sk">Trip name goes here</b></span></div>)}</div>;
  else if (!rows.length) body = tab === 'upcoming'
    ? <StateBlock icon="calendar" title={m.emptyUpcoming} action={<a className="btn primary press" data-act="go-market" href={`${langPrefix(lang)}/marketplace/`}>{m.goMarket}</a>} />
    : <StateBlock icon="history" title={m.emptyPast} />;
  else body = <section className="group" data-list={tab}>{rows.map((b) => <Fragment key={b.id}><button type="button" className="row press trip-row" data-act="booking-open" data-booking={b.id} style={{ width: '100%', textAlign: 'start' }}
    onClick={() => openSheet(tripTitle(b.trip, lang), <BookingSheet b={b} upcoming={tab === 'upcoming'} />)}>
    {b.trip.coverUrl ? <FrameImg f={focusOf(b.trip.focus)} decoding="async" src={coverSrc(b.trip)} alt="" /> : <span className="trip-row-ph"><L n="route" /></span>}
    <span className="grow" style={{ minWidth: 0 }}><b style={{ display: 'block' }}>{tripTitle(b.trip, lang)}</b>
      <span className="t-small" style={{ display: 'block' }}><When at={b.trip.startsAt} /></span>
      <span className="bits"><Bit icon="users">{partyLine(c.book, b.adults, b.kids)}</Bit><Bit icon="user">{b.agency.name}</Bit></span></span>
    {tab === 'past' ? <Tag label={status(b)} tone={pastStatus(b) === 'ended' ? '' : 'warn'} /> : <L n="chevron-right" />}
  </button>{tab === 'past' && pastStatus(b) === 'ended' ? <RateAction bookingId={b.id} /> : null}</Fragment>)}</section>;
  return <Shell cur="profile">{head}{body}</Shell>;
}
