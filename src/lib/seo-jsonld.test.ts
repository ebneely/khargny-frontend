import { describe, expect, it } from 'vitest';
import { alternatesFor, breadcrumbSchema, graph, jsonLdScript, organizationSchema, webSiteSchema } from '@/lib/seo';
import { pagedPath, pageTitleSuffix } from '@/lib/landing';

describe('canonical and hreflang', () => {
  it('canonicalises each language to its own address and links the twin both ways', () => {
    const en = alternatesFor('/explorer/cairo', 'en');
    const ar = alternatesFor('/explorer/cairo', 'ar');
    expect(en?.canonical).toBe('https://www.5argny.com/explorer/cairo/');
    expect(ar?.canonical).toBe('https://www.5argny.com/ar/explorer/cairo/');
    expect(en?.languages).toEqual(ar?.languages);
    expect(en?.languages).toMatchObject({
      en: 'https://www.5argny.com/explorer/cairo/',
      ar: 'https://www.5argny.com/ar/explorer/cairo/',
      'x-default': 'https://www.5argny.com/explorer/cairo/',
    });
  });

  it('gives page 2 of a list its own canonical and its own twin, never page 1', () => {
    const page2 = alternatesFor(pagedPath('/category/cafes', 2), 'en');
    expect(page2?.canonical).toBe('https://www.5argny.com/category/cafes/page/2/');
    expect(JSON.stringify(page2?.languages)).toContain('/ar/category/cafes/page/2');
    expect(pagedPath('/category/cafes', 1)).toBe('/category/cafes');
    expect(pageTitleSuffix(1, 'en')).toBe('');
    expect(pageTitleSuffix(2, 'ar')).toContain('2');
  });
});

describe('JSON-LD builders', () => {
  it('builds a numbered BreadcrumbList of absolute, slash-terminated URLs', () => {
    const list = breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Explore', path: '/explorer' }], 'ar');
    expect(list['@type']).toBe('BreadcrumbList');
    expect(list.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(list.itemListElement[1].item).toBe('https://www.5argny.com/ar/explorer/');
    for (const item of list.itemListElement) expect(item).toMatchObject({ '@type': 'ListItem', name: expect.any(String) });
  });

  it('wraps nodes in one @graph, drops empty ones, and cannot be closed early by "</script>"', () => {
    const doc = graph(organizationSchema('en'), webSiteSchema('en'), null);
    expect(doc['@context']).toBe('https://schema.org');
    expect(doc['@graph']).toHaveLength(2);
    expect(jsonLdScript({ name: '</script><b>' })).not.toContain('</script>');
    expect(JSON.parse(jsonLdScript(doc))['@graph'][0]['@type']).toBe('Organization');
  });
});
