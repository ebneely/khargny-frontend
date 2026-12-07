// "2 nights" for a trip that spans days, "3 h" for one that doesn't; shared by the listing and the booking sheet.
import { fill } from '@5argny/core/copy';
import type { Trip } from '@/lib/trips/api';
import { dur } from './rules';
import { useK } from './KProvider';

export function useLength() {
  const { c, lang } = useK();
  return (t: Pick<Trip, 'startsAt' | 'endsAt'>) => { const mins = Math.max(0, (Date.parse(t.endsAt) - Date.parse(t.startsAt)) / 60000); const nights = Math.round(mins / 1440);
    return mins >= 1440 ? (nights === 1 ? c.market.oneNight : fill(c.market.nights, { n: nights })) : dur(Math.round(mins), lang); };
}
