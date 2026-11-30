'use client';
// Surprise me, row 36: the person picks where (city, area) and a mood first, then every roll loops on those choices.
import { useState } from 'react';
import { useCities } from '@/lib/api/hooks/use-cities';
import { regionLabel } from '@/lib/egypt-regions';
import { L } from './icons';
import { INTENTS } from './rules';
import { useK } from './KProvider';
import { useAreaCounts, useTileCounts } from './filters';

export type SurpriseChoice = { city: string | null; area: string | null; intent: string | null };
const KEY = 'k.surprise.v1';
export const noChoice: SurpriseChoice = { city: null, area: null, intent: null };

/** The last choice, kept on this device so the next visit opens where the person left it. */
export function readChoice(): SurpriseChoice {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? { city: v.city ?? null, area: v.area ?? null, intent: v.intent ?? null } : noChoice; } catch { return noChoice; }
}
export function saveChoice(ch: SurpriseChoice) { try { localStorage.setItem(KEY, JSON.stringify(ch)); } catch { /* private mode: the choice lives for this visit only */ } }

/** One line naming the choice, for the pick card ("Cairo · Zamalek · Coffee"). */
export function useChoiceLabel(ch: SurpriseChoice) {
  const { c, lang } = useK();
  const { data: cities = [] } = useCities();
  const city = cities.find((x) => x.slug === ch.city);
  const parts = [city ? (lang === 'ar' ? city.name : city.nameEn || city.name) : c.location.allEgypt];
  if (city && ch.area) parts.push(regionLabel(ch.area, lang, city.nameEn || city.name) || ch.area);
  if (ch.intent) parts.push(c.intents[ch.intent as keyof typeof c.intents] ?? ch.intent);
  return parts.join(' · ');
}

/** The sheet: Where (city), Area (of that city), Mood, and one button that rolls. Intents with no place are not offered. */
export function SurpriseSheet({ initial, totals, onGo }: { initial: SurpriseChoice; totals: (intent: string) => number | null; onGo: (ch: SurpriseChoice) => void }) {
  const { c, lang } = useK();
  const { data: cities = [] } = useCities();
  const [ch, setCh] = useState<SurpriseChoice>(initial);
  const byCount = [...cities].sort((a, b) => (b.visiblePlacesCount ?? -1) - (a.visiblePlacesCount ?? -1));
  const city = cities.find((x) => x.slug === ch.city) ?? null;
  const counts = useAreaCounts(city?.id);
  const areas = [...(city?.areaKeys ?? [])].sort((a, b) => (counts?.[b] ?? -1) - (counts?.[a] ?? -1));
  const tileCounts = useTileCounts();
  // row 118: a mood with places but none open says Closed in red, no number
  const chip = (key: string, on: boolean, label: string, onClick: () => void, icon?: string, shut?: boolean) =>
    <button key={key} type="button" className="chip press" aria-pressed={on} onClick={onClick}>{icon ? <L n={icon} /> : null}{label}{shut ? <em className="chip-shut">{c.open.closed}</em> : null}</button>;
  return <div className="sp-sheet">
    <section className="sp-group" aria-label={c.location.aria}>
      <h3 className="sp-title"><L n="map" />{c.location.aria}</h3>
      <div className="amen">
        {chip('all', !ch.city, c.location.allEgypt, () => setCh({ ...ch, city: null, area: null }))}
        {byCount.map((x) => chip(x.slug, ch.city === x.slug, lang === 'ar' ? x.name : x.nameEn || x.name, () => setCh({ ...ch, city: x.slug, area: null })))}
      </div>
    </section>
    {city && areas.length ? <section className="sp-group" aria-label={c.location.area}>
      <h3 className="sp-title"><L n="map-pin" />{c.location.area}</h3>
      <div className="amen">
        {chip('all', !ch.area, c.location.allAreas, () => setCh({ ...ch, area: null }))}
        {areas.map((k) => chip(k, ch.area === k, regionLabel(k, lang, city.nameEn || city.name) || k, () => setCh({ ...ch, area: k })))}
      </div>
    </section> : null}
    <section className="sp-group" aria-label={c.location.mood}>
      <h3 className="sp-title"><L n="sparkles" />{c.location.mood}</h3>
      <div className="amen">
        {chip('any', !ch.intent, c.location.allMoods, () => setCh({ ...ch, intent: null }))}
        {INTENTS.filter((x) => { const n = totals(x.key); return n == null || n > 0; }).map((x) => chip(x.key, ch.intent === x.key, c.intents[x.key], () => setCh({ ...ch, intent: x.key }), x.icon, tileCounts(x.cats).open === 0))}
      </div>
    </section>
    <div className="sp-go"><button type="button" className="btn primary wide press" data-act="surprise-go" onClick={() => onGo(ch)}><L n="dices" />{c.home.takeMe.surprise}</button></div>
  </div>;
}
