import { copy, fill, type Lang } from '../copy/index.ts';

// A place's services menu (GET /v1/places/:slug/menu, rows 1 and 12): which sections the preview shows and how an
// item's price reads — the same rules the app's PlaceMenuSection draws by.

/** The preview's sections: walk the menu in order and take items until `limit`, skipping sections with nothing
 *  to show — the same rule as the app's menuPreviewSections, so the site and the app preview the same items.
 *  Whatever section type the caller carries (the API's PlaceMenuSection) comes back with its own items cut. */
export function menuPreviewSections<S extends { items: unknown[] }>(sections: S[], limit = 5): S[] {
  const out: S[] = [];
  let left = limit;
  for (const section of sections) {
    if (left <= 0) break;
    if (!section.items.length) continue;
    const items = section.items.slice(0, left);
    left -= items.length;
    out.push({ ...section, items });
  }
  return out;
}

/** The price line under an item's name: '500 EGP' / '500 جنيه' — western digits in both languages (owner rule),
 *  thousands with a comma ('12,345'), and the decimals kept only when they are not .00 ('75.50' stays '75.50').
 *  The unit word is the copy's own (units.egp), so the number alone stays testable. */
export function menuPrice(price: string, lang: Lang): string {
  const n = Number(price);
  if (!Number.isFinite(n)) return fill(copy[lang].units.egp, { n: price });
  const cents = Math.round((n % 1) * 100); // menu prices carry at most two decimals
  const whole = Math.floor(n).toLocaleString('en-US'); // western digits in both languages (owner rule)
  const text = cents ? `${whole}.${String(cents).padStart(2, '0')}` : whole;
  return fill(copy[lang].units.egp, { n: text });
}
