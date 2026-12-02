import { describe, expect, it } from 'vitest';
import { en } from '@5argny/core';
import { ApiError } from '@/lib/api/client';
import { keptProof, verifyError } from './phone-code';

const refusal = (status: number, code: string, retryAfter?: number) => new ApiError(status, { success: false, error: { code, message: '', retryAfter }, timestamp: '' });

describe('phone proof kept after a taken email', () => {
  const kept = { phone: '+201012431350', proof: 'p1', until: 1_000 };
  it('is used again for the same phone while it lasts', () => expect(keptProof(kept, '+201012431350', 999)).toBe('p1'));
  it('is dropped when the phone changed', () => expect(keptProof(kept, '+201112431350', 999)).toBeNull());
  it('is dropped once it expired', () => expect(keptProof(kept, '+201012431350', 1_000)).toBeNull());
  it('is nothing before a code was checked', () => expect(keptProof(null, '+201012431350', 0)).toBeNull());
});

describe('code refusals', () => {
  const x = en.verify.errors;
  it('has one line per code', () => {
    expect(verifyError(x, refusal(400, 'CODE_WRONG'))).toBe(x.wrong);
    expect(verifyError(x, refusal(410, 'CODE_EXPIRED'))).toBe(x.expired);
    expect(verifyError(x, refusal(429, 'CODE_LIMIT', 900))).toBe(x.limit);
    expect(verifyError(x, refusal(502, 'SMS_FAILED'))).toBe(x.smsFailed);
    expect(verifyError(x, refusal(503, 'VERIFY_UNAVAILABLE'))).toBe(x.unavailable);
    expect(verifyError(x, refusal(409, 'PHONE_TAKEN'))).toBe(x.phoneTaken);
    expect(verifyError(x, refusal(422, 'INVALID_PHONE'))).toBe(x.mobile);
    expect(verifyError(x, refusal(400, 'PHONE_PROOF_REQUIRED'))).toBe(x.proof);
    expect(verifyError(x, refusal(400, 'PHONE_PROOF_INVALID'))).toBe(x.proof);
    expect(verifyError(x, refusal(500, 'BOOM'))).toBe(x.failed);
    expect(verifyError(x, new TypeError('fetch failed'))).toBe(x.network);
  });
  it('says the real wait, in western digits', () => {
    expect(verifyError(x, refusal(429, 'CODE_TOO_SOON', 42))).toBe('Wait 42 s before a new code');
    expect(verifyError(x, refusal(429, 'CODE_TOO_SOON'))).toBe('Wait 60 s before a new code');
  });
});
