import { describe, expect, it } from 'vitest';
import { isIndexableCollection } from './collection-seo';

const place = (n: number, photo = true) => ({ slug: `p${n}`, cityId: 'c', ...(photo ? { coverImage: `https://cdn/x${n}.webp` } : {}) });
const many = (n: number, photo = true) => Array.from({ length: n }, (_, i) => place(i, photo));

describe('isIndexableCollection', () => {
  it('needs the team, and at least 5 places with photos', () => {
    expect(isIndexableCollection({ by: '5argny', places: many(5) })).toBe(true);
    expect(isIndexableCollection({ by: '5argny', places: many(4) })).toBe(false);
    expect(isIndexableCollection({ by: '5argny', places: [...many(4), place(9, false)] })).toBe(false);
    expect(isIndexableCollection({ by: 'someone', places: many(8) })).toBe(false);
    expect(isIndexableCollection(null)).toBe(false);
  });
  it('counts a gallery photo when there is no cover', () => {
    const gallery = { slug: 'g', cityId: 'c', gallery: { images: [{ url: 'https://cdn/g.webp' }] } };
    expect(isIndexableCollection({ by: '5argny', places: [...many(4), gallery] })).toBe(true);
  });
});
