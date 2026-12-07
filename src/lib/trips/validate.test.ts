import { describe, expect, it } from 'vitest';
import { codeDigits, egyptPhone, phoneDigits, signUpIssue } from './validate';

describe('sign-up validation', () => {
  it('saves an Egyptian mobile as +20 and ten digits', () => {
    for (const x of ['01012431350', '1012431350', '+201012431350', '00201012431350', '201012431350', '010 1243 1350']) expect(egyptPhone(x)).toBe('+201012431350');
  });
  it('refuses anything else', () => {
    for (const x of ['', '012345', '01312431350', '0101243135', '010124313500', 'abc']) expect(egyptPhone(x)).toBeNull();
  });
  it('shows ten digits after the +20', () => {
    expect(phoneDigits('01012431350')).toBe('1012431350');
    expect(phoneDigits('+201012431350')).toBe('1012431350');
    expect(phoneDigits('1012431350999')).toBe('1012431350');
  });
  it('reports the first problem of the form', () => {
    const ok = { name: 'A', email: 'a@b.co', phone: '1012431350', password: '12345678', confirm: '12345678' };
    expect(signUpIssue(ok)).toBeNull();
    expect(signUpIssue({ ...ok, email: 'a@b' })?.key).toBe('emailBad');
    expect(signUpIssue({ ...ok, phone: '12' })?.key).toBe('mobile');
    expect(signUpIssue({ ...ok, password: '1234567', confirm: '1234567' })?.key).toBe('passwordShort');
    expect(signUpIssue({ ...ok, confirm: 'x' })?.key).toBe('mismatch');
  });
});

describe('SMS code field', () => {
  it('keeps up to 8 western digits, whatever was typed or pasted', () => {
    expect(codeDigits('482913')).toBe('482913');
    expect(codeDigits('\u0664\u0668\u0662\u0669\u0661\u0663')).toBe('482913');
    expect(codeDigits('\u06F4\u06F8\u06F2\u06F9\u06F1\u06F3')).toBe('482913');
    expect(codeDigits('482 913 77')).toBe('48291377');
    expect(codeDigits('482 913 77 5')).toBe('48291377');
    expect(codeDigits('ab')).toBe('');
  });
});
