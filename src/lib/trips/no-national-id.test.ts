import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dictionaries } from '@/i18n/dictionaries';
import { applyInviteCode, signInNeeded } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('b47 #8: no national ID for customers', () => {
  it('a signed-in, profile-less customer is not sent to sign-in (cash, QR and My trips open)', () => {
    expect(signInNeeded('token', false)).toBe(false); // profile null is not even an input any more
    expect(signInNeeded(null, false)).toBe(true); // signed out
    expect(signInNeeded('token', true)).toBe(true); // refused (expired, unverified phone)
    expect(signInNeeded(undefined, false)).toBe(false); // storage not read yet: no redirect flash
  });

  it('the invite row sends only the code (upper-cased) and the terms flag the server insists on, never an ID', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true, data: {}, timestamp: '' }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    await applyInviteCode(' ab12cd ');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toContain('/v1/tourism/customer/profile');
    expect(JSON.parse(String(init.body))).toEqual({ inviteCode: 'AB12CD', acceptTerms: true });
  });

  it('the invite errors have EN and AR words', () => {
    for (const lang of ['en', 'ar'] as const) {
      const e = (dictionaries[lang] as unknown as { tripsErrors: Record<string, string> }).tripsErrors;
      expect(e.INVALID_INVITE_CODE).toBeTruthy();
      expect(e.PROFILE_EXISTS).toBeTruthy();
    }
  });

  it('no customer screen or copy asks for an ID', () => {
    const dict = JSON.stringify(dictionaries);
    expect(dict).not.toMatch(/nationalId|National ID|14 digits|الرقم القومي/);
    for (const file of ['cash', 'me', 'qr', 'sign-in']) {
      const src = readFileSync(`src/app/(site)/[lang]/trips/(account)/${file}/page.tsx`, 'utf8');
      expect(src, file).not.toMatch(/nationalId|!me\.data\??\.profile|ProfileForm/);
    }
  });
});
