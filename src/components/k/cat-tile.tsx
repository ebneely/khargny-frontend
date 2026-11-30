'use client';
// The one photo tile of every category and mood list (Everything, the Category sheet): a cycling photo, the icon and name
// at the bottom, and a count pill at the top end (rows 112, 118).
import { useLayoutEffect, useRef } from 'react';
import Link from 'next/link';
import { animate } from 'motion';
import { L, Ic } from './icons';
import { CycleImg } from './cycle';
import { useK, reduce, spring } from './KProvider';

/** Places in total and places open now; null while a count loads or when it failed (never a false 0). */
export type TileCount = { total: number | null; open: number | null };

/** Row 118: nothing with 0 places is shown (by total, never by closed); while its count loads the tile stays. */
export const tileShown = (n: TileCount) => n.total == null || n.total > 0;

/** Open now: the green dot and the number; places but none open: a red "Closed", no number; unknown: nothing. */
export function CountPill({ n }: { n: TileCount }) {
  const { c } = useK();
  if (n.open == null) return null;
  if (n.open > 0) return <span className="tm-count"><i className="live" />{n.open}</span>;
  return n.total ? <span className="tm-count tm-shut">{c.open.closed}</span> : null;
}

export function CatTile({ icon, label, urls, n, i, href, onClick, on, act }: { icon: string; label: string; urls: string[]; n: TileCount; i: number; href?: string; onClick?: () => void; on?: boolean; act?: string }) {
  const el = useRef<HTMLElement | null>(null);
  // the staggered spring entrance of the Everything sheet; a still tile under reduced motion
  useLayoutEffect(() => {
    if (!el.current || reduce()) return;
    const a = animate(el.current, { opacity: [0, 1], transform: ['translateY(14px) scale(.96)', 'translateY(0) scale(1)'] }, { ...spring(0, 0.45), delay: 0.04 + Math.min(i, 14) * 0.03 });
    return () => a.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, at mount
  const body = <><CycleImg urls={urls} /><span className="tm-fade" />{on ? <span className="tm-check"><Ic n="check" /></span> : null}<span className="tm-label"><L n={icon} /><b>{label}</b></span><CountPill n={n} /></>;
  const cls = `tm-tile press${on ? ' sel' : ''}`;
  const ref = (x: HTMLElement | null) => { el.current = x; };
  return href ? <Link ref={ref} className={cls} href={href}>{body}</Link>
    : <button ref={ref} type="button" className={cls} aria-pressed={on} data-act={act} onClick={onClick}>{body}</button>;
}
