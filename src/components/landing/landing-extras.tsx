import Link from 'next/link';
import { langPrefix } from '@5argny/core/rules/locale';
import {
  landingFaq,
  type LandingFacts,
} from '@/lib/landing';
import type { Locale } from '@/i18n/dictionaries';

/**
 * The parts below the list on every landing page: the links that narrow the page, and the FAQ
 * built from the same numbers. Server-rendered and dependency-free (no client JavaScript), so
 * both a visitor and a crawler read the same text.
 */
export function LandingExtras({
  facts,
  locale,
  className = 'mt-12',
}: {
  facts: LandingFacts;
  locale: Locale;
  className?: string;
}) {
  const ar = locale === 'ar';
  const prefix = langPrefix(locale);
  const href = (path: string) => `${prefix}${path}/`;
  const citySlug = facts.city?.slug ?? '';
  const faq = landingFaq(facts, locale);
  // Only a link whose target page exists: the same thin-content guard (>= 5 places) the API
  // applies, checked here because every chip count is the count of that target's own scope.
  const linked = <T extends { count: number }>(rows: T[]) => rows.filter((row) => row.count >= 5);
  // An area is a place inside a city: on the all-Egypt category page there is no city to put in its address.
  const areas = citySlug ? linked(facts.topAreas).filter((area) => area.areaKey !== facts.area?.slug) : [];
  const categories = linked(facts.topCategories).filter((item) => item.slug !== facts.category?.slug);

  return (
    <>
      {(areas.length > 0 || categories.length > 0) && (
        <section aria-labelledby="landing-links-heading" className={`${className} border-t border-border pt-8`}>
          <h2 id="landing-links-heading" className="text-lg font-semibold text-foreground">
            {ar ? 'ضيّق البحث' : 'Go narrower'}
          </h2>
          {areas.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-muted-foreground">{ar ? 'بالمنطقة' : 'By area'}</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {areas.map((area) => (
                  <li key={area.areaKey}>
                    <Link
                      href={href(
                        facts.category
                          ? `/explorer/${citySlug}/area/${area.areaKey}/category/${facts.category.slug}`
                          : `/explorer/${citySlug}/area/${area.areaKey}`,
                      )}
                      className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:border-foreground"
                    >
                      <span>{ar ? area.nameAr : area.nameEn}</span>
                      <span className="text-muted-foreground">{area.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {categories.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-muted-foreground">{ar ? 'بالنشاط' : 'By activity'}</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {categories.map((item) => (
                  <li key={item.slug}>
                    <Link
                      href={href(
                        facts.area
                          ? `/explorer/${citySlug}/area/${facts.area.slug}/category/${item.slug}`
                          : citySlug
                            ? `/explorer/${citySlug}/category/${item.slug}`
                            : `/category/${item.slug}`,
                      )}
                      className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:border-foreground"
                    >
                      <span>{ar ? item.nameAr : item.nameEn || item.nameAr}</span>
                      <span className="text-muted-foreground">{item.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="landing-faq-heading" className="mt-12 border-t border-border pt-8">
        <h2 id="landing-faq-heading" className="text-lg font-semibold text-foreground">
          {ar ? 'أسئلة بتتكرر' : 'Common questions'}
        </h2>
        <dl className="mt-4 max-w-3xl divide-y divide-border border-y border-border">
          {faq.map((item) => (
            <div key={item.question} className="py-4">
              <dt className="font-medium text-foreground">{item.question}</dt>
              <dd className="mt-1 text-sm leading-6 text-muted-foreground">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

/**
 * Links to the other pages of a list the page itself only shows the first 24 of: server-rendered anchors, so a
 * crawler can follow them (the visitor's own list loads more as they scroll).
 */
export function ListPageLinks({ path, total, limit = 24, locale }: { path: string; total: number; limit?: number; locale: Locale }) {
  const pages = Math.ceil(total / limit);
  if (pages < 2) return null;
  const ar = locale === 'ar';
  const prefix = langPrefix(locale);
  return (
    <nav aria-label={ar ? 'صفحات القائمة' : 'List pages'} className="mt-8 flex flex-wrap items-center gap-1 text-sm">
      {Array.from({ length: pages - 1 }, (_, i) => i + 2).map((number) => (
        <Link key={number} href={`${prefix}${path}/page/${number}/`} className="rounded-md px-3 py-2 hover:bg-muted">
          {ar ? `صفحة ${number}` : `Page ${number}`}
        </Link>
      ))}
    </nav>
  );
}

/** The footer's city links: real anchors to the biggest city landing pages. */
export function CityLandingLinks({
  links,
  categoryLinks = [],
  locale,
  className = '',
}: {
  links: { href: string; label: string; count: number }[];
  /** The all-Egypt category pages (/category/cafes): without a link here nothing on the site reaches them. */
  categoryLinks?: { href: string; label: string; count: number }[];
  locale: Locale;
  className?: string;
}) {
  if (!links.length && !categoryLinks.length) return null;
  const ar = locale === 'ar';
  const prefix = langPrefix(locale);
  return (
    <footer className={`${className} mt-12 border-t border-border pt-8`}>
      <h2 className="text-sm font-medium text-muted-foreground">{ar ? 'صفحات المدن' : 'City pages'}</h2>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {links.map((city) => (
          <li key={city.href}>
            <Link href={`${prefix}${city.href}/`} className="hover:underline">
              {city.label}
              <span className="ms-2 text-muted-foreground">{city.count}</span>
            </Link>
          </li>
        ))}
      </ul>
      {categoryLinks.length > 0 && (
        <>
          <h2 className="mt-6 text-sm font-medium text-muted-foreground">{ar ? 'التصنيفات' : 'Categories across Egypt'}</h2>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {categoryLinks.map((category) => (
              <li key={category.href}>
                <Link href={`${prefix}${category.href}/`} className="hover:underline">
                  {category.label}
                  <span className="ms-2 text-muted-foreground">{category.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </footer>
  );
}
