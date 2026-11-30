import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { SettingsView } from '@/components/k/settings';

// Account (row 119, was Settings): Saved, Appearance, Language, Help. /settings/ still answers with the same page.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/account', locale, title: locale === 'ar' ? 'حسابي' : 'Account', description: locale === 'ar' ? 'المحفوظ والشكل واللغة والمساعدة.' : 'Saved, appearance, language and help.', noindex: true });
}
export default function AccountPage() { return <SettingsView />; }
