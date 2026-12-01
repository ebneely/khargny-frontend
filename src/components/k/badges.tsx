'use client';
// The Badges page (row 176): what the badges around 5argny mean, how each is earned and how long it lasts (the backend's own rules),
// and the places holding each one now (the same list as Home's Earned on 5argny). A card's achievement chip links to a badge's section (#key).
import { useEffect } from 'react';
import { badgeIcons, badgeIconFallback } from '@5argny/core/icons';
import { L, Ic } from './icons';
import { Group } from './bits';
import { Tile } from './place';
import { Shell } from './Shell';
import { useEarned } from './filters';
import { toK } from './data';
import { useCities } from '@/lib/api/hooks/use-cities';
import { useCategories } from '@/lib/api/hooks/use-categories';
import { HomeRail } from './settings';
import { useK } from './KProvider';

/** Every badge kind the backend defines, achievements first. */
const KINDS = ['most_viewed', 'most_saved', 'most_5argnyd', 'pricing', 'price_match', 'visited'] as const;
const ICON: Record<string, string> = { most_viewed: 'trophy', most_saved: 'saved', most_5argnyd: 'flame' };

export function BadgesView() {
  const { c, lang } = useK();
  const b = c.badgesPage;
  const raw = useEarned();
  const { data: cities = [] } = useCities();
  const { data: categories = [] } = useCategories();
  const earned = (raw ?? []).map((p) => toK(p as never, { cities, categories }, lang));
  // a chip opens its own badge's section
  useEffect(() => { const id = decodeURIComponent(location.hash.slice(1)); if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' }); }, [raw]);
  return <Shell cur="home" right={<HomeRail />}>
    <div className="page-pad" style={{ margin: '4px 0 12px' }}>
      <h1 className="t-display" style={{ marginBottom: 8 }}>{b.title}</h1>
      <p className="t-body">{b.intro}</p>
    </div>
    {KINDS.map((k) => {
      const x = b.kinds[k];
      const holders = earned.filter((p) => p.badges.some((y) => y.key === k));
      const icon = ICON[k] ?? (badgeIcons as Record<string, string>)[k] ?? badgeIconFallback;
      const part = (label: string, text: string) => <p style={{ margin: '8px 0 0' }}><span className="t-micro" style={{ display: 'block' }}>{label}</span>{text}</p>;
      return <section key={k} id={k} style={{ scrollMarginTop: 72 }}>
        <Group title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>{icon === 'saved' ? <Ic n="saved" /> : <L n={icon} />}{x.name}</span>}>
          {part(b.means, x.means)}{part(b.how, x.how)}{part(b.lasts, x.lasts)}
          {ICON[k] ? <div style={{ marginTop: 12 }}><span className="t-micro" style={{ display: 'block', marginBottom: 6 }}>{b.holders}</span>
            {holders.length ? <div className="grid">{holders.map((p) => <Tile key={p.id} p={p} />)}</div> : <p className="t-small">{b.none}</p>}</div> : null}
        </Group>
      </section>;
    })}
  </Shell>;
}
