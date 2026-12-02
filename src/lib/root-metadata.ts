import type { Metadata } from "next";
import { SITE_URL } from "@/lib/config";
import { localeOf, homeTitle, pageMetadata } from "@/lib/seo";

// The root metadata, shared by both root layouts: (site) for the pages not yet rebuilt and (k) for the 5argny redesign.
// S16 positioning: "The discovery engine for Egypt" (Egyptian Arabic: «محرك اكتشاف مصر»). Keep in step with homeTitle in seo.ts.
const TITLE_AR = "خرجني — محرك اكتشاف مصر";
const TITLE_EN = "Khargny — The discovery engine for Egypt";
const DESC_AR =
  "خرجني (5argny) محرك اكتشاف مصر: تخرج فين الليلة، تعمل إيه الويك إند، تسافر فين، وأنهي رحلات تستاهل.";
const DESC_EN =
  "5argny (Khargny) is the discovery engine for Egypt: where to go tonight, what to do this weekend, where to travel and which trips are worth it.";

/**
 * Root metadata is per-language because the canonical depends on the `[lang]` segment the middleware rewrote the URL
 * onto. Reading it from `params` (not a header/cookie) is what keeps Home, Explore and the place pages renderable once
 * and cacheable. As a static object it hardcoded `canonical: "/"`, and since Next inherits metadata wholesale into any
 * route that exports none, EVERY page without its own metadata — the home page, /explorer, every city page, /plan,
 * /contact, /privacy — told search engines its canonical was the site root. That is an instruction to drop them.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  const isAr = locale === "ar";
  const title = isAr ? TITLE_AR : TITLE_EN;
  const description = isAr ? DESC_AR : DESC_EN;

  const base = pageMetadata({ path: '/', locale, title, description });
  // The home page's own title states the name as people type it; every other page keeps the
  // short suffix from the template.
  const home = homeTitle(locale);

  return {
    metadataBase: new URL(SITE_URL),
    ...base,
    title: { default: home, template: isAr ? '%s | خرجني' : '%s | 5argny' },
    openGraph: { ...base.openGraph, title: home },
    twitter: { ...base.twitter, title: home },
    applicationName: "Khargny",
    icons: { icon: "/images/logo-en.png" },
    verification: {
      google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
      other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
        ? { 'msvalidate.01': process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined,
    },
  };
}

