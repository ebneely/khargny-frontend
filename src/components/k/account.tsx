'use client';
// Account (rows 105 to 107, 157, 179, 185): one 5argny sign-in. Trip Manager / Place Manager show only when the team approved a monetize request
// (Help > "Want to monetize with 5argny?") and the dashboard switched the manager on for the website (row 35). No listing wording anywhere else: Marketplace and Explore stay clean for guests.
import { useMemo, useState } from 'react';
import { khargnyQrSvg } from '@/lib/khargny-qr';
import { apiRequest } from '@/lib/api/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { deleteAccount, signIn, signOut, tripsRequest, useMe } from '@/lib/trips/api';
import { egyptPhone, phoneDigits, signUpIssue, type SignUpField } from '@/lib/trips/validate';
import { fill } from '@5argny/core/copy';
import { eventWhen } from '@5argny/core/rules';
import { Btn, Group, Tag } from './bits';
import { L } from './icons';
import { useK } from './KProvider';
import { SignUpCode, SignUpCodeCss, detailsStep, useSignUpCode } from './signup-code';

/** The words of the terms inside a checkbox label are a link to /terms/ (a new tab keeps what is typed); tapping it never toggles the box (row 221). */
function TermsText({ text, word }: { text: string; word: string }) {
  const { lang } = useK();
  const i = text.indexOf(word);
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<a className="terms-link" href={`${lang === 'ar' ? '/ar' : ''}/terms/`} target="_blank" rel="noopener noreferrer" data-act="terms-link" onClick={(e) => e.stopPropagation()}>{word}</a>{text.slice(i + word.length)}</>;
}

type State = 'pending' | 'approved' | 'declined';
type Options = { canListTrips: boolean; canListPlace: boolean; monetize: { state: State; reason: string | null; resendAt: string | null } | null };

/** What the team enabled for this account (row 179/185): the server decides, the page never guesses. */
export function useOptions(token: string | null | undefined) {
  return useQuery({ queryKey: ['account', 'options', token], enabled: Boolean(token), retry: false, queryFn: () => tripsRequest<Options>('GET', '/me/options') });
}

/** Row 35: the dashboard's Settings → App switches. A missing field (older backend) or a failed read = false, so the manager rows stay hidden. */
type WebFeatures = { features?: { webTripManager?: boolean; webPlaceManager?: boolean } };

function useAppConfig() {
  return useQuery({ queryKey: ['app-config'], staleTime: 300_000, queryFn: () => apiRequest<WebFeatures>('GET', '/v1/app-config').catch(() => null) });
}

type KhargnyId = { id: string; code: string; signedIn: boolean };

/** Rows 204, 232: only a signed-in, phone-verified account has a 5argny ID (guests have none); the QR carries only `5argny:<id>`. */
export function useKhargnyId(token: string | null | undefined) {
  return useQuery({
    queryKey: ['account', 'khargny-id', token ?? null],
    enabled: Boolean(token),
    retry: 1,
    staleTime: 60_000,
    queryFn: () => apiRequest<KhargnyId>('GET', '/v1/me/khargny-id', { headers: { Authorization: `Bearer ${token}` } }),
  });
}

function Qr({ id, size }: { id: string; size: number }) {
  const { c } = useK();
  const svg = useMemo(() => khargnyQrSvg(id), [id]);
  // white quiet zone in both themes: a scanner needs dark modules on light
  return <span role="img" aria-label={c.account.code.qrLabel} data-qr={`5argny:${id}`} style={{ display: 'block', width: size, height: size, background: '#fff', borderRadius: size > 100 ? 16 : 10, overflow: 'hidden', flex: 'none', lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function CodeSheet({ k }: { k: KhargnyId }) {
  const { c } = useK();
  return <div style={{ padding: '8px 16px 24px', display: 'grid', justifyItems: 'center', gap: 16, textAlign: 'center' }}>
    <Qr id={k.id} size={240} />
    <b dir="ltr" data-code style={{ fontSize: 22, letterSpacing: '0.06em', fontVariantNumeric: 'tabular-nums' }}>{k.code}</b>
    <p className="t-small" style={{ margin: 0 }}>{c.account.code.hint}</p>
  </div>;
}

function CodeGroup({ token }: { token: string | null | undefined }) {
  const { c, openSheet, toast } = useK();
  const code = c.account.code;
  const k = useKhargnyId(token);
  // Row 236: the code belongs to a signed-in account only; signed out, the page starts at "Your 5argny account".
  if (token === null) return null;
  if (!k.data) return <Group title={code.title}><div className="row sk" aria-busy={k.isPending} data-act="code-card"><span style={{ width: 72, height: 72, borderRadius: 10 }} /><span className="grow">{code.title}</span></div></Group>;
  const data = k.data;
  const copy = () => { void navigator.clipboard?.writeText(data.code).then(() => toast(code.copied), () => undefined); };
  return <Group title={code.title}>
    <div className="row" data-act="code-card" style={{ gap: 12 }}>
      <Qr id={data.id} size={72} />
      <button type="button" className="grow press" aria-label={`${code.copyLabel}: ${data.code}`} data-act="code-copy" onClick={copy} style={{ textAlign: 'start', background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit' }}>
        <b dir="ltr" style={{ display: 'block', fontSize: 18, letterSpacing: '0.05em', fontVariantNumeric: 'tabular-nums' }}>{data.code}</b>
        <span className="t-small">{code.hint}</span>
      </button>
      <Btn label={code.show} kind="secondary" act="code-show" onClick={() => openSheet(code.title, <CodeSheet k={data} />)} />
    </div>
  </Group>;
}

/** Row 15: the one customer QR (the 5argny ID) for offers and event tickets; signed out, sign-in opens first and closes back here. */
export function useOpenKhargnyId() {
  const { c, openSheet, toast } = useK();
  const me = useMe(), queries = useQueryClient();
  return () => {
    const token = me.token;
    if (!token) { openSheet(c.account.signIn, <AuthSheet start="in" />); return; }
    void queries.fetchQuery({ queryKey: ['account', 'khargny-id', token], staleTime: 60_000, queryFn: () => apiRequest<KhargnyId>('GET', '/v1/me/khargny-id', { headers: { Authorization: `Bearer ${token}` } }) })
      .then((k) => openSheet(c.account.code.title, <CodeSheet k={k} />), () => toast(c.place.idFailed));
  };
}

type Rsvp = { id: string; eventId: string; checkedInAt: string | null; titleAr: string; titleEn: string | null; startsAt: string; endsAt: string; placeName: string; placeSlug: string };

/** GET /v1/tourism/customer/rsvps: the upcoming ones, soonest first (row 15). */
function useMyRsvps(token: string | null | undefined) {
  return useQuery({ queryKey: ['account', 'rsvps', token ?? null], enabled: Boolean(token), retry: false, staleTime: 30_000, queryFn: () => tripsRequest<Rsvp[]>('GET', '/customer/rsvps') });
}

/** "I'm going" on an event that has not ended (row 15): POST/DELETE the RSVP; going shows "You're going" and the ticket (the 5argny ID). */
export function RsvpToggle({ eventId }: { eventId: string }) {
  const { c, openSheet, toast } = useK();
  const me = useMe(), queries = useQueryClient(), openId = useOpenKhargnyId();
  const list = useMyRsvps(me.token);
  const [busy, setBusy] = useState(false);
  const going = Boolean(list.data?.some((r) => r.eventId === eventId));
  const toggle = async () => {
    if (!me.token) { openSheet(c.account.signIn, <AuthSheet start="in" />); return; }
    setBusy(true);
    try {
      await tripsRequest(going ? 'DELETE' : 'POST',`/customer/events/${eventId}/rsvp`);
      await queries.invalidateQueries({ queryKey: ['account', 'rsvps'] });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) openSheet(c.account.signIn, <AuthSheet start="in" />);
      else toast(e instanceof ApiError && e.code === 'EVENT_NOT_FOUND' ? c.place.rsvpEnded : e instanceof ApiError && e.code === 'ALREADY_CHECKED_IN' ? c.place.rsvpCheckedIn : c.place.rsvpFailed);
    } finally { setBusy(false); }
  };
  if (!going) return <Btn label={c.place.going} kind="primary" act="rsvp-going" disabled={busy || (Boolean(me.token) && list.isPending)} onClick={(ev) => { ev.stopPropagation(); void toggle(); }} />;
  return <span className="rsvp-on" data-act="rsvp-state" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
    <Tag label={c.place.youreGoing} tone="good" icon="check" />
    <Btn label={c.place.showTicket} kind="primary" act="rsvp-ticket" onClick={(ev) => { ev.stopPropagation(); openId(); }} />
    <Btn label={c.place.notGoing} kind="plain" act="rsvp-cancel" disabled={busy} onClick={(ev) => { ev.stopPropagation(); void toggle(); }} />
  </span>;
}

function TicketsSheet() {
  const { c, lang, now } = useK();
  const me = useMe(), list = useMyRsvps(me.token), openId = useOpenKhargnyId();
  if (list.isError) return <div className="row" role="alert"><span className="grow t-small">{c.account.loadFailed}</span><Btn label={c.account.retry} kind="secondary" onClick={() => void list.refetch()} /></div>;
  if (!list.data) return <div className="row sk" aria-busy="true"><span className="grow">{c.account.tickets}</span></div>;
  if (!list.data.length) return <p className="t-small" data-act="tickets-empty" style={{ padding: '4px 16px 16px', margin: 0 }}>{c.account.ticketsEmpty}</p>;
  return <div style={{ padding: '0 4px 12px' }}>{list.data.map((r) => <div key={r.id} className="row" data-act="ticket" style={{ gap: 12 }}>
    <L n="ticket" /><span className="grow"><b dir="auto">{(lang === 'en' && r.titleEn) || r.titleAr}</b><br /><span className="t-small" dir="auto">{r.placeName}</span><br /><span className="t-small">{eventWhen(r.startsAt, lang, now.at)}</span></span>
    <Btn label={c.place.showTicket} kind="secondary" act="ticket-show" onClick={openId} />
  </div>)}</div>;
}

/** Account → "My tickets" (row 15), beside Saved; signed-in only, like the 5argny ID. */
export function TicketsRow() {
  const { c, openSheet } = useK();
  const me = useMe();
  if (!me.token || !me.data) return null;
  return <button type="button" className="row press" style={{ width: '100%', textAlign: 'start' }} data-act="tickets-open" onClick={() => openSheet(c.account.tickets, <TicketsSheet />)}><L n="ticket" /><span className="grow"><b>{c.account.tickets}</b></span><L n="chevron-right" /></button>;
}

export function AccountGroup() {
  const me = useMe();
  return <><CodeGroup token={me.token} /><AccountBody /></>;
}

function AccountBody() {
  const { c, openSheet } = useK();
  const a = c.account;
  const me = useMe();
  const options = useOptions(me.token);
  const appConfig = useAppConfig();
  const webTripManager = appConfig.data?.features?.webTripManager === true;
  const webPlaceManager = appConfig.data?.features?.webPlaceManager === true;
  const queries = useQueryClient();
  const signed = Boolean(me.token && me.data);
  // Sign-out clears the token only: saved places, recent searches, location and the device id stay for the next account (row 180).
  const out = async () => { await signOut(); await queries.invalidateQueries({ queryKey: ['account'] }); };

  if (me.token === undefined || (me.token && me.isPending))
    return <Group title={a.title}><div className="row sk" aria-busy="true"><span className="grow">{a.signedInAs}</span><Tag label={a.signedInAs} /></div></Group>;
  if (me.token && me.isError)
    return <Group title={a.title}><div className="row" role="alert"><span className="grow t-small">{a.loadFailed}</span><Btn label={a.retry} kind="secondary" onClick={() => void me.refetch()} /></div></Group>;
  if (!signed)
    return <Group title={a.title}>
      <div className="row"><span className="grow t-small">{a.signedOut}</span></div>
      <div className="row" style={{ marginTop: 8, gap: 8 }}>
        <Btn label={a.signIn} kind="primary" act="account-in" onClick={() => openSheet(a.signIn, <AuthSheet start="in" />)} />
        <Btn label={a.signUp} kind="secondary" act="account-up" onClick={() => openSheet(a.signUp, <AuthSheet start="up" />)} />
      </div>
    </Group>;

  return <Group title={a.title}>
    <div className="row" data-act="account-me"><L n="user" /><span className="grow"><b dir="auto">{me.data!.user.name}</b><br /><span className="t-small" dir="ltr">{me.data!.user.email}</span></span><Btn label={a.signOut} kind="plain" act="account-out" onClick={() => void out()} /></div>
    {options.isError ? <div className="row" role="alert"><span className="grow t-small">{a.loadFailed}</span><Btn label={a.retry} kind="secondary" onClick={() => void options.refetch()} /></div> : <>
      {/* Row 35: the team's permission AND the dashboard's website switch; while app-config loads or fails, the row stays hidden. */}
      {options.data?.canListTrips && webTripManager ? <ManagerRow icon="briefcase" title={a.tripManager} sub={a.tripManagerSub} target="mp" act="open-mp" /> : null}
      {options.data?.canListPlace && webPlaceManager ? <ManagerRow icon="store" title={a.placeManager} sub={a.placeManagerSub} target="subs" act="open-subs" /> : null}
    </>}
    {/* Row 22 (Apple 5.1.1(v)): destructive, irreversible, so it hides behind a confirm sheet; the red row keeps it apart from every other action. */}
    <button type="button" className="row press" style={{ width: '100%', textAlign: 'start', color: '#F05252' }} data-act="account-delete" onClick={() => openSheet(a.deleteTitle, <DeleteSheet />)}>
      <L n="trash-2" /><span className="grow"><b>{a.deleteAccount}</b></span>
    </button>
  </Group>;
}

// One-time code, 60 seconds: the manager opens already signed in, on its own host (no cookie is shared between 5argny.com hosts).
function useSwitch(target: 'mp' | 'subs') {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async () => {
    setBusy(true); setFailed(false);
    try { const r = await tripsRequest<{ url: string }>('POST', '/me/handoff', { target }); location.assign(r.url); }
    catch { setFailed(true); setBusy(false); }
  };
  return { busy, failed, go };
}

function ManagerRow({ icon, title, sub, target, act }: { icon: string; title: string; sub: string; target: 'mp' | 'subs'; act: string }) {
  const { c } = useK();
  const sw = useSwitch(target);
  return <>
    <button className="row press" style={{ marginTop: 6, width: '100%', textAlign: 'start' }} data-act={act} disabled={sw.busy} aria-busy={sw.busy} onClick={() => void sw.go()}><L n={icon} /><span className="grow"><b>{title}</b><br /><span className="t-small">{sub}</span></span><L n="arrow-right" /></button>
    {sw.failed ? <div className="row" role="alert"><span className="grow t-small">{c.account.errors.switch}</span></div> : null}
  </>;
}

/** Help > "Want to monetize with 5argny?" (row 184): only for a signed-in account whose two options are still off. */
export function MonetizeRow() {
  const { c, lang, openSheet } = useK();
  const m = c.account.monetize;
  const me = useMe();
  const options = useOptions(me.token);
  const o = options.data;
  const [now] = useState(() => Date.now());
  if (!me.token || !me.data || !o || o.canListTrips || o.canListPlace) return null;
  const req = o.monetize;
  const resendAt = req?.state === 'declined' && req.resendAt ? new Date(req.resendAt) : null;
  const waiting = resendAt !== null && resendAt.getTime() > now;
  const body = <>
    <L n="banknote" /><span className="grow"><b>{m.row}</b><br />
      <span className="t-small">{req?.state === 'declined' ? (req.reason ? fill(m.reason, { reason: req.reason }) : m.rowSub) : m.rowSub}</span>
      {waiting ? <><br /><span className="t-small">{fill(m.again, { date: resendAt.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short' }) })}</span></> : null}</span>
    {req?.state === 'pending' ? <Tag label={m.sentChip} tone="warn" /> : req?.state === 'declined' ? <Tag label={m.declinedChip} /> : <L n="chevron-right" />}
  </>;
  return req?.state === 'pending' || waiting
    ? <div className="row" data-act="monetize-row">{body}</div>
    : <button className="row press" style={{ width: '100%', textAlign: 'start' }} data-act="monetize-row" onClick={() => openSheet(m.title, <MonetizeSheet />)}>{body}</button>;
}

function MonetizeSheet() {
  const { c, closeTop, toast } = useK();
  const m = c.account.monetize, x = c.account.errors, queries = useQueryClient();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setError('');
    try {
      await tripsRequest('POST', '/me/monetize-request', { acceptTerms: true });
      await queries.invalidateQueries({ queryKey: ['account'] });
      toast(m.sent);
      closeTop();
    } catch (err) { setError(err instanceof ApiError && err.code === 'REQUEST_PENDING' ? x.pending : err instanceof ApiError && err.code === 'REQUEST_TOO_SOON' ? x.tooSoon : x.failed); } finally { setBusy(false); }
  };
  return <form className="corr" onSubmit={(e) => void send(e)} style={{ padding: '4px 16px 16px' }} data-form="monetize">
    <p className="t-small" style={{ margin: '0 0 12px' }}>{m.intro}</p>
    <p className="t-small" style={{ margin: '0 0 8px' }}>{m.termsSummary}</p>
    <label className="row" style={{ alignItems: 'flex-start', marginBottom: 12 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ marginTop: 4 }} data-act="monetize-accept" /><span className="t-small grow"><TermsText text={m.accept} word={m.termsWord} /></span></label>
    {error ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: '0 0 10px' }}>{error}</p> : null}
    <button type="submit" className="btn primary wide press" disabled={!ok || busy} aria-busy={busy} data-act="monetize-send">{m.send}</button>
  </form>;
}

function DeleteSheet() {
  const { c, closeTop, toast } = useK();
  const a = c.account, x = c.account.errors, queries = useQueryClient();
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setError('');
    try {
      await deleteAccount();
      await queries.invalidateQueries({ queryKey: ['account'] });
      toast(a.deleted);
      closeTop();
    } catch (err) {
      // 401: the token expired mid-session; the sheet closes and the signed-out account state takes over.
      if (err instanceof ApiError && err.status === 401) { closeTop(); return; }
      setError(err instanceof ApiError && err.code === 'ACCOUNT_HAS_ACTIVE_TRIPS' ? a.deleteHasTrips : x.failed);
    } finally { setBusy(false); }
  };
  return <form className="corr" onSubmit={(e) => void send(e)} style={{ padding: '4px 16px 16px' }} data-form="account-delete">
    <p className="t-small" style={{ margin: '0 0 12px' }}>{a.deleteIntro}</p>
    <label className="row" style={{ alignItems: 'flex-start', marginBottom: 12 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ marginTop: 4 }} data-act="account-delete-check" /><span className="t-small grow">{a.deleteConfirm}</span></label>
    {error ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: '0 0 10px' }}>{error}</p> : null}
    <button type="submit" className="btn primary wide press" style={{ background: '#F05252', color: '#fff' }} disabled={!ok || busy} aria-busy={busy} data-act="account-delete-send">{busy ? a.deleting : a.deleteButton}</button>
  </form>;
}

function useErr() {
  const { c } = useK();
  return (e: unknown) => {
    const x = c.account.errors;
    if (!(e instanceof ApiError)) return x.failed;
    if (e.code === 'APPLICATION_OPEN') return x.open;
    if (e.code === 'APPLICATION_DECIDED') return x.decided;
    if (e.code === 'NETWORK') return x.network;
    if (e.code === 'PHONE_TAKEN') return x.phoneTaken;
    if (e.code === 'INVALID_PHONE' || e.code === 'FAILED_TO_CREATE_USER') return x.mobile; // the sign-up hook refuses a phone it cannot read with a 422 FAILED_TO_CREATE_USER
    if (e.code === 'PASSWORD_TOO_SHORT') return x.passwordShort;
    if (e.code === 'VALIDATION_ERROR' || e.code === 'INVALID_EMAIL') return x.emailBad;
    if (/INVALID_EMAIL_OR_PASSWORD|INVALID_PASSWORD/.test(e.code)) return x.credentials;
    if (/EXISTS|ALREADY/.test(e.code)) return x.email;
    return x.failed;
  };
}

function Field({ label, value, onChange, bad, type = 'text', ltr, rows, hint, autoComplete, prefix, name }: { name?: string; prefix?: string; label: string; value: string; onChange: (v: string) => void; bad?: boolean; type?: string; ltr?: boolean; rows?: number; hint?: string; autoComplete?: string }) {
  return <label className="corr-field"><span>{label}</span>
    {rows ? <textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
      : prefix ? <span className="corr-pre" dir="ltr"><b>{prefix}</b><input type={type} inputMode="numeric" name={name} id={name} value={value} autoComplete={autoComplete} aria-invalid={bad || undefined} onChange={(e) => onChange(e.target.value)} /></span>
      : <input type={type} name={name} id={name} value={value} dir={ltr ? 'ltr' : undefined} autoComplete={autoComplete} aria-invalid={bad || undefined} onChange={(e) => onChange(e.target.value)} />}
    {hint ? <span className="t-small" style={{ fontWeight: 500 }}>{hint}</span> : null}</label>;
}

/** `onDone` runs after the sheet closed on a signed-in account (W52: Book carries on with the booking; row 16: Message the host goes on to the thread). */
export function AuthSheet({ start, onDone }: { start: 'in' | 'up'; onDone?: () => void }) {
  const { c, lang, closeTop, toast } = useK();
  const a = c.account, err = useErr(), queries = useQueryClient();
  const [mode, setMode] = useState(start);
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', confirm: '' });
  const [bad, setBad] = useState<SignUpField[]>([]);
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // functional updates: autofill sets the email and the password in the same tick, and a stale `f` made the second write erase the first
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const up = mode === 'up';
  const signedIn = async () => {
    // this device now belongs to the account that just signed in (row 178); its saved places and progress stay put
    await tripsRequest('POST', '/me/device').catch(() => undefined);
    await queries.invalidateQueries({ queryKey: ['trips', 'me'] });
    await queries.invalidateQueries({ queryKey: ['account'] });
    closeTop();
    onDone?.();
  };
  // row 244: sign-up asks for the SMS code first; the account is made only with the proof of a right code
  const code = useSignUpCode(lang, (x) => { if (x instanceof ApiError && /EXISTS|ALREADY/.test(x.code)) setBad(['email']); toast(err(x)); return err(x); }, signedIn);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || code.busy || code.step === 'code') return;
    setError(''); code.setError(''); setBad([]);
    if (up) {
      // checked here, in words, before anything is sent
      const issue = signUpIssue(f);
      if (issue) { setBad([issue.field]); return setError(issue.key === 'required' ? a.required : a.errors[issue.key]); }
      if (!terms) return setError(a.termsRequired);
      return code.begin({ name: f.name.trim(), email: f.email.trim(), phone: egyptPhone(f.phone)!, password: f.password });
    }
    setBusy(true);
    try {
      await signIn(f.email, f.password);
      await signedIn();
    } catch (x) { setError(err(x)); toast(err(x)); } finally { setBusy(false); }
  };
  const shown = error || (up ? code.error : '');
  if (up && code.step === 'code') return <form className="corr" noValidate onSubmit={(e) => e.preventDefault()} style={{ padding: '4px 16px 16px' }} data-form="auth"><SignUpCodeCss /><SignUpCode s={code} /></form>;
  return <form className={`corr ${(up && detailsStep(code)) || ''}`} noValidate method="post" onSubmit={(e) => void submit(e)} style={{ padding: '4px 16px 16px' }} data-form="auth">
    <SignUpCodeCss />
    {up ? <Field label={a.name} value={f.name} onChange={set('name')} name="name" bad={bad.includes('name')} autoComplete="name" /> : null}
    <Field label={a.email} value={f.email} onChange={set('email')} name="email" bad={bad.includes('email')} type="email" ltr autoComplete="username" />
    {up ? <Field label={a.phone} value={f.phone} onChange={(v) => setF((s) => ({ ...s, phone: phoneDigits(v) }))} name="phone" bad={bad.includes('phone')} type="tel" prefix="+20" autoComplete="tel-national" /> : null}
    <Field label={a.password} value={f.password} onChange={set('password')} name="password" bad={bad.includes('password')} type="password" ltr autoComplete={up ? 'new-password' : 'current-password'} hint={up ? a.passwordHint : undefined} />
    {up ? <Field label={a.confirm} value={f.confirm} onChange={set('confirm')} name="confirm-password" bad={bad.includes('confirm')} type="password" ltr autoComplete="new-password" /> : null}
    {up ? <label className="row" style={{ alignItems: 'flex-start', marginBottom: 12 }}><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} style={{ marginTop: 4 }} /><span className="t-small grow"><TermsText text={a.acceptTerms} word={a.termsWord} /></span></label> : null}
    {shown ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: '0 0 10px' }}>{shown}</p> : null}
    <div className="row" style={{ gap: 8 }}>
      <button type="submit" className="btn primary press" disabled={busy || code.busy} aria-busy={busy || code.busy} data-act="auth-submit">{up ? c.verify.send : a.signIn}</button>
      <Btn label={up ? a.haveAccount : a.noAccount} kind="plain" onClick={() => { setMode(up ? 'in' : 'up'); setError(''); code.setError(''); }} />
    </div>
  </form>;
}
