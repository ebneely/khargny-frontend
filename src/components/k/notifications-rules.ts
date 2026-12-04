// Notifications (rows 18 + 20): the plain rules behind Account > Notifications, kept out of the client component so Vitest runs them as they are.
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { langPrefix } from '@5argny/core/rules/locale';

export type NotificationItem = { id: string; typeKey: string; audience: string; title: string | null; body: string | null; url: string | null; readAt: string | null; createdAt: string };
export type NotificationPage = { items: NotificationItem[]; unread: number; skip: number; limit: number };
export type NotificationPrefs = Record<string, boolean>;

/** The type catalogue as the 0073 migration seeds it: key -> audience. A key the server sends that is not here has no label and is not shown. */
export const NOTIFICATION_TYPES = {
  booking_confirmed: 'customer',
  booking_new: 'agency',
  booking_cancelled: 'agency',
  chat_message: 'agency',
  application_decided: 'applicant',
  event_decided: 'place_manager',
  kyc_decided: 'agency',
} as const;
export type NotificationType = keyof typeof NOTIFICATION_TYPES;
export const AUDIENCES = ['customer', 'agency', 'applicant', 'place_manager'] as const;
export type Audience = (typeof AUDIENCES)[number];

/** The switches, grouped by audience in a fixed order; only keys the server sent and the catalogue knows. */
export function prefGroups(prefs: NotificationPrefs): { audience: Audience; keys: NotificationType[] }[] {
  const known = Object.keys(prefs).filter((k): k is NotificationType => k in NOTIFICATION_TYPES);
  return AUDIENCES.map((audience) => ({ audience, keys: known.filter((k) => NOTIFICATION_TYPES[k] === audience) })).filter((g) => g.keys.length);
}

const dayKey = (d: Date, timeZone?: string) => {
  const [y, m, day] = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).split('-').map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
};
// ICU puts a narrow no-break space before AM/PM; one plain space reads the same and compares cleanly
const clean = (s: string) => s.replace(/[  ]/g, ' ').replace(/،/g, '');

/**
 * "Today · 7:30 PM", "Yesterday · 9:05 AM", "Sat 13 Dec · 7:00 AM". English AM/PM and Western digits in Arabic too;
 * Arabic gets its own words for today, yesterday, the weekday and the month.
 */
export function notificationTime(iso: string, now: Date, lang: 'en' | 'ar', words: { today: string; yesterday: string }, timeZone?: string) {
  const at = new Date(iso);
  const time = clean(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(at));
  const diff = dayKey(now, timeZone) - dayKey(at, timeZone);
  const day = diff === 0 ? words.today : diff === 1 ? words.yesterday
    : clean(new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).format(at));
  return `${day} · ${time}`;
}

/**
 * Where tapping an item goes (the backend's outboxUrl): a booking -> that booking in My trips (W52), a chat -> its thread in
 * the Marketplace Chat tab (W62), a coupon -> its page (W66), a place -> its page; anything else stays put (null).
 */
export function notificationTarget(url: string | null, lang: 'en' | 'ar'): string | null {
  if (!url) return null;
  const pre = langPrefix(lang);
  const booking = /^\/trips\/booking\/([^/?#]+)(?:\/chat)?\/?$/.exec(url); // "/chat": older chat_message items (before W45)
  if (booking) return `${pre}/account/trips/?booking=${encodeURIComponent(booking[1])}`;
  const chat = /^\/chats\/([^/?#]+)\/?$/.exec(url);
  if (chat) return `${pre}/marketplace/?tab=chat&chat=${encodeURIComponent(chat[1])}`;
  const coupon = /^\/account\/coupons\/([^/?#]+)\/?$/.exec(url);
  if (coupon) return `${pre}/account/coupons/${encodeURIComponent(coupon[1])}/`;
  const place = /^\/explorer\/([^/?#]+)\/([^/?#]+)\/?$/.exec(url);
  if (place) return `${langPrefix(lang)}/explorer/${place[1]}/${place[2]}/`;
  return null;
}

/**
 * One switch: shows the new value at once, PUTs it, and on an error puts back only that key's old value
 * (another switch changed meanwhile keeps its own value). Returns whether the server took it.
 */
export async function savePref(qc: QueryClient, key: QueryKey, typeKey: string, on: boolean, put: (body: NotificationPrefs) => Promise<NotificationPrefs>) {
  const before = qc.getQueryData<NotificationPrefs>(key)?.[typeKey];
  await qc.cancelQueries({ queryKey: key });
  qc.setQueryData<NotificationPrefs>(key, (cur) => ({ ...cur, [typeKey]: on }));
  try {
    const after = await put({ [typeKey]: on });
    qc.setQueryData<NotificationPrefs>(key, (cur) => ({ ...cur, [typeKey]: after[typeKey] ?? on }));
    return true;
  } catch {
    qc.setQueryData<NotificationPrefs>(key, (cur) => {
      const next = { ...cur };
      if (before === undefined) delete next[typeKey]; else next[typeKey] = before;
      return next;
    });
    return false;
  }
}
