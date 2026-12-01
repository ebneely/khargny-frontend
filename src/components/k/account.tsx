'use client';
// Account (rows 105 to 107, 157): one 5argny sign-in, and the two applications (list your trips / list your place).
// The entry lives only here: Marketplace and Explore stay clean for guests (owner, 2026-11-30). Approval is the team's, from the dashboard.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { signIn, signOut, signUp, tripsRequest, useMe } from '@/lib/trips/api';
import { egyptPhone, phoneDigits, signUpIssue, type SignUpField } from '@/lib/trips/validate';
import { fill } from '@5argny/core/copy';
import { Btn, Group, Tag } from './bits';
import { L } from './icons';
import { useK } from './KProvider';

type State = 'pending' | 'approved' | 'rejected' | 'suspended';
type Mp = { id: string; state: State; name: string; city: string; rejectionReason: string | null };
type Subs = { id: string; state: State; name: string; phone: string; city: string | null; rejectionReason: string | null };
type Apps = { mp: Mp | null; subs: Subs[] };

const TONE: Record<State, string> = { pending: 'warn', approved: 'good', rejected: '', suspended: '' };

function useApps(token: string | null | undefined) {
  return useQuery({ queryKey: ['account', 'apps', token], enabled: Boolean(token), retry: false, queryFn: () => tripsRequest<Apps>('GET', '/me/applications') });
}

export function AccountGroup() {
  const { c, openSheet } = useK();
  const a = c.account;
  const me = useMe();
  const apps = useApps(me.token);
  const queries = useQueryClient();
  const signed = Boolean(me.token && me.data);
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

  const subs = apps.data?.subs.find((x) => x.state !== 'rejected') ?? apps.data?.subs[0];
  return <Group title={a.title}>
    <div className="row" data-act="account-me"><L n="user" /><span className="grow"><b dir="auto">{me.data!.user.name}</b><br /><span className="t-small" dir="ltr">{me.data!.user.email}</span></span><Btn label={a.signOut} kind="plain" act="account-out" onClick={() => void out()} /></div>
    {apps.isError ? <div className="row" role="alert"><span className="grow t-small">{a.loadFailed}</span><Btn label={a.retry} kind="secondary" onClick={() => void apps.refetch()} /></div> : <>
      <ApplyRow icon="briefcase" title={a.wantTrips} sub={a.wantTripsSub} app={apps.data ? apps.data.mp : undefined} loading={apps.isPending}
        openLabel={a.switchTrips} target="mp" act="apply-mp" onApply={() => openSheet(a.applyTrips, <ApplySheet kind="mp" />)} />
      <ApplyRow icon="store" title={a.wantPlace} sub={a.wantPlaceSub} app={subs} loading={apps.isPending}
        openLabel={a.switchPlace} target="subs" act="apply-subs" onApply={() => openSheet(a.applyPlace, <ApplySheet kind="subs" />)} />
    </>}
  </Group>;
}

// One-time code, 60 seconds: the portal signs this person in on its own host (no cookie is shared between 5argny.com hosts).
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

function ApplyRow({ icon, title, sub, app, loading, openLabel, target, act, onApply }: { icon: string; title: string; sub: string; app: { state: State; rejectionReason: string | null } | null | undefined; loading: boolean; openLabel: string; target: 'mp' | 'subs'; act: string; onApply: () => void }) {
  const { c } = useK();
  const a = c.account;
  const sw = useSwitch(target);
  if (loading) return <div className="row sk" aria-busy="true" style={{ marginTop: 6 }}><L n={icon} /><span className="grow">{title}</span></div>;
  if (app?.state === 'approved')
    return <>
      <button className="row press" style={{ marginTop: 6, width: '100%', textAlign: 'start' }} data-act={act} disabled={sw.busy} aria-busy={sw.busy} onClick={() => void sw.go()}><L n={icon} /><span className="grow"><b>{openLabel}</b><br /><span className="t-small">{a.state.approved}</span></span><Tag label={a.state.approved} tone="good" /><L n="arrow-right" /></button>
      {sw.failed ? <div className="row" role="alert"><span className="grow t-small">{a.errors.switch}</span></div> : null}
    </>;
  const decided = app && app.state !== 'pending';
  // one open application per kind: pending waits for the team; a rejected place application can be sent again (a decided Travel Manager one cannot)
  const canOpen = !app || (app.state === 'rejected' && act === 'apply-subs');
  const body = <>
    <L n={icon} /><span className="grow"><b>{title}</b><br /><span className="t-small">{app ? (decided && app.rejectionReason ? fill(a.reason, { reason: app.rejectionReason }) : sub) : sub}</span>{app ? <><br /><Tag label={a.state[app.state]} tone={TONE[app.state]} /></> : null}</span>
   {canOpen ? <L n="chevron-right" /> : null}
  </>;
  return canOpen
    ? <button className="row press" style={{ marginTop: 6, width: '100%', textAlign: 'start' }} data-act={act} onClick={onApply}>{body}</button>
    : <div className="row" style={{ marginTop: 6 }} data-act={act}>{body}</div>;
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

function AuthSheet({ start }: { start: 'in' | 'up' }) {
  const { c, closeTop, toast } = useK();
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
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(''); setBad([]);
    if (up) {
      // checked here, in words, before anything is sent
      const issue = signUpIssue(f);
      if (issue) { setBad([issue.field]); return setError(issue.key === 'required' ? a.required : a.errors[issue.key]); }
      if (!terms) return setError(a.termsRequired);
    }
    setBusy(true);
    try {
      if (up) await signUp({ name: f.name.trim(), email: f.email.trim(), phone: egyptPhone(f.phone)!, password: f.password }); else await signIn(f.email, f.password);
      await queries.invalidateQueries({ queryKey: ['trips', 'me'] });
      await queries.invalidateQueries({ queryKey: ['account'] });
      closeTop();
    } catch (x) { setError(err(x)); toast(err(x)); } finally { setBusy(false); }
  };
  return <form className="corr" noValidate method="post" onSubmit={(e) => void submit(e)} style={{ padding: '4px 16px 16px' }} data-form="auth">
    {up ? <Field label={a.name} value={f.name} onChange={set('name')} name="name" bad={bad.includes('name')} autoComplete="name" /> : null}
    <Field label={a.email} value={f.email} onChange={set('email')} name="email" bad={bad.includes('email')} type="email" ltr autoComplete="username" />
    {up ? <Field label={a.phone} value={f.phone} onChange={(v) => setF((s) => ({ ...s, phone: phoneDigits(v) }))} name="phone" bad={bad.includes('phone')} type="tel" prefix="+20" autoComplete="tel-national" /> : null}
    <Field label={a.password} value={f.password} onChange={set('password')} name="password" bad={bad.includes('password')} type="password" ltr autoComplete={up ? 'new-password' : 'current-password'} hint={up ? a.passwordHint : undefined} />
    {up ? <Field label={a.confirm} value={f.confirm} onChange={set('confirm')} name="confirm-password" bad={bad.includes('confirm')} type="password" ltr autoComplete="new-password" /> : null}
    {up ? <label className="row" style={{ alignItems: 'flex-start', marginBottom: 12 }}><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} style={{ marginTop: 4 }} /><span className="t-small grow">{a.acceptTerms}</span></label> : null}
    {error ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: '0 0 10px' }}>{error}</p> : null}
    <div className="row" style={{ gap: 8 }}>
      <button type="submit" className="btn primary press" disabled={busy} aria-busy={busy} data-act="auth-submit">{up ? a.signUp : a.signIn}</button>
      <Btn label={up ? a.haveAccount : a.noAccount} kind="plain" onClick={() => { setMode(up ? 'in' : 'up'); setError(''); }} />
    </div>
  </form>;
}

function ApplySheet({ kind }: { kind: 'mp' | 'subs' }) {
  const { c, closeTop, toast } = useK();
  const a = c.account, err = useErr(), queries = useQueryClient(), me = useMe();
  const [f, setF] = useState({ name: '', phone: '', whatsapp: '', city: '', address: '', mapsLink: '', activity: '', notes: '' });
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const need = kind === 'mp' ? ['name', 'city'] : ['name', 'phone'];
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const missing = need.filter((k) => !f[k as keyof typeof f].trim());
    setBad(missing);
    if (missing.length) return setError(a.required);
    setError(''); setBusy(true);
    const t = (v: string) => (v.trim() ? { v: v.trim() } : null);
    try {
      await tripsRequest('POST', '/me/applications', kind === 'mp'
        ? { kind, listerKind: 'agency', acceptTerms: true, name: f.name.trim(), city: f.city.trim() }
        : { kind, name: f.name.trim(), phone: f.phone.trim(), ...(t(f.whatsapp) && { whatsapp: f.whatsapp.trim() }), ...(t(f.city) && { city: f.city.trim() }), ...(t(f.address) && { address: f.address.trim() }), ...(t(f.mapsLink) && { googleMapsUrl: f.mapsLink.trim() }), ...(t(f.activity) && { category: f.activity.trim() }), ...(t(f.notes) && { notes: f.notes.trim() }) });
      await queries.invalidateQueries({ queryKey: ['account'] });
      toast(a.sent);
      closeTop();
    } catch (x) { setError(err(x)); } finally { setBusy(false); }
  };
  const B = (k: string) => bad.includes(k);
  return <form className="corr" onSubmit={(e) => void send(e)} style={{ padding: '4px 16px 16px' }} data-form={`apply-${kind}`}>
    <p className="t-small" style={{ margin: '0 0 12px' }}>{a.applyNote}</p>
    <Field label={kind === 'mp' ? a.agencyName : a.placeName} value={f.name} onChange={set('name')} bad={B('name')} />
    {kind === 'subs' ? <Field label={a.phone} value={f.phone} onChange={set('phone')} bad={B('phone')} type="tel" ltr /> : <p className="t-small" style={{ margin: '0 0 12px' }}>{a.agencyNote}{me.data ? ` (${me.data.user.phone})` : ''}</p>}
    {kind === 'subs' ? <Field label={a.whatsapp} value={f.whatsapp} onChange={set('whatsapp')} type="tel" ltr /> : null}
    <Field label={a.city} value={f.city} onChange={set('city')} bad={B('city')} />
    {kind === 'subs' ? <>
      <Field label={a.area} value={f.address} onChange={set('address')} />
      <Field label={a.mapsLink} value={f.mapsLink} onChange={set('mapsLink')} type="url" ltr />
      <Field label={a.activity} value={f.activity} onChange={set('activity')} />
      <Field label={a.notes} value={f.notes} onChange={set('notes')} rows={3} />
    </> : null}
    {error ? <p className="t-small" role="alert" style={{ color: 'var(--warn)', fontWeight: 700, margin: '0 0 10px' }}>{error}</p> : null}
    <button type="submit" className="btn primary wide press" disabled={busy} aria-busy={busy} data-act="apply-send">{a.send}</button>
  </form>;
}
