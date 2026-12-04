// Row 16 (W62): the chat thread's rules, ported from the app (b43-chatapp lib/chat/thread.ts), no React here so Vitest
// runs them. One thread = the server's messages (ascending, unique by seq) plus the ones this browser is still sending.
// A sent message's own server copy replaces it (by the POST answer, or by order when a poll brings it first).
import { ApiError } from '@/lib/api/client';

export type Side = 'customer' | 'agency';
export type Lang = 'en' | 'ar';
export type ChatMsg = { id: string; seq: number; sender: Side; body: string; masked: boolean; createdAt: string };
export type SendError = 'tooFast' | 'verify' | 'failed';
export type Pending = { key: string; body: string; createdAt: string; baseSeq: number; state: 'sending' | 'failed'; error?: SendError };
export type ThreadState = { msgs: ChatMsg[]; pending: Pending[]; claimed: number[] };

export const EMPTY: ThreadState = { msgs: [], pending: [], claimed: [] };

const asMsg = (m: ChatMsg): ChatMsg => ({ ...m, seq: Number(m.seq), createdAt: String(m.createdAt) });

/** Old and new together, one per seq (the newer copy wins), ascending. */
export function mergeMsgs(old: ChatMsg[], incoming: ChatMsg[]): ChatMsg[] {
  if (!incoming.length) return old;
  const bySeq = new Map<number, ChatMsg>();
  for (const m of old) bySeq.set(m.seq, m);
  for (const m of incoming) bySeq.set(Number(m.seq), asMsg(m));
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export const lastSeq = (s: ThreadState) => (s.msgs.length ? s.msgs[s.msgs.length - 1]!.seq : 0);
export const firstSeq = (s: ThreadState) => (s.msgs.length ? s.msgs[0]!.seq : 0);

/** A poll brought my own messages before their POST answered: they take the place of the oldest sending ones, in order. */
function settle(s: ThreadState, me: Side): ThreadState {
  if (!s.pending.some((p) => p.state === 'sending')) return s;
  const claimed = new Set(s.claimed);
  const mine = s.msgs.filter((m) => m.sender === me && !claimed.has(m.seq));
  const keep: Pending[] = [];
  for (const p of s.pending) {
    if (p.state !== 'sending') { keep.push(p); continue; }
    const i = mine.findIndex((m) => m.seq > p.baseSeq);
    if (i < 0) { keep.push(p); continue; }
    claimed.add(mine[i]!.seq);
    mine.splice(i, 1);
  }
  return keep.length === s.pending.length ? s : { ...s, pending: keep, claimed: [...claimed] };
}

export const received = (s: ThreadState, items: ChatMsg[], me: Side): ThreadState => settle({ ...s, msgs: mergeMsgs(s.msgs, items) }, me);
export const addPending = (s: ThreadState, key: string, body: string, now: Date): ThreadState =>
  ({ ...s, pending: [...s.pending, { key, body, createdAt: now.toISOString(), baseSeq: lastSeq(s), state: 'sending' }] });
/** The POST answered with the stored message. A pending a poll already replaced is simply gone. */
export const confirmSent = (s: ThreadState, key: string, msg: ChatMsg): ThreadState => ({
  msgs: mergeMsgs(s.msgs, [msg]),
  pending: s.pending.filter((p) => p.key !== key),
  claimed: s.claimed.includes(Number(msg.seq)) ? s.claimed : [...s.claimed, Number(msg.seq)],
});
export const failSent = (s: ThreadState, key: string, error: SendError): ThreadState =>
  ({ ...s, pending: s.pending.map((p) => (p.key === key ? { ...p, state: 'failed', error } : p)) });
export const retrySent = (s: ThreadState, key: string): ThreadState =>
  ({ ...s, pending: s.pending.map((p) => (p.key === key ? { ...p, state: 'sending', error: undefined, baseSeq: lastSeq(s) } : p)) });

/** What a refused send says: 429 TOO_FAST, an unverified phone (the verify screen takes over), anything else. */
export function sendError(e: unknown): SendError {
  if (!(e instanceof ApiError)) return 'failed';
  if (e.code === 'TOO_FAST' || e.status === 429) return 'tooFast';
  if (e.code === 'PHONE_NOT_VERIFIED') return 'verify';
  return 'failed';
}
export const sendErrorText = (k: SendError, t: { tooFast: string; failed: string }) => (k === 'tooFast' ? t.tooFast : t.failed);

// ---------- what the thread shows (Cairo calendar, western digits in both languages) ----------
const cairoDay = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(at);
const dayBefore = (day: string) => new Date(Date.parse(day + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const TIME = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hour12: true });
/** "7:30 PM" in Cairo time: 12-hour, AM/PM in Arabic too (the house rule). */
export const timeLabel = (at: Date) => TIME.format(at).replace(/\s/g, ' ');
/** "Today", "Yesterday" or "Sat 13 Dec" ("السبت 13 ديسمبر"). */
export function dayTitle(at: Date, now: Date, lang: Lang, words: { today: string; yesterday: string }) {
  const day = cairoDay(at), today = cairoDay(now);
  if (day === today) return words.today;
  if (day === dayBefore(today)) return words.yesterday;
  return at.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' }).replace(/[,،]/, '');
}
/** A chat list row's time: today the time, older the day. */
export const listTime = (at: Date, now: Date, lang: Lang, words: { today: string; yesterday: string }) =>
  cairoDay(at) === cairoDay(now) ? timeLabel(at) : dayTitle(at, now, lang, words);

export type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; mine: boolean; body: string; masked: boolean; time: string | null; state: 'sent' | 'sending' | 'failed'; error?: SendError };

const GROUP_MS = 5 * 60 * 1000;
/** Messages and day separators, oldest first. The time shows under the last message of a group (same sender, within
 *  5 minutes, same day); a day separator sits above each day's first message. */
export function buildRows(s: ThreadState, me: Side, now: Date, lang: Lang, words: { today: string; yesterday: string }): Row[] {
  const items = [
    ...s.msgs.map((m) => ({ key: `m${m.seq}`, mine: m.sender === me, body: m.body, masked: !!m.masked, at: new Date(m.createdAt), state: 'sent' as const, error: undefined as SendError | undefined })),
    ...s.pending.map((p) => ({ key: p.key, mine: true, body: p.body, masked: false, at: new Date(p.createdAt), state: p.state, error: p.error })),
  ];
  const out: Row[] = [];
  for (let i = 0; i < items.length; i++) {
    const m = items[i]!, prev = items[i - 1], next = items[i + 1];
    const day = cairoDay(m.at);
    if (!prev || cairoDay(prev.at) !== day) out.push({ kind: 'day', key: `d${day}`, label: dayTitle(m.at, now, lang, words) });
    const ends = !next || next.mine !== m.mine || cairoDay(next.at) !== day || next.at.getTime() - m.at.getTime() > GROUP_MS;
    out.push({ kind: 'msg', key: m.key, mine: m.mine, body: m.body, masked: m.masked, time: ends && m.state === 'sent' ? timeLabel(m.at) : null, state: m.state, error: m.error });
  }
  return out;
}

// ---------- polling: every 5 s while the thread is open and the tab is visible ----------
type Timers = { setInterval: (f: () => void, ms: number) => unknown; clearInterval: (id: unknown) => void };
/** `set(true)` starts (one tick at once: coming back shows what arrived), `set(false)` stops. */
export function createPoller(tick: () => void, ms = 5000, timers: Timers = { setInterval: (f, n) => setInterval(f, n), clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>) }) {
  let id: unknown = null;
  return {
    set(on: boolean) {
      if (on && id === null) { tick(); id = timers.setInterval(tick, ms); }
      else if (!on && id !== null) { timers.clearInterval(id); id = null; }
    },
    get running() { return id !== null; },
  };
}
type Doc = { visibilityState: string; addEventListener: (t: 'visibilitychange', f: () => void) => void; removeEventListener: (t: 'visibilitychange', f: () => void) => void };
/** Runs the poller only while `doc` is visible; the returned function stops it and the listener. */
export function pollWhileVisible(doc: Doc, poller: { set: (on: boolean) => void }) {
  const apply = () => poller.set(doc.visibilityState === 'visible');
  apply();
  doc.addEventListener('visibilitychange', apply);
  return () => { doc.removeEventListener('visibilitychange', apply); poller.set(false); };
}
