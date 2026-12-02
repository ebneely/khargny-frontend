import { breadcrumbSchema, graph, jsonLdScript } from '@/lib/seo';
import type { Locale } from '@/i18n/dictionaries';

/** BreadcrumbList for a top-level page: Home > this page (the home crumb is added here, in the page's language). */
export function BreadcrumbJsonLd({ locale, name, path }: { locale: Locale; name: string; path: string }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: jsonLdScript(graph(breadcrumbSchema([{ name: locale === 'ar' ? 'الرئيسية' : 'Home', path: '/' }, { name, path }], locale))),
      }}
    />
  );
}
