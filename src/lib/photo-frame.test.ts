import { describe, expect, it } from 'vitest';
import { focusOf, frameStyle } from './photo-frame';
import { toK } from '@/components/k/data';
import { normalizeMenu } from './api/normalize-menu';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FrameImg } from '@/components/k/frame-img';

const corner = { x: 0, y: 0, zoom: 2 };
const cdn = 'https://img.5argny.com/places/a.webp';

describe('the API focus reaches every photo the site draws', () => {
  const catalog = { cities: [], categories: [] };
  it('card gallery images keep their own frame', () => {
    const p = toK({ id: '1', slug: 's', gallery: { total: 2, images: [{ url: cdn, focus: corner }, { url: cdn.replace('a.', 'b.'), focus: null }] } }, catalog, 'en');
    expect(p.photos.map((x) => x.f)).toEqual([corner, null]);
  });
  it('a bare coverImage takes the card focus', () => {
    expect(toK({ id: '1', slug: 's', coverImage: cdn, focus: corner }, catalog, 'en').photos[0].f).toEqual(corner);
  });
  it('menu item images keep their frame', () => {
    const menu = normalizeMenu({ currency: 'EGP', placeId: 'p', slug: 's', updatedAt: 'x', sections: [{ id: null, items: [{ id: 'i', nameAr: 'ا', price: '1.00', available: true, image: { small: cdn, focus: corner } }] }] });
    expect(menu?.sections[0].items[0].image?.focus).toEqual(corner);
  });
});

describe('FrameImg (thumbnails with no clipping box of their own)', () => {
  const html = (f: typeof corner | null) => renderToStaticMarkup(createElement(FrameImg, { f, src: cdn, alt: '' }));
  it('no frame: exactly the plain <img>', () => {
    expect(html(null)).toBe(renderToStaticMarkup(createElement('img', { src: cdn, alt: '' })));
  });
  it('a frame: wrapped in the clipping span, scaled around the focal point', () => {
    expect(html(corner)).toMatch(/<span class="frame-clip"><img [^>]*style="object-fit:cover;object-position:0% 0%;transform:scale\(2\);transform-origin:0% 0%"/);
  });
});

describe('frameStyle', () => {
  it('no focus: no style, so the photo renders as before', () => {
    expect(frameStyle(null)).toBeUndefined();
    expect(frameStyle(undefined)).toBeUndefined();
  });

  it('centre at zoom 1: centred cover, no scale', () => {
    expect(frameStyle({ x: 0.5, y: 0.5, zoom: 1 })).toEqual({ objectFit: 'cover', objectPosition: '50% 50%' });
  });

  it('top-left corner at zoom 2: scales around the corner, so the corner stays inside the box', () => {
    expect(frameStyle({ x: 0, y: 0, zoom: 2 })).toEqual({ objectFit: 'cover', objectPosition: '0% 0%', transform: 'scale(2)', transformOrigin: '0% 0%' });
  });

  it('bottom-right corner at zoom 2: scales around that corner', () => {
    expect(frameStyle({ x: 1, y: 1, zoom: 2 })).toMatchObject({ objectPosition: '100% 100%', transformOrigin: '100% 100%' });
  });
});

describe('focusOf', () => {
  it('keeps a whole, in-range frame', () => {
    expect(focusOf({ x: 0.2, y: 0.8, zoom: 2.5 })).toEqual({ x: 0.2, y: 0.8, zoom: 2.5 });
  });

  it.each([null, undefined, {}, { x: 0.5, y: 0.5 }, { x: -0.1, y: 0.5, zoom: 1 }, { x: 0.5, y: 1.2, zoom: 1 }, { x: 0.5, y: 0.5, zoom: 0.5 }, { x: 0.5, y: 0.5, zoom: 4 }, { x: '0.5', y: 0.5, zoom: 1 }])('refuses %j', (v) => {
    expect(focusOf(v)).toBeNull();
  });
});
