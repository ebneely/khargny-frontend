/**
 * Legacy explorer client API — kept only so the pre-existing prototype explorer
 * components (src/components/home/ContactSection/*) keep compiling after the
 * GraphQL layer was removed (Phase 0c). The old GraphQL backend cached raw
 * Google Places data (photos, opening_hours, reviews, ...) which has no
 * equivalent in the real REST contract (khargny-obsidian/Modules/places,
 * cities, categories, search) — that data was never real. A full rebuild of
 * this surface against the REST hooks in src/lib/api/hooks/* is a later
 * implement phase, not this one (Phase 0c only removes the dead GraphQL
 * wiring and stands up the REST client).
 *
 * `getCityNamesSimple` is wired to the real GET /v1/cities endpoint since the
 * shapes align (a list of city names). `getPlaceDetailsSimple` has no REST
 * equivalent today (it expected raw Google Places fields) so it returns an
 * empty list rather than fabricating data. `contact.submit` posts to POST /v1/contact.
 */
import { apiRequest } from '@/lib/api/client';
import type { CityWithAreas } from '@/lib/api/types';

export type ContactTopic = 'suggest-place' | 'wrong-info' | 'business' | 'other';
export type ContactBody = { name?: string; email?: string; phone?: string; topic: ContactTopic; message: string; lang: 'en' | 'ar'; website: string };

/**
 * The form as the body POST /v1/contact accepts (it refuses unknown keys), or the field to fix. One reply field:
 * an @ makes it an email, otherwise a phone (Arabic digits become 0-9). `website` is the honeypot, sent as typed.
 */
export function contactBody(f: { name: string; reach: string; topic: ContactTopic; message: string; lang: 'en' | 'ar'; website: string }): { body: ContactBody } | { error: 'reach' | 'message' } {
  const reach = f.reach.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)), name = f.name.trim().slice(0, 100), message = f.message.trim();
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reach), phone = /^\+?[0-9 ()-]{7,20}$/.test(reach);
  if (!email && !phone) return { error: 'reach' };
  if (message.length < 10 || message.length > 2000) return { error: 'message' };
  return { body: { ...(name ? { name } : {}), ...(email ? { email: reach } : { phone: reach }), topic: f.topic, message, lang: f.lang, website: f.website } };
}

export const clientApi = {
  places: {
    /** Backed by the real GET /v1/cities endpoint. */
    getCityNamesSimple: async (): Promise<string[]> => {
      try {
        const cities = await apiRequest<CityWithAreas[]>('GET', '/v1/cities');
        return cities.map((city) => city.name);
      } catch (error) {
        console.error('Error fetching city names:', error);
        return [];
      }
    },

    /**
     * No REST equivalent exists for the old Google-Places-shaped payload this
     * used to return. Returns an empty list until the explorer surface is
     * rebuilt against the real Place/PlaceDetail contract.
     */
    getPlaceDetailsSimple: async (_city: string): Promise<unknown[]> => {
      return [];
    },
  },

  contact: {
    /** POST /v1/contact: public, works signed out (the session cookie rides along when there is one). */
    submit: (body: ContactBody) => apiRequest<{ received: boolean }>('POST', '/v1/contact', { body }),
  },
};

export default clientApi;
