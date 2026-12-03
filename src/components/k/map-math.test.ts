import { describe, expect, it } from 'vitest';
import { abbreviate, boundsOf, clusterRadius, DEFAULT_K, distanceToZoom, fitCamera, revealLine, snapLine, southBy, visibleNames, westernDigits, zoomToDistance } from './map-math';
import { makeClusters } from './map-cluster';

const none = { top: 0, bottom: 0, left: 0, right: 0 };

describe('fitCamera (Web Mercator, as MapLibre cameraForBounds)', () => {
  it('fits a half-world-wide box into a 512 px map at zoom 1', () => {
    const c = fitCamera({ west: -90, east: 90, south: -0.001, north: 0.001 }, none, { w: 512, h: 512 }, 20);
    expect(c.zoom).toBeCloseTo(1, 6);
    expect(c.lng).toBeCloseTo(0, 6);
    expect(c.lat).toBeCloseTo(0, 6);
  });
  it('is capped by maxZoom and centres on the box', () => {
    const c = fitCamera({ west: 31.2, east: 31.2001, south: 30.04, north: 30.0401 }, none, { w: 400, h: 800 }, 16);
    expect(c.zoom).toBe(16);
    expect(c.lng).toBeCloseTo(31.20005, 5);
  });
  it('lets the pad move the box into the free window (more room below: the box sits higher)', () => {
    const b = { west: 31, east: 31.1, south: 30, north: 30.1 };
    const flat = fitCamera(b, none, { w: 400, h: 800 }, 20), padded = fitCamera(b, { ...none, bottom: 200 }, { w: 400, h: 800 }, 20);
    expect(padded.lat).toBeLessThan(flat.lat); // the map centre is below the box centre
    expect(padded.zoom).toBeLessThanOrEqual(flat.zoom);
  });
});

describe('zoom <-> camera distance', () => {
  it('round-trips and halves the distance per zoom step', () => {
    const d = zoomToDistance(13, 30, 800);
    expect(distanceToZoom(d, 30, 800)).toBeCloseTo(13, 9);
    expect(zoomToDistance(14, 30, 800) / d).toBeCloseTo(0.5, 9);
    expect(distanceToZoom(zoomToDistance(11, 30, 800, 2.4), 30, 800, 2.4)).toBeCloseTo(11, 9);
    expect(DEFAULT_K).toBeGreaterThan(1.8);
  });
});

describe('revealLine', () => {
  const line: [number, number][] = [[0, 0], [1, 0], [1, 1]];
  it('draws by length', () => {
    expect(revealLine(line, 0)).toEqual([[0, 0], [0, 0]]); // always two points: MapKit needs a line
    expect(revealLine(line, 0.25)).toEqual([[0, 0], [0.5, 0]]);
    expect(revealLine(line, 0.75)).toEqual([[0, 0], [1, 0], [1, 0.5]]);
    expect(revealLine(line, 1)).toEqual(line);
  });
});

describe('small pieces', () => {
  it('westernDigits', () => {
    expect(westernDigits('بعد ٣٠٠ م و ۱۲٫٥')).toBe('بعد 300 م و 12.5');
    expect(westernDigits('In 300 m')).toBe('In 300 m');
  });
  it('cluster steps and abbreviation', () => {
    expect([1, 5, 15, 40].map(clusterRadius)).toEqual([26, 34, 46, 62]);
    expect([7, 1200, 12000].map(abbreviate)).toEqual(['7', '1.2k', '12k']);
  });
  it('visibleNames keeps the ones nearest the middle', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ lat: i, lng: 0 }));
    expect(visibleNames(items, { lat: 0, lng: 0 }, 3).map((p) => p.lat)).toEqual([0, 1, 2]);
    expect(visibleNames(items, { lat: 0, lng: 0 }).length).toBe(10);
    expect(boundsOf([[1, 2], [3, 0]])).toEqual({ west: 1, east: 3, south: 0, north: 2 });
  });
});

describe('clusters (radius 50, none from zoom 13)', () => {
  const pins = [0, 1, 2].map((i) => ({ id: `p${i}`, lat: 30 + i * 1e-5, lng: 31, name: `P${i}` })).concat([{ id: 'far', lat: 31.5, lng: 29.9, name: 'Far' }]);
  const all = { west: 25, east: 36, south: 22, north: 32 };
  it('groups near pins when zoomed out and splits them from zoom 13', () => {
    const out = makeClusters(pins).at(all, 8);
    expect(out.filter((i) => i.kind === 'cluster')).toHaveLength(1);
    expect(out.find((i) => i.kind === 'cluster')).toMatchObject({ count: 3, r: 26 });
    expect(out.filter((i) => i.kind === 'pin').map((i) => i.id)).toEqual(['far']);
    expect(makeClusters(pins).at(all, 13).filter((i) => i.kind === 'pin')).toHaveLength(4);
  });
});

describe('southBy', () => {
  it('moves the point the given screen px south, and back', () => {
    const c = { lat: 30, lng: 31 }, s = southBy(c, 12, 100);
    expect(s.lat).toBeLessThan(c.lat); expect(s.lng).toBe(31);
    expect(southBy(s, 12, -100).lat).toBeCloseTo(30, 9);
    expect((c.lat - s.lat) * 111320 / 100).toBeCloseTo(Math.cos(30 * Math.PI / 180) * 40075016.686 / (512 * 2 ** 12), 1); // metres per px at that zoom and latitude
  });
});

describe('snapLine (the road starts on the person and ends on the place)', () => {
  const m = 1 / 111320; // one metre in degrees of latitude
  const from = { lat: 30, lng: 31 }, to = { lat: 30.01, lng: 31 };
  it('prepends the person and appends the place', () => {
    const l = snapLine([[31, 30 + 20 * m], [31, 30.005], [31, 30.01 - 20 * m]], from, to);
    expect(l[0]).toEqual([31, 30]); expect(l.at(-1)).toEqual([31, 30.01]); expect(l).toHaveLength(5);
  });
  it('drops a final hook that doubles back within 60 m', () => {
    const hook: [number, number][] = [[31, 30.005], [31, 30.01 - 5 * m], [31 + 10 * m, 30.01 + 10 * m], [31 + 10 * m, 30.01 - 10 * m]];
    const l = snapLine([[31, 30 + 5 * m], ...hook], from, to);
    expect(l.at(-1)).toEqual([31, 30.01]); expect(l.at(-2)).toEqual([31, 30.01 - 5 * m]); expect(l).toHaveLength(5);
  });
  it('keeps a real detour longer than 60 m', () => {
    const l = snapLine([[31, 30.005], [31, 30.01 - 5 * m], [31 + 200 * m, 30.01 + 100 * m], [31 + 200 * m, 30.01 - 100 * m]], from, to);
    expect(l).toHaveLength(6);
  });
  it('drops a hook round the person too', () => {
    const l = snapLine([[31 + 10 * m, 30 + 10 * m], [31 + 10 * m, 30 - 10 * m], [31, 30 + 4 * m], [31, 30.005], [31, 30.01]], from, to);
    expect(l[1]).toEqual([31, 30 + 4 * m]); expect(l).toHaveLength(5);
  });
});
