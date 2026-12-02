import { beforeEach, describe, expect, it } from 'vitest';
import { beginStart, endStart, forgetMap, peekStart, recallMap, rememberMap } from './map-memory';

const cam = { lng: 31.3, lat: 30.1, zoom: 13.4, bearing: 20, pitch: 0 };

describe('map memory (row 235)', () => {
  beforeEach(forgetMap);

  it('starts empty: the default view', () => expect(recallMap('')).toBeNull());

  it('merges patches, so the camera and the pick are kept together', () => {
    rememberMap({ cam }); rememberMap({ picked: 'p1' }); rememberMap({ q: 'cafe' });
    expect(recallMap('')).toMatchObject({ cam, picked: 'p1', q: 'cafe', over: null, focus: null });
  });

  it('a deep link with its own search is not overridden by the memory', () => {
    rememberMap({ cam });
    expect(recallMap('?q=pizza')).toBeNull();
  });

  it('the reset forgets it all, and the start is handed over once', () => {
    rememberMap({ cam }); beginStart(recallMap(''));
    expect(peekStart()?.cam).toEqual(cam);
    endStart(); expect(peekStart()).toBeNull();
    forgetMap(); expect(recallMap('')).toBeNull();
  });
});
