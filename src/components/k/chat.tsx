'use client';
/* eslint-disable @next/next/no-img-element -- trip covers, as the Marketplace cards */
// Row 16 (W62): the customer ↔ Trip Manager chat on the website, as the app (W61): the Marketplace "Chat" sub-tab lists the
// threads, a thread opens in the site's sheet (openSheet), "Message the host" on a listing starts one. The thread polls
// every 5 s while it is open and the tab is visible (src/lib/chat), and stops when the sheet closes.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { fill } from '@5argny/core/copy';
import { langPrefix } from '@5argny/core/rules/locale';
import { ApiError } from '@/lib/api/client';
import { coverSrc, useMe } from '@/lib/trips/api';
import { startChat, useChats, useThread, type ChatRow } from '@/lib/chat/api';
import { buildRows, listTime, sendErrorText, type Side } from '@/lib/chat/thread';
import { focusOf } from '@/lib/photo-frame';
import { L } from './icons';
import { FrameImg } from './frame-img';
import { Btn } from './bits';
import { StateBlock, Sk } from './states';
import { useK, haptic } from './KProvider';
import { AuthSheet } from './account';
import { tripTitle } from './market-filters';
import { chatErrorKey } from './trip-errors';

const otherName = (row: ChatRow) => row.agency?.name ?? row.customer?.name ?? '';

/** Opens a thread in a sheet. */
export function useOpenChat(side: Side = 'customer') {
  const { openSheet } = useK();
  return (row: ChatRow) => openSheet(otherName(row), <ThreadView side={side} row={row} />);
}

/** "Message the host": signed in, get-or-create the thread and open it; signed out, sign in first, then the thread. */
export function useMessageHost() {
  const { c, openSheet, toast } = useK();
  const me = useMe();
  const open = useOpenChat();
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const go = async (tripId: string) => {
    setBusy(true);
    try { open(await startChat(tripId)); }
    catch (e) {
      // an unverified phone: the verify screen (PhoneGate) takes over
      if (e instanceof ApiError && e.code === 'PHONE_NOT_VERIFIED') void queries.invalidateQueries({ queryKey: ['phone', 'me'] });
      else {
        // b47 #7: say why (own trip, closed trip, no connection); a failed fetch is a TypeError, not an ApiError
        const k = chatErrorKey(e instanceof ApiError ? (e.status === 0 ? 'NETWORK' : e.code) : 'NETWORK');
        toast(k === 'offline' ? c.states.offline : c.chat[k]);
      }
    } finally { setBusy(false); }
  };
  const ask = (tripId: string) => {
    haptic();
    if (busy) return;
    if (me.token) void go(tripId);
    else openSheet(c.account.signIn, <AuthSheet start="in" onDone={() => void go(tripId)} />);
  };
  return { ask, busy, ready: me.token !== undefined };
}

/** The Marketplace "Chat" sub-tab: the threads, newest first. */
export function ChatList() {
  const { c, lang, openSheet } = useK();
  const me = useMe();
  const signed = Boolean(me.token);
  const { data: rows, isLoading, isError, refetch } = useChats('customer', signed);
  const open = useOpenChat();
  // the list is fresh whenever the tab comes back
  useEffect(() => { const on = () => { if (document.visibilityState === 'visible' && signed) void refetch(); }; document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); }, [signed, refetch]);
  // a chat_message notification lands here with ?chat=<conversation id>: that thread opens once the list has it (once)
  const opened = useRef(false);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('chat');
    if (!id || !rows || opened.current) return;
    opened.current = true;
    const p = new URLSearchParams(location.search); p.delete('chat'); history.replaceState(history.state, '', `${location.pathname}?${p}`);
    const row = rows.find((r) => r.id === id);
    if (row) open(row);
  }, [rows, open]);
  if (me.token === undefined) return null;
  if (!signed) return <StateBlock icon="message-circle" title={c.chat.signIn} action={<Btn label={c.account.signIn} kind="primary" act="chat-sign-in" onClick={() => openSheet(c.account.signIn, <AuthSheet start="in" />)} />} />;
  if (isLoading) return <div className="card" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="chat-row"><Sk w={48} h={48} r={12} /><span className="grow"><Sk w="60%" h={14} /><Sk w="80%" h={12} style={{ marginTop: 6 }} /></span></div>)}</div>;
  if (isError && !rows) return <StateBlock icon="message-circle" title={c.chat.loadFailed} action={<Btn label={c.chat.retry} act="chat-retry" onClick={() => void refetch()} />} alert />;
  if (!rows?.length) return <StateBlock icon="message-circle" title={c.chat.empty} />;
  const now = new Date();
  return <div className="card" data-chat-list>{rows.map((r) => {
    const last = r.lastMessage;
    return <button key={r.id} type="button" className="chat-row press" data-chat={r.id} onClick={() => open(r)}>
      {r.trip.coverUrl ? <FrameImg f={focusOf(r.trip.focus)} decoding="async" src={coverSrc(r.trip)} alt="" /> : <span className="chat-av">{otherName(r)[0]}</span>}
      <span className="grow">
        <span className="chat-row-top"><b dir="auto">{tripTitle(r.trip, lang)}</b>{last ? <span className="t-small">{listTime(new Date(last.createdAt), now, lang, c.chat)}</span> : null}</span>
        <span className="t-small" dir="auto">{otherName(r)}</span>
        <span className="chat-row-top"><span className="t-small chat-last" dir="auto">{last ? (last.sender === 'customer' ? c.chat.you : '') + last.body : ''}</span>{r.unread ? <span className="chat-unread" aria-label={fill(c.chat.unread, { n: r.unread })}>{r.unread}</span> : null}</span>
      </span>
    </button>;
  })}</div>;
}

/** One thread in a sheet: the trip it is about, the bubbles with day separators, and the composer. */
function ThreadView({ side, row }: { side: Side; row: ChatRow }) {
  const { c, lang } = useK();
  const t = useThread(side, row.id);
  const [text, setText] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const scroller = () => ref.current?.closest<HTMLElement>('.sheet-body') ?? null;
  const rows = buildRows(t.state, side, new Date(), lang, c.chat);
  const first = t.state.msgs[0]?.seq ?? 0, count = rows.length;
  // keep the place when older messages come in above; otherwise follow the newest when already near the bottom
  const before = useRef({ first: 0, height: 0, nearEnd: true });
  useLayoutEffect(() => {
    const el = scroller(); if (!el) return;
    const b = before.current;
    if (b.first && first < b.first) el.scrollTop += el.scrollHeight - b.height;
    else if (b.nearEnd) el.scrollTop = el.scrollHeight;
  }, [first, count]);
  useEffect(() => {
    const el = scroller(); if (!el) return;
    const on = () => {
      before.current = { first, height: el.scrollHeight, nearEnd: el.scrollHeight - el.scrollTop - el.clientHeight < 80 };
      if (el.scrollTop < 60) void t.loadEarlier();
    };
    on();
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
  }, [first, count, t.loadEarlier]);
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (!text.trim()) return; haptic(); t.send(text); setText(''); };

  return <div ref={ref} className="chat-thread" data-thread={row.id}>
    <Link className="chat-trip press" href={`${langPrefix(lang)}/marketplace/${row.trip.id}/`} data-act="chat-trip">
      {row.trip.coverUrl ? <FrameImg f={focusOf(row.trip.focus)} decoding="async" src={coverSrc(row.trip)} alt="" /> : null}
      <span className="grow"><b dir="auto">{tripTitle(row.trip, lang)}</b><span className="t-small" dir="auto">{otherName(row)}</span></span><L n="chevron-right" />
    </Link>
    <div className="chat-log" role="log" aria-live="polite">
      {t.loadingEarlier ? <p className="t-small chat-note">{c.chat.earlier}</p> : null}
      {t.status === 'loading' ? <p className="t-small chat-note" aria-busy="true">{c.chat.opening}</p>
        : t.status === 'failed' ? <StateBlock icon="message-circle" title={c.chat.loadFailed} action={<Btn label={c.chat.retry} act="thread-retry" onClick={() => void t.reload()} />} compact alert />
        : !rows.length ? <p className="t-small chat-note">{c.chat.start}</p>
        : rows.map((r) => r.kind === 'day' ? <p key={r.key} className="chat-day"><span>{r.label}</span></p>
          : <div key={r.key} className="chat-msg" data-mine={r.mine || undefined} data-state={r.state}>
            {r.state === 'failed'
              ? <button type="button" className="chat-b press" data-act="chat-resend" onClick={() => t.retry(r.key)}><span dir="auto">{r.body}</span></button>
              : <p className="chat-b" dir="auto">{r.body}</p>}
            {r.masked ? <span className="t-small chat-meta" data-masked>{c.chat.masked}</span> : null}
            {r.state === 'sending' ? <span className="t-small chat-meta">{c.chat.sending}</span>
              : r.state === 'failed' ? <span className="t-small chat-meta chat-err" role="alert">{sendErrorText(r.error ?? 'failed', c.chat)}</span>
              : r.time ? <span className="t-small chat-meta" dir="ltr">{r.time}</span> : null}
          </div>)}
    </div>
    <form className="chat-compose" onSubmit={submit}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={c.chat.write} aria-label={c.chat.write} maxLength={1000} enterKeyHint="send" dir="auto" data-act="chat-input" disabled={t.status !== 'ready'} />
      <button type="submit" className="btn primary press" data-act="chat-send" disabled={t.status !== 'ready' || !text.trim()}>{c.chat.send}</button>
    </form>
  </div>;
}
