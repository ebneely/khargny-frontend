import type { Metadata } from 'next';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';
import { localeOf, pageMetadata } from '@/lib/seo';
import { STATIC_PAGE_META } from '@/lib/page-meta';
import { ContactPage } from '@/components/k/settings';

// Contact us (row 234): POST /v1/contact. A page on desktop or when landed on; a sheet from Account > Help on a phone.
const title = (ar: boolean) => STATIC_PAGE_META.contact[ar ? 'ar' : 'en'].title;
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/contact', locale, ...STATIC_PAGE_META.contact[locale] });
}
export default async function Contact({ params }: { params: Promise<{ lang: string }> }) {
  const locale = localeOf((await params).lang);
  return <><BreadcrumbJsonLd locale={locale} name={title(locale === 'ar')} path="/contact" /><ContactPage /></>;
}
