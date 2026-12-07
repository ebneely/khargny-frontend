'use client';
// Row 244: no account before the phone is confirmed. Sign-up is two steps in the same form: the details, then the SMS code.
// A right code earns a proof, and the account is made with it at once. Used by the account sheet and the trips sign-in page.
import { useRef, useState } from 'react';
import { copy, type Lang } from '@5argny/core';
import { ApiError } from '@/lib/api/client';
import { phoneTestRequest, signUp } from '@/lib/trips/api';
import { RESEND_SECONDS, expectedCodeLength, keptProof, resendAfter, sentLine, verifyError, type CodeSent, type PhoneProof } from '@/lib/trips/phone-code';
import { CodeField, ResendLink, useResendWait, verifyCss } from './phone-gate';

export type SignUpDetails = { name: string; email: string; phone: string; password: string };

/**
 * `begin(details)` after the form's own checks (phone as +20...). `signUpError` words a refusal of the account itself (email taken...);
 * `onDone` runs once signed in. The form shows `error` under its fields while `step` is 'details', and <SignUpCode> while it is 'code'.
 */
export function useSignUpCode(lang: Lang, signUpError: (e: unknown) => string, onDone: () => unknown) {
  const x = copy[lang].verify.errors;
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [back, setBack] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [phone, setPhone] = useState('');
  const [wait, startWait] = useResendWait();
  const [sent, setSent] = useState<CodeSent | null>(null);
  const details = useRef<SignUpDetails | null>(null);
  const proof = useRef<PhoneProof | null>(null);

  const toDetails = (message = '') => { setBack(true); setStep('details'); setCode(''); setError(message); };

  const create = async (phoneProof: string) => {
    try { await signUp({ ...details.current!, phoneProof }); } catch (e) {
      // a taken email does not use the proof up: it stays for the next try. Only the server calling it dead drops it.
      const dead = e instanceof ApiError && /^PHONE_PROOF_/.test(e.code);
      if (dead) proof.current = null;
      return toDetails(dead ? verifyError(x, e) : signUpError(e));
    }
    proof.current = null;
    await onDone();
  };

  const send = async () => {
    setBusy(true); setError('');
    try {
      const r = await phoneTestRequest<CodeSent>('POST', '/auth/phone/code', { phone: details.current!.phone, lang, codeLengths: true });
      setCode(''); setSent(r); setStep('code'); startWait(resendAfter(r));
    } catch (e) {
      setError(verifyError(x, e));
      // a code is already on its way to this number: show the field and the real wait
      if (e instanceof ApiError && e.code === 'CODE_TOO_SOON') { setCode(''); setSent((s) => (s?.codeLength ? { codeLength: s.codeLength } : null)); setStep('code'); startWait(e.retryAfter ?? RESEND_SECONDS); }
    } finally { setBusy(false); }
  };

  const begin = async (next: SignUpDetails) => {
    if (busy) return;
    const samePhone = details.current?.phone === next.phone;
    details.current = next; setPhone(next.phone);
    const kept = keptProof(proof.current, next.phone, Date.now());
    if (!kept) proof.current = null;
    if (kept) { setBusy(true); setError(''); await create(kept); return setBusy(false); } // this phone is already checked: no new SMS
    if (samePhone && wait > 0) { setError(''); return setStep('code'); } // its code was sent a moment ago
    await send();
  };

  const check = async (value: string) => {
    setBusy(true); setError('');
    const to = details.current!.phone;
    let r: { proof: string; expiresIn: number };
    try { r = await phoneTestRequest('POST', '/auth/phone/check', { phone: to, code: value }); } catch (e) { setCode(''); setError(verifyError(x, e)); return setBusy(false); }
    proof.current = { phone: to, proof: r.proof, until: Date.now() + r.expiresIn * 1000 };
    await create(r.proof);
    setBusy(false);
  };

  return { lang, step, back, code, setCode, error, setError, busy, wait, phone, sent, begin, check, resend: () => { if (!busy && wait <= 0) void send(); }, change: () => toDetails() };
}

/** The class of the details step: it slides back in from the start side when the person returns from the code. */
export const detailsStep = (s: { back: boolean }) => (s.back ? 'vg-step back' : undefined);

/** The code step, in place of the form's fields and buttons. Carries the gate's styles, so it looks the same in both layouts. */
export function SignUpCode({ s }: { s: ReturnType<typeof useSignUpCode> }) {
  const v = copy[s.lang].verify;
  return <div className="vg vg-box vg-step" data-step="code" dir={s.lang === 'ar' ? 'rtl' : 'ltr'}>
    <p data-act="verify-sent">{sentLine(v, `\u2066${s.phone}\u2069`, s.sent)}</p>
    <CodeField v={v} code={s.code} setCode={s.setCode} busy={s.busy} error={s.error} setError={s.setError} length={expectedCodeLength(s.sent)} onFull={(c) => void s.check(c)} />
    {/* always there, so a refusal never moves the field or the links */}
    <p className="vg-err" id="vg-err" role="alert">{s.error}</p>
    <div className="vg-links">
      <ResendLink v={v} wait={s.wait} busy={s.busy} onClick={s.resend} />
      <button className="vg-link" type="button" data-act="verify-change" style={{ padding: 0 }} disabled={s.busy} onClick={s.change}>{v.changeNumber}</button>
    </div>
  </div>;
}

/** The step styles, for the details step (the code step sits under the same form). */
export const SignUpCodeCss = () => <style>{verifyCss}</style>;
