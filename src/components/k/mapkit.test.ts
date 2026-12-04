import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The loader keeps its state at module scope (the script promise and the init promise), so every test imports a fresh
// copy after resetModules. There is no jsdom: the loader reads `window`, `document` and `fetch`, and the fakes below
// stand in for exactly what it touches. The script "loads" when the test fires the callback the loader stored on
// window.__mapkitReady.

type FakeTag = { src: string; async: boolean; crossOrigin: string; dataset: Record<string, string>; onerror: (() => void) | null; remove: () => void };
type FakeWindow = { mapkit?: { init: ReturnType<typeof vi.fn>; language: string }; __mapkitReady?: () => void };

function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
}

function makeDom() {
  const tags: FakeTag[] = [];
  const document = {
    head: { appendChild: (t: FakeTag) => { tags.push(t); } },
    createElement: () => {
      const t: FakeTag = { src: '', async: false, crossOrigin: '', dataset: {}, onerror: null,
        remove: () => { const i = tags.indexOf(t); if (i >= 0) tags.splice(i, 1); } };
      return t;
    },
    querySelector: (sel: string) => {
      const m = /^script\[src="(.*)"\]$/.exec(sel);
      return (m && tags.find((t) => t.src === m[1])) || null;
    },
  };
  const window: FakeWindow = {};
  return { tags, document, window };
}

const ok = { ok: true, status: 200, json: async () => ({ token: 'T1' }) };
const notConfigured = { ok: false, status: 503, json: async () => ({}) };
const SRC = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.core.js';

describe('MapKit loader (W32)', () => {
  let dom: ReturnType<typeof makeDom>;
  let mk: NonNullable<FakeWindow['mapkit']>;

  /** The script "loaded": call the callback the loader put on window. */
  const fireReady = () => {
    const ready = dom.window.__mapkitReady;
    if (!ready) throw new Error('the loader did not set window.__mapkitReady');
    ready();
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const fresh = async () => { vi.resetModules(); return import('./mapkit'); };

  beforeEach(() => {
    dom = makeDom();
    mk = { init: vi.fn(), language: '' };
    vi.stubGlobal('window', dom.window);
    vi.stubGlobal('document', dom.document);
    // a plain navigator so every test reads an object without `connection` (unstubbed again in afterEach)
    vi.stubGlobal('navigator', {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts the token request and the script together', async () => {
    const tokenWait = deferred<typeof ok>();
    const fetchMock = vi.fn(() => tokenWait.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { loadMapkit } = await fresh();

    const load = loadMapkit('en');
    // before either answer: the token is already asked for and the tag is already in the head
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(dom.tags).toHaveLength(1);
    expect(dom.tags[0].src).toBe(SRC);
    expect(dom.window.__mapkitReady).toBeTypeOf('function');

    dom.window.mapkit = mk;
    tokenWait.resolve(ok);
    fireReady();
    await load;

    expect(mk.init).toHaveBeenCalledTimes(1);
    expect(mk.init).toHaveBeenCalledWith(expect.objectContaining({ language: 'en' }));
    expect(mk.language).toBe('en');
  });

  it('keeps one script tag after two loadMapkit calls', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(ok));
    vi.stubGlobal('fetch', fetchMock);
    const { loadMapkit } = await fresh();

    const first = loadMapkit('en');
    dom.window.mapkit = mk;
    await settle();
    fireReady();
    await first;

    const second = loadMapkit('ar');
    await second;

    expect(dom.tags).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mk.init).toHaveBeenCalledTimes(1);
    expect(mk.language).toBe('ar');
  });

  it('keeps one script tag after warmMapkit then loadMapkit', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(ok));
    vi.stubGlobal('fetch', fetchMock);
    const { warmMapkit, loadMapkit } = await fresh();

    const warm = warmMapkit();
    expect(dom.tags).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
    fireReady();
    await warm;

    const load = loadMapkit('ar');
    dom.window.mapkit = mk;
    await load;

    expect(dom.tags).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mk.init).toHaveBeenCalledTimes(1);
    expect(mk.language).toBe('ar');
  });

  it('calls mk.init exactly once for two successful loads', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(ok)));
    const { loadMapkit } = await fresh();

    const first = loadMapkit('en');
    dom.window.mapkit = mk;
    await settle();
    fireReady();
    await first;
    await loadMapkit('ar');

    expect(mk.init).toHaveBeenCalledTimes(1);
  });

  it('retries a 503 token on the same script tag', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(notConfigured).mockResolvedValueOnce(ok);
    vi.stubGlobal('fetch', fetchMock);
    const { loadMapkit, MAPKIT_UNCONFIGURED } = await fresh();

    // the rejection is handled from the start, so the pending failure is never an unhandled rejection
    const first = loadMapkit('en').then(() => null, (e: unknown) => e);
    dom.window.mapkit = mk;
    await settle();
    fireReady();
    const error = await first;

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(MAPKIT_UNCONFIGURED);
    expect(dom.tags).toHaveLength(1);

    await loadMapkit('en');

    expect(dom.tags).toHaveLength(1); // the retry reused the loaded script
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mk.init).toHaveBeenCalledTimes(1);
  });

  it('warmMapkit never calls fetch and never inits', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { warmMapkit } = await fresh();

    const warm = warmMapkit();
    fireReady();
    await warm;

    expect(fetchMock).not.toHaveBeenCalled();
    expect(dom.tags).toHaveLength(1);
    expect(mk.init).not.toHaveBeenCalled();
  });

  it('saveData skips the warm-up', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { warmMapkit } = await fresh();

    await warmMapkit();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(dom.tags).toHaveLength(0);
  });

  it('a script error rejects and a retry appends a fresh tag', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(ok));
    vi.stubGlobal('fetch', fetchMock);
    const { loadMapkit } = await fresh();

    // the rejection is handled from the start, so the pending failure is never an unhandled rejection
    const first = loadMapkit('en').then(() => null, (e: unknown) => e);
    await settle();
    expect(dom.tags).toHaveLength(1);
    dom.tags[0].onerror!();
    const error = await first;

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('MAPKIT_LOAD');
    expect(dom.tags).toHaveLength(0);

    const retry = loadMapkit('en');
    expect(dom.tags).toHaveLength(1); // the failed tag was removed, so the retry appends exactly one new one
    dom.window.mapkit = mk;
    fireReady();
    await retry;

    expect(dom.tags).toHaveLength(1);
    expect(mk.init).toHaveBeenCalledTimes(1);
  });

  it('a script that never reports ready fails after 15 s and a retry starts afresh', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(ok));
    vi.stubGlobal('fetch', fetchMock);
    const { loadMapkit } = await fresh();
    vi.useFakeTimers();
    try {
      // the rejection is handled from the start, so the pending failure is never an unhandled rejection
      const first = loadMapkit('en').then(() => null, (e: unknown) => e);
      await vi.advanceTimersByTimeAsync(15_000); // never fire __mapkitReady: the guard has to end it
      const error = await first;

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('MAPKIT_LOAD');
      expect(dom.tags).toHaveLength(0);

      const retry = loadMapkit('en');
      expect(dom.tags).toHaveLength(1);
      dom.window.mapkit = mk;
      fireReady();
      await retry;

      expect(dom.tags).toHaveLength(1);
      expect(mk.init).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
