'use client';
// Row 16 (W62): the chat calls on the website, through the trips client (bearer token). Customer routes live under
// /tourism/customer, the Trip Manager's under /tourism/agency (same four). No realtime server yet: an open thread polls
// afterSeq every 5 s while the tab is visible; the list refetches when it is shown again.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { tripsRequest } from '@/lib/trips/api';
import {
  EMPTY, addPending, confirmSent, createPoller, failSent, firstSeq, lastSeq, pollWhileVisible, received, retrySent, sendError,
  type ChatMsg, type SendError, type Side, type ThreadState,
} from './thread';

export type ChatRow = {
  id: string;
  trip: { id: string; title: string; titleEn: string | null; coverUrl: string | null; startsAt: string; focus?: unknown };
  agency?: { id: string; name: string };
  customer?: { name: string };
  unread: number;
  lastMessage: { body: string; sender: Side; createdAt: string } | null;
};
type Page = { items: ChatMsg[]; lastSeq: number; readSeq: number; otherReadSeq: number };

const PAGE = 50;
const call = <T,>(side: Side, method: 'GET' | 'POST', path: string, body?: unknown) => tripsRequest<T>(method, `/${side}${path}`, body);
export const chatListKey = (side: Side) => ['chat', side, 'list'] as const;

/** The chats, newest first (the server keeps that order). */
export const useChats = (side: Side, enabled: boolean) =>
  useQuery({ queryKey: chatListKey(side), enabled, retry: false, staleTime: 0, refetchOnWindowFocus: true, queryFn: () => call<ChatRow[]>(side, 'GET', `/chats?limit=${PAGE}`) });

/** Get-or-create the customer's thread about a trip. */
export const startChat = (tripId: string) => call<ChatRow>('customer', 'POST', `/trips/${encodeURIComponent(tripId)}/chat`);

type Action =
  | { t: 'got'; items: ChatMsg[]; me: Side }
  | { t: 'add'; key: string; body: string; now: Date }
  | { t: 'ok'; key: string; msg: ChatMsg }
  | { t: 'fail'; key: string; error: SendError }
  | { t: 'retry'; key: string };
const reduce = (s: ThreadState, a: Action): ThreadState =>
  a.t === 'got' ? received(s, a.items, a.me) : a.t === 'add' ? addPending(s, a.key, a.body, a.now) : a.t === 'ok' ? confirmSent(s, a.key, a.msg) : a.t === 'fail' ? failSent(s, a.key, a.error) : retrySent(s, a.key);

/** One open thread: the newest 50, older pages on demand (beforeSeq), the 5 s poll while the tab is visible, read marks,
 *  optimistic sends. Unmounting (the sheet closes) stops the poll. */
export function useThread(side: Side, id: string) {
  const queries = useQueryClient();
  const [s, dispatch] = useReducer(reduce, EMPTY);
  const state = useRef(s);
  state.current = s;
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [more, setMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const busy = useRef(false);
  const readSent = useRef(0);
  const n = useRef(0);
  const hasMore = (p: Page) => p.items.length === PAGE && Number(p.items[0]?.seq) > 1;

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const p = await call<Page>(side, 'GET', `/chats/${id}/messages?limit=${PAGE}`);
      dispatch({ t: 'got', items: p.items, me: side });
      setMore(hasMore(p));
      setStatus('ready');
    } catch { setStatus('failed'); }
  }, [id, side]);
  useEffect(() => { void load(); }, [load]);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (let i = 0; i < 5; i++) { // a long absence: page forward until caught up
        const p = await call<Page>(side, 'GET', `/chats/${id}/messages?afterSeq=${lastSeq(state.current)}&limit=100`);
        dispatch({ t: 'got', items: p.items, me: side });
        state.current = received(state.current, p.items, side);
        if (p.items.length < 100) break;
      }
    } catch { /* the next tick tries again */ } finally { busy.current = false; }
  }, [id, side]);
  const tick = useRef(poll);
  tick.current = poll;
  const ready = status === 'ready';
  useEffect(() => {
    if (!ready) return;
    return pollWhileVisible(document, createPoller(() => { void tick.current(); }));
  }, [ready]);

  // the thread is open: everything shown is read
  const last = lastSeq(s);
  useEffect(() => {
    if (!ready || last <= readSent.current) return;
    readSent.current = last;
    call(side, 'POST', `/chats/${id}/read`, { seq: last }).then(() => queries.invalidateQueries({ queryKey: chatListKey(side) })).catch(() => { readSent.current = 0; });
  }, [ready, last, id, side, queries]);

  const loadEarlier = useCallback(async () => {
    const first = firstSeq(state.current);
    if (!more || loadingEarlier || first <= 1) return;
    setLoadingEarlier(true);
    try {
      const p = await call<Page>(side, 'GET', `/chats/${id}/messages?beforeSeq=${first}&limit=${PAGE}`);
      dispatch({ t: 'got', items: p.items, me: side });
      setMore(hasMore(p));
    } catch { /* stays; scrolling up asks again */ } finally { setLoadingEarlier(false); }
  }, [id, side, more, loadingEarlier]);

  const post = useCallback(async (key: string, body: string) => {
    try {
      const msg = await call<ChatMsg>(side, 'POST', `/chats/${id}/messages`, { body });
      dispatch({ t: 'ok', key, msg });
      void queries.invalidateQueries({ queryKey: chatListKey(side) });
    } catch (e) {
      const error = sendError(e);
      dispatch({ t: 'fail', key, error });
      // an unverified phone: the verify screen (PhoneGate) takes over once the account is asked again
      if (error === 'verify') void queries.invalidateQueries({ queryKey: ['phone', 'me'] });
    }
  }, [id, side, queries]);

  const send = useCallback((text: string) => {
    const body = text.trim().slice(0, 1000);
    if (!body) return;
    const key = `p${Date.now()}-${n.current++}`;
    dispatch({ t: 'add', key, body, now: new Date() });
    void post(key, body);
  }, [post]);
  const retry = useCallback((key: string) => {
    const p = state.current.pending.find((x) => x.key === key);
    if (!p || p.state !== 'failed') return;
    dispatch({ t: 'retry', key });
    void post(key, p.body);
  }, [post]);

  return { state: s, status, reload: load, more, loadingEarlier, loadEarlier, send, retry };
}
