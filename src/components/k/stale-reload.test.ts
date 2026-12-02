import { describe, expect, it } from 'vitest';
import { reloadOnNavigate } from './stale-reload';

describe('reloadOnNavigate', () => {
  it('should reload on a real route change of a stale tab', () => {
    expect(reloadOnNavigate({ stale: true, previous: '/', pathname: '/map/', sheet: false })).toBe(true);
  });
  it('should not reload for a sheet push, or when the tab is current, or on the same path', () => {
    expect(reloadOnNavigate({ stale: true, previous: '/', pathname: '/explorer/cairo/x/', sheet: true })).toBe(false);
    expect(reloadOnNavigate({ stale: false, previous: '/', pathname: '/map/', sheet: false })).toBe(false);
    expect(reloadOnNavigate({ stale: true, previous: '/map/', pathname: '/map/', sheet: false })).toBe(false);
  });
});
