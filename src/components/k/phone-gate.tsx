'use client';
// Row 239: a signed-in account whose phone is not confirmed by an SMS code sees only this screen. The server gate is the real lock
// (403 PHONE_NOT_VERIFIED on every account route); this is its face. It carries its own styles so it looks the same in both layouts.
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { copy, fill, type Copy, type Lang } from '@5argny/core';
import { ApiError } from '@/lib/api/client';
import { phoneRequest, phoneTestRequest, signOut, tripsRequest, usePhoneMe, type PhoneMe } from '@/lib/trips/api';
import { codeDigits, egyptPhone, phoneDigits } from '@/lib/trips/validate';
import { RESEND_SECONDS, expectedCodeLength, resendAfter, sentLine, verifyError, type CodeSent } from '@/lib/trips/phone-code';

type V = Copy['verify'];
// shared with the code step of sign-up (row 244, signup-code.tsx): only the gate itself covers the screen
export const verifyCss = `
.vg{color:var(--ink,#241C16);font-family:var(--text,system-ui,sans-serif)}
.vg[data-gate]{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:24px;overflow:auto;background:var(--bg,#FBF6EE)}
.vg-box{width:100%;max-width:400px;display:grid;gap:16px}
.vg h1{margin:0;font:800 26px/1.15 var(--display,inherit)}
.vg p{margin:0;color:var(--ink2,#6E6259);font-size:15px;line-height:1.5}
.vg-phone{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:var(--card,#FFFDF9);box-shadow:0 1px 2px rgba(36,28,22,.08)}
.vg-phone b{display:inline-block;font-size:17px;direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.vg-phone small{display:block;font-size:12px;color:var(--ink2,#6E6259);font-weight:500}
.vg input{flex:1;min-width:0;height:40px;border:0;border-radius:10px;padding:0 10px;font:inherit;font-size:16px;background:var(--fill,#F2E9DD);color:inherit;direction:ltr}
.vg-code{display:grid;gap:8px}
.vg-code label{font-size:13px;font-weight:600;color:var(--ink2,#6E6259)}
.vg .vg-code input{width:100%;height:56px;border-radius:14px;padding:0 0 0 .5em;text-align:center;font:700 26px/1 inherit;letter-spacing:.5em;font-variant-numeric:tabular-nums;outline:2px solid transparent;outline-offset:0;transition:outline-color .15s ease-out}
.vg .vg-code input:focus-visible{outline-color:var(--accent,#D9622A)}
.vg .vg-code input[aria-invalid=true]{outline-color:var(--warn,#A24A05)}
.vg-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 20px;border:0;border-radius:999px;font:700 16px/1 inherit;cursor:pointer;background:var(--fill,#F2E9DD);color:inherit;text-decoration:none;transition:transform .1s ease-out}
.vg-btn.primary{background:var(--accent,#D9622A);color:var(--accent-ink,#fff)}
.vg-btn:active:not(:disabled){transform:scale(.97)}
.vg-btn:disabled{opacity:.6;cursor:default}
.vg-link{background:none;border:0;padding:6px;min-height:44px;font:600 14px/1.2 inherit;color:var(--accent,#D9622A);cursor:pointer;text-decoration:none}
.vg-link:disabled{color:var(--ink2,#6E6259);cursor:default;font-variant-numeric:tabular-nums}
.vg .vg-err{color:var(--warn,#A24A05);font-weight:700;font-size:14px;min-height:21px}
.vg .vg-ok{color:var(--good,#0A7A45);font-weight:700;font-size:17px}
.vg-links{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 16px}
.vg-link:active:not(:disabled){opacity:.6}
.vg-step{animation:vg-in .3s cubic-bezier(.2,.8,.2,1)}
.vg-step.back,.vg-step:dir(rtl){--vg-from:-18px}
.vg-step.back:dir(rtl){--vg-from:18px}
@keyframes vg-in{from{opacity:0;transform:translateX(var(--vg-from,18px))}}
@keyframes vg-fade{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.vg-btn,.vg .vg-code input{transition:none}.vg-btn:active:not(:disabled){transform:none}.vg-step{animation:vg-fade .2s ease-out}}
`;

/** Seconds left before a new code may be asked, and the way to start counting. */
export function useResendWait() {
  const [wait, setWait] = useState(0);
  const until = useRef(0);
  // the resend countdown reads the clock, so a sleeping tab cannot stretch it
  useEffect(() => {
    if (wait <= 0) return;
    const t = setInterval(() => setWait(Math.max(0, Math.ceil((until.current - Date.now()) / 1000))), 1000);
    return () => clearInterval(t);
  }, [wait > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const startWait = (seconds: number) => { until.current = Date.now() + seconds * 1000; setWait(seconds); };
  return [wait, startWait] as const;
}

/** The code field: takes the focus, keeps western digits only, and hands over the code the moment it reaches `length` (the server's, else 6). */
export function CodeField({ v, code, setCode, busy, error, setError, onFull, length = 6 }: { length?: number; v: V; code: string; setCode: (c: string) => void; busy: boolean; error: string; setError: (e: string) => void; onFull: (code: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!busy) field.current?.focus(); }, [busy]);
  const typed = (raw: string) => {
    const next = codeDigits(raw);
    setCode(next);
    if (next.length < length) { if (next) setError(''); return; }
    if (!busy) onFull(next.slice(0, length));
  };
  return <div className="vg-code">
    <label htmlFor="vg-code">{busy ? v.checking : v.codeLabel}</label>
    <input ref={field} id="vg-code" data-act="verify-code" value={code} onChange={(e) => typed(e.target.value)} disabled={busy}
      type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={8} enterKeyHint="done" aria-invalid={Boolean(error) && !code} aria-describedby={error ? 'vg-err' : undefined} />
  </div>;
}

export function ResendLink({ v, wait, busy, onClick }: { v: V; wait: number; busy: boolean; onClick: () => void }) {
  return <button className="vg-link" type="button" data-act="verify-resend" style={{ justifySelf: 'start', padding: 0 }} disabled={busy || wait > 0} onClick={onClick}>{wait > 0 ? fill(v.resendIn, { seconds: wait }) : v.resend}</button>;
}

type Step = 'send' | 'code' | 'done';

function Gate({ lang, phone }: { lang: Lang; phone: string }) {
  const v = copy[lang].verify;
  const queries = useQueryClient();
  const [step, setStep] = useState<Step>('send');
  const [code, setCode] = useState('');
  const [wait, startWait] = useResendWait();
  const [sent, setSent] = useState<CodeSent | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const opening = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(opening.current), []);

  const fail = (e: unknown) => verifyError(v.errors, e);
  const refresh = () => queries.invalidateQueries({ queryKey: ['phone', 'me'] });

  const send = async () => {
    if (busy || wait > 0) return;
    setBusy(true); setError('');
    try {
      const r = await phoneTestRequest<CodeSent>('POST', '/me/phone/code', { codeLengths: true });
      setCode(''); setSent(r); setStep('code'); startWait(resendAfter(r));
    } catch (e) {
      setError(fail(e));
      // a code is already on its way (asked a moment ago, maybe before a reload): show the field and the real wait
      if (e instanceof ApiError && e.code === 'CODE_TOO_SOON') { setSent((s) => (s?.codeLength ? { codeLength: s.codeLength } : null)); setStep('code'); startWait(e.retryAfter ?? RESEND_SECONDS); }
      if (e instanceof ApiError && e.code === 'ALREADY_VERIFIED') void refresh();
    } finally { setBusy(false); }
  };

  const check = async (value: string) => {
    setBusy(true); setError('');
    try {
      const me = await phoneTestRequest<PhoneMe>('POST', '/me/phone/verify', { code: value });
      setStep('done');
      // a beat to read "verified", then the gate opens from the answer itself: no reload, no second request
      opening.current = setTimeout(() => queries.setQueriesData({ queryKey: ['phone', 'me'] }, me), 900);
    } catch (e) {
      setCode(''); setError(fail(e));
      if (e instanceof ApiError && e.code === 'ALREADY_VERIFIED') void refresh();
    } finally { setBusy(false); }
  };

  const savePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = egyptPhone(draft);
    if (!next) return setError(v.errors.mobile);
    setBusy(true); setError('');
    try {
      await phoneRequest('PATCH', '/me/phone', { phone: next });
      // the old code went to the old number: start over
      setStep('send'); setCode(''); startWait(0); setEditing(false);
      await refresh();
    } catch (x) { setError(fail(x)); } finally { setBusy(false); }
  };

  return <div className="vg" role="dialog" aria-modal="true" aria-labelledby="vg-title" data-gate="phone" data-step={step} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <style>{verifyCss}</style>
    <div className="vg-box">
      <h1 id="vg-title">{v.title}</h1>
      <p data-act="verify-sent">{step === 'code' ? sentLine(v, `⁦${phone}⁩`, sent) : v.why}</p>
      {step === 'done' ? null : editing
        ? <form className="vg-phone" onSubmit={(e) => void savePhone(e)} noValidate>
          <b style={{ flex: 'none' }}>+20</b>
          <input value={draft} inputMode="numeric" type="tel" autoComplete="tel-national" aria-label={v.yourNumber} autoFocus onChange={(e) => setDraft(phoneDigits(e.target.value))} />
          <button className="vg-link" type="submit" disabled={busy}>{v.save}</button>
          <button className="vg-link" type="button" onClick={() => { setEditing(false); setError(''); }}>{v.cancel}</button>
        </form>
        : <div className="vg-phone"><span style={{ flex: 1 }}><small>{v.yourNumber}</small><b data-phone>{phone}</b></span><button className="vg-link" type="button" data-act="verify-change" onClick={() => { setDraft(''); setError(''); setEditing(true); }}>{v.change}</button></div>}
      {step === 'code' && !editing
        ? <CodeField v={v} code={code} setCode={setCode} busy={busy} error={error} setError={setError} length={expectedCodeLength(sent)} onFull={(c) => void check(c)} />
        : null}
      {/* always there, so a refusal never moves the field or the buttons */}
      {step === 'done' ? null : <p className="vg-err" id="vg-err" role="alert">{error}</p>}
      {step === 'done' ? <p className="vg-ok" role="status" data-verified>{v.done} ✓</p> : null}
      {step === 'send'
        ? <button className="vg-btn primary" type="button" disabled={busy || editing} aria-busy={busy} data-act="verify-send" onClick={() => void send()}>{busy ? v.sending : v.send}</button>
        : null}
      {step === 'code' && !editing
        ? <ResendLink v={v} wait={wait} busy={busy} onClick={() => void send()} />
        : null}
      {step === 'done' ? null : <button className="vg-link" type="button" data-act="verify-signout" style={{ justifySelf: 'start', padding: 0 }} onClick={() => void signOut().then(() => queries.invalidateQueries())}>{v.signOut}</button>}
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
