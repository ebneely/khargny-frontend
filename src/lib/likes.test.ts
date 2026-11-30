import { describe, expect, it, vi } from 'vitest';
import type { apiRequest } from '@/lib/api/client';
import { createLikeStore } from './likes';

const PLACE = 'place-1';
const outage = () => Object.assign(new Error('likes unavailable'), { status: 503, code: 'likes_unavailable', retryAfter: 2 });
const state = { [PLACE]: { liked: false, likeCount: 4 } };
const mine = { data: [] as string[], meta: { skip: 0, limit: 100, has_more: false } };

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  };
}

function storeWith(handler: (method: string, path: string) => unknown) {
  const request = (async (method: string, path: string) => handler(method, path)) as unknown as typeof apiRequest;
  return createLikeStore(request, memory());
}

describe('likes feedback (#33)', () => {
  it('says nothing when the startup probe finds the service down', async () => {
    const store = storeWith(() => { throw outage(); });

    store.seed(PLACE, 4);
    await store.start(PLACE);

    // The visitor has not tapped: no message. The control stays in place and inert.
    expect(store.feedback()).toBeNull();
    expect(store.enabled()).toBe(false);
    expect(store.visible()).toBe(true);
    expect(store.blocked(PLACE)).toBe(true);

    // A tap while it is inert still changes nothing and still says nothing.
    store.set(PLACE, true, { immediate: true });
    expect(store.liked(PLACE)).toBe(false);
    expect(store.feedback()).toBeNull();
  });

  it('says nothing when a background refresh fails', async () => {
    let down = false;
    const store = storeWith((_method, path) => {
      if (path.startsWith('/v1/likes/state')) {
        if (down) throw outage();
        return state;
      }
      return mine;
    });

    await store.start(PLACE);
    expect(store.enabled()).toBe(true);
    expect(store.feedback()).toBeNull();

    down = true;
    await store.refresh([PLACE]);

    expect(store.feedback()).toBeNull();
  });

  it('reports a failure only after the visitor taps Like', async () => {
    const store = storeWith((method, path) => {
      if (method === 'GET' && path.startsWith('/v1/likes/state')) return state;
      if (method === 'GET') return mine;
      throw outage();
    });

    await store.start(PLACE);
    expect(store.feedback()).toBeNull();

    store.set(PLACE, true, { immediate: true });

    await vi.waitFor(() => expect(store.feedback()).not.toBeNull());
    expect(store.feedback()?.kind).toBe('busy');
    expect(store.feedback()?.seconds).toBe(2);
  });
});

describe('liked ids on start', () => {
  it('pages /v1/likes/mine by 50, the backend cap, and keeps every page', async () => {
    const asked: { limit: unknown; skip: unknown }[] = [];
    const request = (async (_method: string, path: string, opts?: { params?: Record<string, unknown> }) => {
      if (path === '/v1/likes/mine') {
        const { limit, skip } = opts?.params ?? {};
        asked.push({ limit, skip });
        if (Number(limit) > 50) throw Object.assign(new Error('limit must not be greater than 50'), { status: 400 });
        return skip === 0 ? { data: ['a', PLACE], meta: { skip: 0, limit: 50, has_more: true } } : { data: ['b'], meta: { skip: 50, limit: 50, has_more: false } };
      }
      return state;
    }) as unknown as typeof apiRequest;
    const store = createLikeStore(request, memory());
    store.seed(PLACE, 4);
    await store.start(PLACE);
    expect(asked).toEqual([{ limit: 50, skip: 0 }, { limit: 50, skip: 50 }]);
    expect(store.liked(PLACE)).toBe(true);
  });
});
