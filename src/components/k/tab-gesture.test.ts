import { describe, expect, it } from 'vitest';
import { DRAG_SLOP, isDrag, isStale, isSwallowing, restingTab, settleTo, shouldRevert, swallowUntil, MAX_SETTLE } from './tab-gesture';

const slots = [35, 106, 177, 248, 319]; // slot centres, 71 px apart (390 px phone)

describe('tab bar drag', () => {
  it('a press is a drag only from 16 px', () => {
    expect(isDrag(DRAG_SLOP - 1)).toBe(false);
    expect(isDrag(-DRAG_SLOP)).toBe(true);
    expect(isDrag(9)).toBe(false); // ordinary finger drift on a tap
  });
  it('a 14 px drift at 0.3 px/ms stays on the pressed tab (was projected onto the next one)', () => {
    expect(restingTab(slots, 1, 106 + 14, 0.3)).toBe(1);
  });
  it('a fast flick with no travel is not projected', () => {
    expect(restingTab(slots, 1, 106 + 20, 2)).toBe(1);
  });
  it('a slow drag settles on the tab nearest to the pill, not further', () => {
    expect(restingTab(slots, 1, 106 + 50, 0.2)).toBe(2);
    expect(restingTab(slots, 1, 106 + 30, 0.2)).toBe(1);
  });
  it('a real fling after real travel is projected', () => {
    expect(restingTab(slots, 0, 35 + 60, 1.5)).toBe(4);
    expect(restingTab(slots, 4, 319 - 60, -1.5)).toBe(0);
  });
});

describe('swallowing the click after a drag', () => {
  it('eats a click right after the release and nothing later', () => {
    const until = swallowUntil(1000);
    expect(isSwallowing(until, 1100)).toBe(true);
    expect(isSwallowing(until, 1000 + 400)).toBe(false); // the next real tap is never eaten
  });
});

describe('a second tap on the tab that is already opening', () => {
  it('is held back for 4 s, then allowed again (a page that never came is not a dead tab)', () => {
    expect(isStale(1000, 2000)).toBe(false);
    expect(isStale(1000, 5100)).toBe(true);
  });
});

describe('the pill never stays on a tab it is not going to (W50)', () => {
  it('goes back when no navigation to the tapped tab started (the click was eaten)', () => {
    expect(shouldRevert({ tappedAt: 1000, navigatedAt: null })).toBe(true);
  });
  it('stays when the tap started a navigation', () => {
    expect(shouldRevert({ tappedAt: 1000, navigatedAt: 1004 })).toBe(false);
    expect(shouldRevert({ tappedAt: 1000, navigatedAt: 1000 })).toBe(false);
  });
  it('an older navigation to the same tab does not count for a newer tap', () => {
    expect(shouldRevert({ tappedAt: 1000, navigatedAt: 600 })).toBe(true);
  });
});

describe('newest tap wins', () => {
  it('an older push committed after the newest sends the newest again', () => {
    expect(settleTo('market', 'explore', 0)).toBe('market');
  });
  it('nothing to do when the committed tab is the newest, or nothing was tapped', () => {
    expect(settleTo('market', 'market', 0)).toBeNull();
    expect(settleTo(null, 'explore', 0)).toBeNull();
  });
  it('gives up after MAX_SETTLE tries (no loop)', () => {
    expect(settleTo('market', 'explore', MAX_SETTLE - 1)).toBe('market');
    expect(settleTo('market', 'explore', MAX_SETTLE)).toBeNull();
  });
});
