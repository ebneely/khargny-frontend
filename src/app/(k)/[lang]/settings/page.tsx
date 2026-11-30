import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { SettingsView } from '@/components/k/settings';

// Settings (spec 002 T026), now the Account page (row 119): the old address answers with the same page, its canonical is /account/.
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const locale = localeOf((await params).lang);
  return pageMetadata({ path: '/account', locale, title: locale === 'ar' ? 'حسابي' : 'Account', description: locale === 'ar' ? 'الشكل واللغة والمساعدة.' : 'Appearance, language and help.', noindex: true });
}
export default function SettingsPage() { return <SettingsView />; }
