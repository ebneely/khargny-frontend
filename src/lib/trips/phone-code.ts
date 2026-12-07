// Row 244: the phone is confirmed by an SMS code before the account exists. What the gate (row 239) and the sign-up form share.
import { fill, type Copy } from '@5argny/core';
import { ApiError } from '@/lib/api/client';

export const RESEND_SECONDS = 60;

/** What a code request answers (b45 #12): `delivery` is the gateway's honest result; `retryAfter` 0 means resend now. */
export type CodeSent = { retryAfter?: number; delivery?: 'sent' | 'queued' | (string & {}); codeLength?: number; experiment?: boolean };

/** How many digits the typed code must reach before it is sent: the server's choice, else 6. */
export const expectedCodeLength = (r: CodeSent | null | undefined) => (typeof r?.codeLength === 'number' && r.codeLength >= 6 && r.codeLength <= 8 ? r.codeLength : 6);

/** Seconds before "Send a new code" opens: the server's own number (0 included); an older server with none keeps 60. */
export const resendAfter = (r: CodeSent | null | undefined) => (typeof r?.retryAfter === 'number' && Number.isFinite(r.retryAfter) ? Math.max(0, Math.ceil(r.retryAfter)) : RESEND_SECONDS);

/** The line above the code field: "on its way" when the gateway only queued it, else today's "we sent a code to ...". */
export const sentLine = (v: Pick<Copy['verify'], 'sentTo' | 'queued'>, phone: string, r: CodeSent | null | undefined) =>
  (r?.delivery === 'queued' ? v.queued : fill(v.sentTo, { phone }));

/** One line per refusal of the code routes and of the proof at sign-up, in the visitor's language. */
export function verifyError(x: Copy['verify']['errors'], e: unknown): string {
  if (!(e instanceof ApiError) || e.code === 'NETWORK') return x.network;
  if (e.code === 'CODE_WRONG') return x.wrong;
  if (e.code === 'CODE_EXPIRED') return x.expired;
  if (e.code === 'CODE_TOO_SOON') return fill(x.tooSoon, { seconds: e.retryAfter ?? RESEND_SECONDS });
  if (e.code === 'CODE_LIMIT') return x.limit;
  if (e.code === 'SMS_FAILED') return x.smsFailed;
  if (e.code === 'VERIFY_UNAVAILABLE') return x.unavailable;
  if (e.code === 'PHONE_TAKEN') return x.phoneTaken;
  if (e.code === 'PHONE_PROOF_REQUIRED' || e.code === 'PHONE_PROOF_INVALID') return x.proof;
  if (e.code === 'INVALID_PHONE' || e.status === 422) return x.mobile;
  return x.failed;
}

/** What a right code earns: the server's word that this phone was checked, good until `until` (ms). */
export type PhoneProof = { phone: string; proof: string; until: number };

/** The proof to send again without a new SMS (the email was taken, the person fixed it): same phone and still in time, else null. */
export const keptProof = (kept: PhoneProof | null, phone: string, now: number) => (kept && kept.phone === phone && now < kept.until ? kept.proof : null);
