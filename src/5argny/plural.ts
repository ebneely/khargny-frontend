/** The place count with its plural right (owner 2026-11-26, row 24): EN "1 place" / "N places".
 *  AR: مكان واحد، مكانين، 3-10 أماكن، 11+ مكان — western digits in both languages, like every number on the page. */
export function placesText(lang: 'en' | 'ar', n: number): string {
  if (lang === 'ar') {
    if (n === 1) return 'مكان واحد';
    if (n === 2) return 'مكانين';
    if (n >= 3 && n <= 10) return `${n} أماكن`;
    return `${n} مكان`;
  }
  return n === 1 ? '1 place' : `${n} places`;
}
