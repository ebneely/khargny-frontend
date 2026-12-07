import { describe, expect, it } from 'vitest';
import { needsProfile } from './sign-in';

describe('sign-in profile step', () => {
  it('Book (?book=1) skips the profile step; every other entry keeps it', () => {
    expect(needsProfile(false, true)).toBe(false);
    expect(needsProfile(false, false)).toBe(true);
    expect(needsProfile(true, false)).toBe(false);
    expect(needsProfile(true, true)).toBe(false);
  });
});
