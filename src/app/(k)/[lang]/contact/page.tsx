import type { Metadata } from 'next';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';
import { localeOf, pageMetadata } from '@/lib/seo';
import { ContactPage } from '@/components/k/settings';

// Contact us (row 234): POST /v1/contact. A page on desktop or when landed on; a sheet from Account > Help on a phone.
const title = (ar: boolean) => (ar ? 'تواصل معانا' : 'Contact us');
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang), ar = locale === 'ar';
  return pageMetadata({ path: '/contact', locale, title: title(ar), description: ar ? 'اقترح مكان، أو بلّغنا عن معلومة غلط، أو كلّم فريق خرجني.' : 'Suggest a place, report something inaccurate, or get in touch with the 5argny team.' });
}
export default async function Contact({ params }: { params: Promise<{ lang: string }> }) {
  const locale = localeOf((await params).lang);
  return <><BreadcrumbJsonLd locale={locale} name={title(locale === 'ar')} path="/contact" /><ContactPage /></>;
}
