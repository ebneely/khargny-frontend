'use client';
// Row 19 (W66): Account > Coupons on the website, the app's screen (W63) in the site's own pieces: a row under Saved, a sheet with
// Active / Used / Expired (the house Seg) and ticket cards (CSS mask notches on the perforation, the stub in the brand accent at
// inline-start, the value turned -90 deg). A tap opens the coupon: its rotating QR (220 px) and C-XXXX-XXXX code, refreshed just
// after `refreshAt` and when the tab comes back. Press and the stub tear are transform/opacity only.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fill } from '@5argny/core/copy';
import { apiRequest, ApiError } from '@/lib/api/client';
import { qrSvg } from '@/lib/khargny-qr';
import { useMe } from '@/lib/trips/api';
import { couponCapLine, couponStub, couponTitle, couponUntilLine, couponWhere, proofRefreshIn, type Coupon, type CouponDetail, type CouponStatus } from '@/lib/coupons';
import { Btn, Seg } from './bits';
import { L } from './icons';
import { useK } from './KProvider';
import { Shell } from './Shell';
import { AccountGroup } from './account';

const mine = <T,>(token: string, path: string) => apiRequest<T>('GET', `/v1/me/coupons${path}`, { headers: { Authorization: `Bearer ${token}` } });

/** Under ["account"], so sign-out and sign-in clear them. Active soonest-ending first; Used/Expired newest first (the server's order). */
const useMyCoupons = (token: string | null | undefined, status: CouponStatus) =>
  useQuery({ queryKey: ['account', 'coupons', token ?? null, status], enabled: Boolean(token), retry: false, staleTime: 30_000, queryFn: () => mine<Coupon[]>(token!, `?status=${status}`) });
/** One coupon with its proof; a new proof just after `refreshAt` and whenever the tab is shown again (the QR and code change every 60 s). */
const useMyCoupon = (token: string | null | undefined, id: string) =>
  useQuery({
    queryKey: ['account', 'coupon', token ?? null, id], enabled: Boolean(token && id), retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: 'always',
    queryFn: () => mine<CouponDetail>(token!, `/${encodeURIComponent(id)}`),
    refetchInterval: (q) => (q.state.data?.proof ? proofRefreshIn(q.state.data.proof.refreshAt) : false),
  });

type Words = ReturnType<typeof useK>['c']['coupons'];
type TicketData = { stub: { big: string; small: string }; title: string; where: string; cap: string | null; until: string };
const ticketData = (x: Coupon, lang: 'en' | 'ar', w: Words): TicketData =>
  ({ stub: couponStub(x, w), title: couponTitle(x, lang), where: couponWhere(x, lang, w), cap: couponCapLine(x, w), until: couponUntilLine(x.validUntil, lang, w) });

/** One ticket. `dim`: used or expired (55%, grey stub; `strike` crosses the value). `torn`: the stub tears off. */
function Ticket({ t, dim, strike, torn, onOpen }: { t: TicketData; dim?: boolean; strike?: boolean; torn?: boolean; onOpen?: () => void }) {
  const cls = `ticket${onOpen ? ' press' : ''}${dim ? ' dim' : ''}${strike ? ' strike' : ''}${torn ? ' torn' : ''}`;
  const inner = <>
    <span className="ticket-stub" aria-hidden="true"><span className="ticket-val"><b dir="ltr" className={t.stub.big.length > 4 ? 'long' : ''}>{t.stub.big}</b>{t.stub.small ? <small>{t.stub.small}</small> : null}</span></span>
    <span className="ticket-body">
      <b dir="auto">{t.title}</b>
      <span dir="auto">{t.where}</span>
      {t.cap ? <span>{t.cap}</span> : null}
      <span className="ticket-until">{t.until}</span>
    </span>
  </>;
  const label = `${t.stub.big} ${t.stub.small}, ${t.title}, ${t.where}`;
  return onOpen
    ? <button type="button" className={cls} aria-label={label} data-act="coupon-open" onClick={onOpen}>{inner}</button>
    : <div className={cls} role="group" aria-label={label}>{inner}</div>;
}

/** The faded outline the empty list shows: the ticket shape, dashed. */
function TicketOutline() {
  const W = 340, H = 112, x = 88, r = 18, n = 10;
  const d = `M${r},1H${x - n}A${n} ${n} 0 0 0 ${x + n},1H${W - r}Q${W - 1},1 ${W - 1},${r}V${H - r}Q${W - 1},${H - 1} ${W - r},${H - 1}H${x + n}A${n} ${n} 0 0 0 ${x - n},${H - 1}H${r}Q1,${H - 1} 1,${H - r}V${r}Q1,1 ${r},1Z`;
  return <svg className="ticket-outline" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
    <path d={d} fill="none" strokeWidth="1.5" strokeDasharray="6 5" />
    <path d={`M${x} ${n + 6}V${H - n - 6}`} strokeWidth="1.5" strokeDasharray="4 5" />
  </svg>;
}

/** Account > Coupons: signed in only (guests have no coupons). */
export function CouponsRow() {
  const { c, openSheet } = useK();
  const me = useMe();
  if (!me.token || !me.data) return null;
  return <button type="button" className="row press" style={{ width: '100%', textAlign: 'start' }} data-act="coupons-open" onClick={() => openSheet(c.coupons.title, <CouponsList />)}>
    <L n="ticket" /><span className="grow"><b>{c.coupons.title}</b><br /><span className="t-small">{c.coupons.sub}</span></span><L n="chevron-right" />
  </button>;
}

const errorText = (e: unknown, w: Words, fallback: string) => (e instanceof ApiError && w.errors[e.code]) || fallback;

function CouponsList() {
  const { c, lang, openSheet } = useK();
  const w = c.coupons;
  const me = useMe();
  const [status, setStatus] = useState<CouponStatus>('active');
  const list = useMyCoupons(me.token, status);
  const rows = useMemo(() => (list.data ?? []).map((x) => ({ id: x.id, t: ticketData(x, lang, w) })), [list.data, lang, w]);
  return <div className="coupons" data-status={status}>
    <CouponsCss />
    <Seg opts={[['active', w.tabs.active], ['used', w.tabs.used], ['expired', w.tabs.expired]]} val={status} onPick={setStatus} />
    {list.isPending ? <div className="coupon-list" aria-busy="true">{[0, 1].map((k) => <div key={k} className="ticket-sk" />)}</div>
      : list.isError ? <div className="row" role="alert"><span className="grow t-small">{errorText(list.error, w, c.account.loadFailed)}</span><Btn label={c.account.retry} kind="secondary" onClick={() => void list.refetch()} /></div>
      : rows.length ? <div className="coupon-list">{rows.map(({ id, t }) => <Ticket key={id} t={t} dim={status !== 'active'} strike={status === 'expired'} onOpen={status === 'active' ? () => openSheet(w.title, <CouponBody id={id} />) : undefined} />)}</div>
      : <div className="coupon-empty"><TicketOutline /><p className="t-small">{w.empty}</p></div>}
  </div>;
}

/** /account/coupons/:id (the `coupon_received` push opens it): the coupon as a page; a guest gets the sign-in group first. */
export function CouponPage({ id }: { id: string }) {
  const { c } = useK();
  const me = useMe();
  return <Shell cur="profile">
    <h1 className="t-display page-pad" style={{ margin: '4px 0 12px' }}>{c.coupons.title}</h1>
    {me.token === undefined ? null : me.token && me.data ? <CouponBody id={id} /> : <AccountGroup />}
  </Shell>;
}

/** One coupon: the ticket, its rotating QR and code. Used while open (the cashier just redeemed it): the stub tears. */
export function CouponBody({ id }: { id: string }) {
  const { c, lang } = useK();
  const w = c.coupons;
  const me = useMe();
  const q = useMyCoupon(me.token, id);
  const qc = useQueryClient();
  const [torn, setTorn] = useState(false);
  const seen = useRef<{ state: string; usesLeft: number } | null>(null);
  const data = q.data;
  useEffect(() => {
    if (!data) return;
    const before = seen.current;
    seen.current = { state: data.state, usesLeft: data.usesLeft };
    if (!before || (before.state === data.state && before.usesLeft === data.usesLeft)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the tear answers a server change seen by the poll, once
    if (before.state === 'active' && data.state !== 'active') setTorn(true);
    void qc.invalidateQueries({ queryKey: ['account', 'coupons'] });
  }, [data, qc]);
  const t = useMemo(() => (data ? ticketData(data, lang, w) : null), [data, lang, w]);
  const qr = data?.proof?.qr;
  const svg = useMemo(() => (qr ? qrSvg(qr) : ''), [qr]);

  if (!data || !t) return <div className="coupon-sheet"><CouponsCss />
    {q.isError ? <>
      <p className="t-small" role="alert">{errorText(q.error, w, c.account.loadFailed)}</p>
      {q.error instanceof ApiError && q.error.code === 'COUPON_NOT_FOUND' ? null : <Btn label={c.account.retry} kind="secondary" onClick={() => void q.refetch()} />}
    </> : <><div className="ticket-sk" /><div className="ticket-sk" style={{ width: 220, height: 220, borderRadius: 16 }} aria-busy="true" /></>}
  </div>;
  const used = data.state !== 'active';
  return <div className="coupon-sheet"><CouponsCss />
    <Ticket t={t} dim={used && !torn} strike={data.state === 'expired'} torn={torn} />
    {data.proof ? <>
      <span role="img" aria-label={w.qrLabel} data-qr={data.proof.qr} className="coupon-qr" dangerouslySetInnerHTML={{ __html: svg }} />
      <b dir="ltr" data-code aria-live="polite" className="coupon-code">{data.proof.code}</b>
      <p className="coupon-cashier">{w.showCashier}</p>
      {data.usesLeft > 1 ? <p className="t-small">{fill(w.usesLeft, { n: String(data.usesLeft) })}</p> : null}
    </> : <p className="coupon-cashier" aria-live="polite">{data.state === 'expired' ? w.stateExpired : w.stateUsed}</p>}
  </div>;
}

// The ticket per the W63 spec: 112 high, radius 18, stub 88, notches r 10 cut by a mask on the perforation (no clip-path, no
// overlay circles), a hairline instead of a shadow (a mask would clip one). Stub ink: the app's choice, dark ink on the accent
// (4.5:1 light, 6.7:1 dark; white on the accent is only 3.7:1).
const css = `
.coupons{display:grid;gap:14px;padding:4px 16px 24px}
.coupons .seg{justify-self:start}
.coupon-list{display:grid;gap:12px}
.ticket{--nx:88px;position:relative;display:flex;width:100%;max-width:520px;height:112px;border-radius:18px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line);color:var(--ink);text-align:start;font:inherit;padding:0;border:0;
  -webkit-mask:radial-gradient(circle 10px at var(--nx) 0,#0000 98%,#000) top/100% 51% no-repeat,radial-gradient(circle 10px at var(--nx) 100%,#0000 98%,#000) bottom/100% 51% no-repeat;
  mask:radial-gradient(circle 10px at var(--nx) 0,#0000 98%,#000) top/100% 51% no-repeat,radial-gradient(circle 10px at var(--nx) 100%,#0000 98%,#000) bottom/100% 51% no-repeat;
  transition:transform .12s ease-out,opacity .12s ease-out}
[dir=rtl] .ticket{--nx:calc(100% - 88px)}
[data-theme=dark] .ticket{box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.ticket.press.down{transform:scale(.98);opacity:.92}
.ticket-stub{flex:none;width:88px;height:100%;display:grid;place-items:center;background:var(--accent);color:var(--ink);transition:transform .32s cubic-bezier(.22,1,.36,1),opacity .32s cubic-bezier(.22,1,.36,1)}
[data-theme=dark] .ticket-stub{color:var(--bg)}
.ticket-val{display:grid;justify-items:center;transform:rotate(-90deg);white-space:nowrap;line-height:1}
.ticket-val b{font-size:30px;font-weight:800;font-variant-numeric:tabular-nums}
.ticket-val b.long{font-size:20px}
.ticket-val small{margin-top:4px;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase}
.ticket.dim{opacity:.55}
.ticket.dim .ticket-stub{background:var(--ink3);color:#fff}
.ticket.strike .ticket-val b{text-decoration:line-through}
.ticket.torn .ticket-stub{transform:translateX(-24px) rotate(-4deg);opacity:0}
[dir=rtl] .ticket.torn .ticket-stub{transform:translateX(24px) rotate(4deg)}
.ticket-body{position:relative;flex:1;min-width:0;padding:0 16px;display:flex;flex-direction:column;justify-content:center;gap:2px;font-size:12px;line-height:16px;color:var(--ink2)}
.ticket-body::before{content:"";position:absolute;inset-inline-start:-.75px;top:15px;bottom:15px;width:1.5px;background:repeating-linear-gradient(var(--ink3) 0 4px,transparent 4px 9px);opacity:.55}
.ticket-body>*{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ticket-body>b{font-size:17px;line-height:22px;font-weight:600;color:var(--ink)}
.ticket-body>b+span{font-size:14px;line-height:19px}
.ticket-until{color:var(--ink3);font-variant-numeric:tabular-nums}
.ticket-sk{width:100%;max-width:520px;height:112px;border-radius:18px;background:var(--fill)}
.coupon-empty{display:grid;justify-items:center;gap:14px;padding-top:8px;text-align:center}
.ticket-outline{width:100%;max-width:340px;height:auto;opacity:.45;stroke:var(--ink3);fill:none}
[dir=rtl] .ticket-outline{transform:scaleX(-1)}
.coupon-sheet{display:grid;justify-items:center;gap:16px;padding:4px 16px 24px;text-align:center}
.coupon-qr{display:block;width:220px;height:220px;border-radius:16px;overflow:hidden;background:#fff;line-height:0}
.coupon-code{font-size:22px;font-weight:800;letter-spacing:.06em;font-variant-numeric:tabular-nums}
.coupon-cashier{margin:0;font-size:15px;font-weight:600;color:var(--ink2)}
`;
const CouponsCss = () => <style>{css}</style>;
