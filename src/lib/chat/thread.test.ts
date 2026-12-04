import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/client';
import {
  EMPTY, addPending, buildRows, confirmSent, createPoller, dayTitle, failSent, listTime, mergeMsgs, pollWhileVisible, received, retrySent,
  sendError, sendErrorText, timeLabel, type ChatMsg, type Side,
} from './thread';

const msg = (seq: number, sender: Side = 'customer', at = '2026-12-13T17:30:00Z', body = `m${seq}`): ChatMsg =>
  ({ id: `id${seq}`, seq, sender, body, masked: false, createdAt: at });
const words = { today: 'Today', yesterday: 'Yesterday' };
const wordsAr = { today: 'النهارده', yesterday: 'امبارح' };
const apiErr = (status: number, code: string) => new ApiError(status, { success: false, error: { code, message: '' }, timestamp: '' });

describe('chat thread: merging', () => {
  it('one per seq, ascending, whatever order the pages came in', () => {
    const a = mergeMsgs([msg(3), msg(4)], [msg(1), msg(2), msg(4)]);
    expect(a.map((m) => m.seq)).toEqual([1, 2, 3, 4]);
    const b = mergeMsgs(a, [{ ...msg(2), seq: '2' as unknown as number }]); // a seq sent as text is the same message
    expect(b.map((m) => m.seq)).toEqual([1, 2, 3, 4]);
  });

  it('optimistic send: the POST answer replaces the pending one, a later poll adds no duplicate', () => {
    let s = received(EMPTY, [msg(1, 'agency')], 'customer');
    s = addPending(s, 'p1', 'hello', new Date());
    expect(s.pending[0]!.baseSeq).toBe(1);
    s = confirmSent(s, 'p1', msg(2, 'customer'));
    expect(s.pending).toEqual([]);
    s = received(s, [msg(2, 'customer')], 'customer');
    expect(s.msgs.map((m) => m.seq)).toEqual([1, 2]);
  });

  it('a poll that brings my messages first replaces the pending ones in order', () => {
    let s = received(EMPTY, [msg(1, 'agency')], 'customer');
    s = addPending(s, 'p1', 'one', new Date());
    s = addPending(s, 'p2', 'two', new Date());
    s = received(s, [msg(2, 'customer')], 'customer');
    expect(s.pending.map((p) => p.key)).toEqual(['p2']);
    s = confirmSent(s, 'p1', msg(2, 'customer')); // p1's POST answers late: nothing new
    expect(s.pending.map((p) => p.key)).toEqual(['p2']);
    s = received(s, [msg(3, 'agency'), msg(4, 'customer')], 'customer');
    expect(s.pending).toEqual([]);
    expect(buildRows(s, 'customer', new Date('2026-12-13T18:00:00Z'), 'en', words).filter((r) => r.kind === 'msg')).toHaveLength(4);
  });

  it('a message I sent before the pending one never takes its place', () => {
    let s = received(EMPTY, [msg(5, 'customer')], 'customer');
    s = addPending(s, 'p1', 'new', new Date());
    s = received(s, [msg(5, 'customer')], 'customer');
    expect(s.pending).toHaveLength(1);
  });

  it('a failed send keeps its reason, is never matched by a poll, and retries from the current end', () => {
    let s = failSent(addPending(EMPTY, 'p1', 'hi', new Date()), 'p1', 'tooFast');
    expect(s.pending[0]).toMatchObject({ state: 'failed', error: 'tooFast' });
    s = received(s, [msg(1, 'customer')], 'customer');
    expect(s.pending).toHaveLength(1);
    s = retrySent(s, 'p1');
    expect(s.pending[0]).toMatchObject({ state: 'sending', baseSeq: 1 });
  });
});

describe('chat thread: rows, day separators and time labels', () => {
  const now = new Date('2026-12-13T18:00:00Z'); // Sun 13 Dec, 8 PM in Cairo
  it('oldest first, a day separator above each day, the time under the last of a group', () => {
    let s = received(EMPTY, [
      msg(1, 'agency', '2026-12-11T08:00:00Z'),
      msg(2, 'agency', '2026-12-12T17:30:00Z'),
      msg(3, 'customer', '2026-12-13T17:30:00Z'),
      msg(4, 'customer', '2026-12-13T17:32:00Z'),
      msg(5, 'agency', '2026-12-13T17:33:00Z'),
    ], 'customer');
    s = addPending(s, 'p1', 'on its way', now);
    const flat = buildRows(s, 'customer', now, 'en', words).map((r) => (r.kind === 'day' ? `[${r.label}]` : `${r.mine ? '>' : '<'}${r.body}${r.time ? ` ${r.time}` : ''}${r.state !== 'sent' ? ` (${r.state})` : ''}`));
    expect(flat).toEqual(['[Fri 11 Dec]', '<m1 10:00 AM', '[Yesterday]', '<m2 7:30 PM', '[Today]', '>m3', '>m4 7:32 PM', '<m5 7:33 PM', '>on its way (sending)']);
    const gap = buildRows(received(EMPTY, [msg(1, 'agency', '2026-12-13T10:00:00Z'), msg(2, 'agency', '2026-12-13T10:06:00Z')], 'customer'), 'customer', now, 'en', words);
    expect(gap.filter((r) => r.kind === 'msg' && r.time)).toHaveLength(2); // a group breaks after 5 minutes
  });

  it('EN and AR words, western digits, the Cairo calendar', () => {
    expect(dayTitle(new Date('2026-12-13T09:00:00Z'), now, 'ar', wordsAr)).toBe('النهارده');
    expect(dayTitle(new Date('2026-12-12T09:00:00Z'), now, 'ar', wordsAr)).toBe('امبارح');
    expect(dayTitle(new Date('2026-12-11T09:00:00Z'), now, 'ar', wordsAr)).toBe('الجمعة 11 ديسمبر');
    expect(dayTitle(new Date('2026-12-11T09:00:00Z'), now, 'en', words)).toBe('Fri 11 Dec');
    expect(dayTitle(new Date('2026-12-12T22:30:00Z'), now, 'en', words)).toBe('Today'); // already the 13th in Cairo
    expect(timeLabel(new Date('2026-12-13T17:30:00Z'))).toBe('7:30 PM');
    expect(timeLabel(new Date('2026-12-13T22:05:00Z'))).toBe('12:05 AM');
    expect(timeLabel(new Date('2026-07-10T05:00:00Z'))).toBe('8:00 AM'); // summer +03:00
    expect(listTime(new Date('2026-12-13T17:30:00Z'), now, 'ar', wordsAr)).toBe('7:30 PM');
    expect(listTime(new Date('2026-12-12T17:30:00Z'), now, 'ar', wordsAr)).toBe('امبارح');
    for (const s of [dayTitle(new Date('2026-12-01T09:00:00Z'), now, 'ar', wordsAr), timeLabel(new Date())]) expect(s).not.toMatch(/[٠-٩]/);
  });
});

describe('chat thread: send errors', () => {
  it('error code -> message: 429 TOO_FAST, unverified phone, anything else', () => {
    expect(sendError(apiErr(429, 'TOO_FAST'))).toBe('tooFast');
    expect(sendError(apiErr(429, 'THROTTLED'))).toBe('tooFast');
    expect(sendError(apiErr(403, 'PHONE_NOT_VERIFIED'))).toBe('verify');
    expect(sendError(apiErr(0, 'NETWORK'))).toBe('failed');
    expect(sendError(apiErr(422, 'EMPTY_MESSAGE'))).toBe('failed');
    expect(sendError(new Error('x'))).toBe('failed');
    const t = { tooFast: "You're sending too fast. Wait a moment.", failed: "Couldn't send. Tap to retry." };
    expect(sendErrorText('tooFast', t)).toBe(t.tooFast);
    expect(sendErrorText('failed', t)).toBe(t.failed);
    expect(sendErrorText('verify', t)).toBe(t.failed);
  });
});

describe('chat thread: polling', () => {
  const fake = () => {
    let ticks = 0, made = 0, cleared = 0, live: (() => void) | null = null;
    const p = createPoller(() => { ticks++; }, 5000, {
      setInterval: (f, ms) => { expect(ms).toBe(5000); made++; live = f; return made; },
      clearInterval: () => { cleared++; live = null; },
    });
    return { p, fire: () => live?.(), get: () => ({ ticks, made, cleared, running: p.running }) };
  };
  it('starts with a tick, never twice, stops clean', () => {
    const f = fake();
    f.p.set(true); f.p.set(true);
    expect(f.get()).toMatchObject({ ticks: 1, made: 1 });
    f.fire(); f.fire();
    expect(f.get().ticks).toBe(3);
    f.p.set(false); f.p.set(false);
    expect(f.get()).toMatchObject({ cleared: 1, running: false });
  });
  it('runs only while document.visibilityState is visible; closing the thread stops it', () => {
    const f = fake();
    const listeners = new Set<() => void>();
    const doc = { visibilityState: 'hidden', addEventListener: (_: 'visibilitychange', h: () => void) => listeners.add(h), removeEventListener: (_: 'visibilitychange', h: () => void) => listeners.delete(h) };
    const stop = pollWhileVisible(doc, f.p);
    expect(f.get().running).toBe(false); // opened in a background tab: no poll
    doc.visibilityState = 'visible'; listeners.forEach((h) => h());
    expect(f.get()).toMatchObject({ running: true, ticks: 1 });
    doc.visibilityState = 'hidden'; listeners.forEach((h) => h());
    expect(f.get()).toMatchObject({ running: false, cleared: 1 });
    doc.visibilityState = 'visible'; listeners.forEach((h) => h());
    expect(f.get()).toMatchObject({ running: true, ticks: 2, made: 2 });
    stop();
    expect(f.get().running).toBe(false);
    expect(listeners.size).toBe(0);
  });
});
