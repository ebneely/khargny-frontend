import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/seo-environment', () => ({ isPreviewDeployment: () => false }));
vi.mock('@/lib/seo-content', () => ({
  loadSeoContent: async () => ({ cities: [], places: [] }),
  loadTrips: async () => [],
}));
const getLandingIndex = vi.fn();
vi.mock('@/lib/server/public-data', () => ({ getLandingIndex: () => getLandingIndex() }));

import { sitemapIndexEntries } from './sitemap';

describe('sitemap index', () => {
  it('should still list place and image files when the landing index fails', async () => {
    getLandingIndex.mockRejectedValue(new Error('backend down'));
    const locs = (await sitemapIndexEntries('https://x.test')).map((entry) => entry.loc);
    expect(locs).toContain('https://x.test/sitemaps/places-1.xml');
    expect(locs).toContain('https://x.test/sitemaps/images-1.xml');
    expect(locs.some((loc) => loc.includes('landing-'))).toBe(false);
  });
});
