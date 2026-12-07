import { describe, expect, it } from 'vitest';
import { ar, en } from '@5argny/core';
import { ApiError } from '@/lib/api/client';
import { expectedCodeLength, keptProof, resendAfter, sentLine, verifyError } from './phone-code';

describe('the code request answer (b45 #12)', () => {
  it("'sent' keeps today's line, 'queued' says it is on its way, in both languages", () => {
    expect(sentLine(en.verify, '+201012431350', { delivery: 'sent', retryAfter: 60 })).toBe('We sent a code to +201012431350.');
    expect(sentLine(en.verify, '+201012431350', { delivery: 'queued', retryAfter: 60 })).toBe('Code is on its way. It can take a few minutes.');
    expect(sentLine(ar.verify, '+201012431350', { delivery: 'queued', retryAfter: 60 })).toBe('الكود في السكة. ممكن ياخد كام دقيقة.');
    expect(sentLine(en.verify, '+201012431350', {})).toBe('We sent a code to +201012431350.');
  });
  it('the typed length is the server codeLength (6-8), else 6', () => {
    expect(expectedCodeLength({ codeLength: 8 })).toBe(8);
    expect(expectedCodeLength({ codeLength: 7 })).toBe(7);
    expect(expectedCodeLength({})).toBe(6);
    expect(expectedCodeLength(null)).toBe(6);
    expect(expectedCodeLength({ codeLength: 12 })).toBe(6);
  });
  it('the resend wait is the server retryAfter, 0 = resend now, none = 60', () => {
    expect(resendAfter({ delivery: 'queued', retryAfter: 45 })).toBe(45);
    expect(resendAfter({ delivery: 'sent', retryAfter: 0 })).toBe(0);
    expect(resendAfter({ delivery: 'sent' })).toBe(60);
    expect(resendAfter(null)).toBe(60);
  });
});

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
