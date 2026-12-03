import { describe, expect, it } from 'vitest';
import { menuPreviewSections, menuPrice } from './menu.ts';

const item = (id: string) => ({ id, nameAr: `صنف ${id}`, nameEn: `Item ${id}`, price: '500.00', available: true });
const section = (id: string | null, n: number) => ({ id, nameAr: id === null ? null : `قسم ${id}`, nameEn: id === null ? null : `Section ${id}`, items: Array.from({ length: n }, (_, i) => item(`${id ?? 'x'}-${i + 1}`)) });

describe('menuPreviewSections', () => {
  it('takes the first five across sections, cutting the section it lands in', () => {
    const out = menuPreviewSections([section('a', 3), section('b', 4)]);
    expect(out.map((s) => s.items.map((i) => i.id))).toEqual([['a-1', 'a-2', 'a-3'], ['b-1', 'b-2']]);
  });
  it('skips sections with nothing to show', () => {
    const out = menuPreviewSections([section('a', 0), section(null, 2)]);
    expect(out.map((s) => s.id)).toEqual([null]);
  });
  it('keeps every section when the menu is smaller than the limit', () => {
    const out = menuPreviewSections([section('a', 2), section('b', 0), section('c', 1)], 5);
    expect(out.map((s) => s.items.map((i) => i.id))).toEqual([['a-1', 'a-2'], ['c-1']]);
  });
});

describe('menuPrice', () => {
  it('drops the .00 of a whole price and adds the unit', () => {
    expect(menuPrice('500.00', 'en')).toBe('500 EGP');
    expect(menuPrice('500.00', 'ar')).toBe('500 جنيه');
  });
  it('keeps the decimals when they are not .00', () => {
    expect(menuPrice('75.50', 'en')).toBe('75.50 EGP');
  });
  it('groups the thousands with a comma, western digits in both languages', () => {
    expect(menuPrice('12345.00', 'en')).toBe('12,345 EGP');
    expect(menuPrice('12345.00', 'ar')).toBe('12,345 جنيه');
  });
});
