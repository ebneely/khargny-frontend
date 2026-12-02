'use client';
// Row 232: a signed-in account whose phone Telegram has not confirmed sees only this screen. The server gate is the real lock
// (403 PHONE_NOT_VERIFIED on every account route); this is its face. It carries its own styles so it looks the same in both layouts.
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { copy, fill, type Lang } from '@5argny/core';
import { ApiError } from '@/lib/api/client';
import { phoneRequest, signOut, tripsRequest, usePhoneMe } from '@/lib/trips/api';
import { egyptPhone, phoneDigits } from '@/lib/trips/validate';

const LINK_TTL_MS = 10 * 60_000;
const css = `
.vg{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:24px;overflow:auto;background:var(--bg,#FBF6EE);color:var(--ink,#241C16);font-family:var(--text,system-ui,sans-serif)}
.vg-box{width:100%;max-width:400px;display:grid;gap:16px}
.vg h1{margin:0;font:800 26px/1.15 var(--display,inherit)}
.vg p{margin:0;color:var(--ink2,#6E6259);font-size:15px;line-height:1.5}
.vg-phone{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--card,#FFFDF9);box-shadow:0 1px 2px rgba(36,28,22,.08)}
.vg-phone b{flex:1;font-size:17px;direction:ltr;text-align:start;font-variant-numeric:tabular-nums}
.vg-phone small{display:block;font-size:12px;color:var(--ink2,#6E6259);font-weight:500}
.vg input{flex:1;min-width:0;height:40px;border:0;border-radius:10px;padding:0 10px;font:inherit;font-size:16px;background:var(--fill,#F2E9DD);color:inherit;direction:ltr}
.vg-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border:0;border-radius:999px;font:700 16px/1 inherit;cursor:pointer;background:var(--fill,#F2E9DD);color:inherit;text-decoration:none}
.vg-btn.primary{background:var(--accent,#D9622A);color:var(--accent-ink,#fff)}
.vg-btn:disabled{opacity:.6;cursor:default}
.vg-link{background:none;border:0;padding:6px;font:600 14px/1.2 inherit;color:var(--accent,#D9622A);cursor:pointer;text-decoration:none}
.vg-err{color:var(--warn,#A24A05);font-weight:700;font-size:14px}
.vg-wait{display:flex;align-items:center;gap:12px;font-weight:700}
.vg-spin{flex:none;width:22px;height:22px;border-radius:50%;border:3px solid var(--accent-soft,rgba(217,98,42,.2));border-top-color:var(--accent,#D9622A);animation:vg-rot .9s linear infinite}
@keyframes vg-rot{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.vg-spin{animation-duration:3s}}
`;

type Phase = 'idle' | 'waiting';

function Gate({ lang, phone }: { lang: Lang; phone: string }) {
  const v = copy[lang].verify;
  const queries = useQueryClient();
  const [phase, setPhase] = useState<Phase>('idle');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const fail = (e: unknown) => {
    const x = v.errors;
    if (!(e instanceof ApiError)) return x.network;
    if (e.code === 'VERIFY_UNAVAILABLE') return x.unavailable;
    if (e.code === 'PHONE_TAKEN') return x.phoneTaken;
    if (e.code === 'INVALID_PHONE' || e.status === 422) return x.mobile;
    return x.failed;
  };
  const refresh = () => queries.invalidateQueries({ queryKey: ['phone', 'me'] });

  const start = async () => {
    if (busy) return;
    setBusy(true); setError('');
    // opened in the click itself: a window opened after the request is blocked on iPhone Safari
    const popup = window.open('about:blank', '_blank');
    try {
      const r = await phoneRequest<{ url: string }>('POST', '/me/phone/telegram');
      setUrl(r.url); setPhase('waiting');
      if (popup) { popup.opener = null; popup.location.href = r.url; }
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { setPhase('idle'); setUrl(''); setError(v.errors.expired); }, LINK_TTL_MS);
    } catch (e) { popup?.close(); setError(fail(e)); } finally { setBusy(false); }
  };

  const savePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = egyptPhone(draft);
    if (!next) return setError(v.errors.mobile);
    setBusy(true); setError('');
    try {
      await phoneRequest('PATCH', '/me/phone', { phone: next });
      clearTimeout(timer.current); setPhase('idle'); setUrl(''); setEditing(false);
      await refresh();
    } catch (x) { setError(fail(x)); } finally { setBusy(false); }
  };

  return <div className="vg" role="dialog" aria-modal="true" aria-labelledby="vg-title" data-gate="phone" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <style>{css}</style>
    <div className="vg-box">
      <h1 id="vg-title">{v.title}</h1>
      <p>{v.why}</p>
      {editing
        ? <form className="vg-phone" onSubmit={(e) => void savePhone(e)} noValidate>
          <b style={{ flex: 'none' }}>+20</b>
          <input value={draft} inputMode="numeric" type="tel" autoComplete="tel-national" aria-label={v.yourNumber} autoFocus onChange={(e) => setDraft(phoneDigits(e.target.value))} />
          <button className="vg-link" type="submit" disabled={busy}>{v.save}</button>
          <button className="vg-link" type="button" onClick={() => { setEditing(false); setError(''); }}>{v.cancel}</button>
        </form>
        : <div className="vg-phone"><span><small>{v.yourNumber}</small><b data-phone>{phone}</b></span><button className="vg-link" type="button" data-act="verify-change" onClick={() => { setDraft(''); setEditing(true); }}>{v.change}</button></div>}
      {error ? <p className="vg-err" role="alert">{error}</p> : null}
      {phase === 'waiting'
        ? <div style={{ display: 'grid', gap: 12 }} aria-live="polite">
          <div className="vg-wait"><span className="vg-spin" aria-hidden="true" />{v.waiting}</div>
          <p>{fill(v.waitingSub, { phone })}</p>
          <a className="vg-btn" href={url} target="_blank" rel="noopener noreferrer" data-act="verify-open">{v.openAgain}</a>
        </div>
        : <button className="vg-btn primary" type="button" disabled={busy || editing} aria-busy={busy} data-act="verify-telegram" onClick={() => void start()}>{v.cta}</button>}
      <p style={{ fontSize: 14 }}>{v.noTelegram} <a className="vg-link" href="https://telegram.org/apps" target="_blank" rel="noopener noreferrer" style={{ padding: 0 }}>{v.getTelegram}</a></p>
      <button className="vg-link" type="button" data-act="verify-signout" style={{ justifySelf: 'start', padding: 0 }} onClick={() => void signOut().then(() => queries.invalidateQueries())}>{v.signOut}</button>
    </div>
  </div>;
}

/** Mounted once in each layout. Renders nothing for signed-out visitors and verified accounts. */
export function PhoneGate({ lang }: { lang: Lang }) {
  const queries = useQueryClient();
  const { data } = usePhoneMe();
  const wasOpen = useRef(false);
  const verified = data?.phoneVerified === true;
  useEffect(() => {
    if (data && !verified) { wasOpen.current = true; return; }
    if (!verified || !wasOpen.current) return;
    wasOpen.current = false;
    // the device is tied to the account now that the gate is open (it was refused while unverified)
    void tripsRequest('POST', '/me/device').catch(() => undefined).then(() => queries.invalidateQueries());
  }, [data, verified, queries]);
  if (!data || verified) return null;
  return <Gate lang={lang} phone={data.phone} />;
}
