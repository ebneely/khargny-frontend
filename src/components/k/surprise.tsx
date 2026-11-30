'use client';
// Surprise me, row 36: the person picks where (city, area) and a mood first, then every roll loops on those choices.
import { useState } from 'react';
import { useCities } from '@/lib/api/hooks/use-cities';
import { regionLabel } from '@/lib/egypt-regions';
import { L } from './icons';
import { useK } from './KProvider';
import { MoodPicker } from './filters';
import { CitySheet } from './Shell';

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

/** The sheet: two rows, Where (opens the City / Area sheet over it) and Mood (opens the Mood tiles over it), and one button that rolls (row 103).
 *  The choice stays this sheet's own; the page's City and Area are never touched. */
export function SurpriseSheet({ initial, onGo }: { initial: SurpriseChoice; totals?: (intent: string) => number | null; onGo: (ch: SurpriseChoice) => void }) {
  const { c, lang, openSheet, closeTop } = useK();
  const { data: cities = [] } = useCities();
  const [ch, setCh] = useState<SurpriseChoice>(initial);
  const city = cities.find((x) => x.slug === ch.city) ?? null;
  const cityName = city ? (lang === 'ar' ? city.name : city.nameEn || city.name) : '';
  const where = city ? [cityName, ch.area ? regionLabel(ch.area, lang, city.nameEn || city.name) || ch.area : ''].filter(Boolean).join(' · ') : c.location.allEgypt;
  const mood = ch.intent ? c.intents[ch.intent as keyof typeof c.intents] ?? ch.intent : c.location.allMoods;
  const pick = { value: { city: ch.city, area: ch.area }, set: (cty: string | null, area: string | null) => setCh((x) => ({ ...x, city: cty, area })) };
  const row = (act: string, icon: string, label: string, value: string, open: () => void) =>
    <button type="button" className="sp-row press" data-act={act} aria-haspopup="dialog" onClick={open}><L n={icon} /><span className="grow">{label}</span><span className="sp-val">{value}</span><L n="chevron-right" cls="chev" /></button>;
  return <div className="sp-sheet">
    <div className="sp-rows">
      {row('surprise-where', 'map', c.location.aria, where, () => openSheet(c.location.citySheet, <CitySheet thenArea={false} pick={pick} />))}
      {row('surprise-mood', 'sparkles', c.location.mood, mood, () => openSheet(c.location.mood, <MoodPicker intent={ch.intent ?? ''} onPick={(k) => { closeTop(); setCh((x) => ({ ...x, intent: k || null })); }} />))}
    </div>
    <div className="sp-go"><button type="button" className="btn primary wide press" data-act="surprise-go" onClick={() => onGo(ch)}><L n="dices" />{c.home.takeMe.surprise}</button></div>
  </div>;
}
