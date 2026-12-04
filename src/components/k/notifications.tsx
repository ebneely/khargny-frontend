'use client';
// Account > Notifications (rows 18 + 20). The website has no web push: a row with the unread count, the list as a sheet
// (newest first, 20 a page, more as you scroll), and Settings as a sheet over it with one switch per notification type.
// Opening the list marks nothing read; tapping an item marks that one read and opens its target when it has one.
import { useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { fill } from '@5argny/core/copy';
import { phoneRequest, useMe } from '@/lib/trips/api';
import { Btn, Group, Tag } from './bits';
import { L } from './icons';
import { useK, haptic } from './KProvider';
import { notificationTarget, notificationTime, prefGroups, savePref, type NotificationPage, type NotificationPrefs } from './notifications-rules';

const PAGE = 20;
const listKey = (token: string | null | undefined) => ['account', 'notifications', 'list', token ?? null];
const unreadKey = (token: string | null | undefined) => ['account', 'notifications', 'unread', token ?? null];
const prefsKey = (token: string | null | undefined) => ['account', 'notifications', 'prefs', token ?? null];
const fetchPage = (skip: number, limit = PAGE) => phoneRequest<NotificationPage>('GET', `/me/notifications?skip=${skip}&limit=${limit}`);

/** The row in Account, signed-in only; the pill shows only when something is unread. */
export function NotificationsRow() {
  const { c, openSheet } = useK();
  const n = c.notifications;
  const me = useMe();
  const signed = Boolean(me.token && me.data);
  const unread = useQuery({ queryKey: unreadKey(me.token), enabled: signed, retry: false, staleTime: 30_000, queryFn: () => fetchPage(0, 1).then((p) => p.unread) });
  if (!signed) return null;
  const count = unread.data ?? 0;
  return <button type="button" className="row press" style={{ width: '100%', textAlign: 'start' }} data-act="notifications-open" onClick={() => openSheet(n.title, <NotificationsSheet />)}>
    <L n="bell" /><span className="grow"><b>{n.title}</b></span>
    {count > 0 ? <span data-unread={count} aria-label={fill(n.unread, { n: String(count) })}><Tag label={count > 99 ? '99+' : count} tone="accent" /></span> : null}
    <L n="chevron-right" />
  </button>;
}

function NotificationsSheet() {
  const { c, lang, openSheet, dismissAll, go } = useK();
  const n = c.notifications;
  const me = useMe();
  const qc = useQueryClient();
  const key = listKey(me.token);
  const [now] = useState(() => new Date());
  const list = useInfiniteQuery({
    queryKey: key,
    enabled: Boolean(me.token),
    retry: false,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    getNextPageParam: (last) => (last.items.length < last.limit ? undefined : last.skip + last.items.length),
  });
  const more = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isFetchNextPageError } = list;
  useEffect(() => {
    const el = more.current; if (!el || !hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) void fetchNextPage(); }, { rootMargin: '0px 0px 240px 0px' });
    io.observe(el); return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const open = (id: string, url: string | null, wasRead: boolean) => {
    haptic();
    if (!wasRead) {
      const readAt = new Date().toISOString();
      // shown read at once; the count drops with it. A failed POST leaves it unread on the next load.
      qc.setQueryData<InfiniteData<NotificationPage>>(key, (d) => d && { ...d, pages: d.pages.map((p) => ({ ...p, unread: Math.max(0, p.unread - 1), items: p.items.map((x) => (x.id === id ? { ...x, readAt } : x)) })) });
      qc.setQueryData<number>(unreadKey(me.token), (u) => Math.max(0, (u ?? 1) - 1));
      void phoneRequest('POST', `/me/notifications/${encodeURIComponent(id)}/read`).catch(() => qc.invalidateQueries({ queryKey: ['account', 'notifications'] }));
    }
    const href = notificationTarget(url, lang);
    if (href) dismissAll(() => go(href));
  };

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  return <div data-sheet="notifications" style={{ padding: '0 0 16px' }}>
    <div className="page-pad" style={{ display: 'flex', justifyContent: 'flex-end', margin: '0 0 8px' }}>
      <Btn label={n.settings} kind="secondary" act="notifications-settings" onClick={() => openSheet(n.settingsTitle, <SettingsSheet />)} />
    </div>
    {list.isPending ? <Group title={n.title}><div className="row sk" aria-busy="true"><span className="grow">{n.title}</span></div></Group>
      : list.isError ? <Group title={n.title}><div className="row" role="alert"><span className="grow t-small">{n.loadFailed}</span><Btn label={n.retry} kind="secondary" act="notifications-retry" onClick={() => void list.refetch()} /></div></Group>
      : !items.length ? <section className="group" data-empty="notifications"><p className="t-small" style={{ margin: 0, textAlign: 'center', padding: '12px 0' }}>{n.empty}</p></section>
      : <section className="group" aria-label={n.title}>
        {items.map((x) => <button key={x.id} type="button" className="row press" data-act="notification" data-id={x.id} data-read={x.readAt ? '1' : '0'} onClick={() => open(x.id, x.url, Boolean(x.readAt))}
          style={{ width: '100%', textAlign: 'start', alignItems: 'flex-start', padding: '8px 0' }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, marginTop: 7, borderRadius: 999, flex: 'none', background: 'var(--accent)', opacity: x.readAt ? 0 : 1 }} />
          <span className="grow" style={{ minWidth: 0 }}>
            <span dir="auto" style={{ display: 'block', fontWeight: x.readAt ? 500 : 800 }}>{x.title}</span>
            {x.body ? <span dir="auto" className="t-small" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{x.body}</span> : null}
            <When iso={x.createdAt} now={now} />
          </span>
        </button>)}
        {isFetchNextPageError ? <div className="row" role="alert"><span className="grow t-small">{n.moreFailed}</span><Btn label={n.retry} kind="secondary" act="notifications-more" onClick={() => void fetchNextPage()} /></div> : null}
        {hasNextPage ? <div ref={more} className="row sk" aria-busy={isFetchingNextPage} data-more="notifications"><span className="grow">{n.title}</span></div> : null}
      </section>}
  </div>;
}

/** "Today · 7:30 PM": the time is its own left-to-right run, so Arabic never shows it as "PM 7:30". */
function When({ iso, now }: { iso: string; now: Date }) {
  const { c, lang } = useK();
  const label = notificationTime(iso, now, lang, c.notifications), cut = label.lastIndexOf(' · ');
  return <span className="t-micro" data-when={label} style={{ display: 'block', marginTop: 2 }}>{label.slice(0, cut)} · <bdi dir="ltr">{label.slice(cut + 3)}</bdi></span>;
}

/** Per-type switches from notification-prefs, grouped by audience. Each change is sent at once; a failure puts the switch back. */
function SettingsSheet() {
  const { c, toast } = useK();
  const n = c.notifications;
  const me = useMe();
  const qc = useQueryClient();
  const key = prefsKey(me.token);
  const prefs = useQuery({ queryKey: key, enabled: Boolean(me.token), retry: false, queryFn: () => phoneRequest<NotificationPrefs>('GET', '/me/notification-prefs') });
  const flip = async (typeKey: string, on: boolean) => {
    haptic();
    const ok = await savePref(qc, key, typeKey, on, (body) => phoneRequest<NotificationPrefs>('PUT', '/me/notification-prefs', body));
    if (!ok) toast(n.saveFailed);
  };
  if (prefs.isPending) return <Group title={n.settingsTitle}><div className="row sk" aria-busy="true"><span className="grow">{n.settingsTitle}</span></div></Group>;
  if (prefs.isError) return <Group title={n.settingsTitle}><div className="row" role="alert"><span className="grow t-small">{n.loadFailed}</span><Btn label={n.retry} kind="secondary" onClick={() => void prefs.refetch()} /></div></Group>;
  return <div data-sheet="notification-settings" style={{ paddingBottom: 16 }}>
    {prefGroups(prefs.data).map((g) => <Group key={g.audience} title={n.audiences[g.audience]}>
      {g.keys.map((k) => <div key={k} className="row"><span className="grow" id={`np-${k}`}>{n.types[k]}</span>
        <button type="button" className="switch press" role="switch" aria-checked={prefs.data[k]} aria-labelledby={`np-${k}`} data-act="notification-pref" data-key={k} onClick={() => void flip(k, !prefs.data[k])}><i /></button></div>)}
    </Group>)}
  </div>;
}
