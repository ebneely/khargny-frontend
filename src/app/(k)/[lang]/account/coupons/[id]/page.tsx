import type { Metadata } from 'next';
import { localeOf, pageMetadata } from '@/lib/seo';
import { CouponPage } from '@/components/k/coupons';

// Row 19 (W66): one coupon, the address the `coupon_received` push opens. Private to its owner, any id answers 200: never indexed.
export async function generateMetadata({ params }: { params: Promise<{ lang: string; id: string }> }): Promise<Metadata> {
  const { lang, id } = await params;
  const locale = localeOf(lang);
  return pageMetadata({ path: `/account/coupons/${encodeURIComponent(id)}`, locale, title: locale === 'ar' ? 'الكوبونات' : 'Coupons', description: locale === 'ar' ? 'كوبون من خرجني.' : 'A coupon from 5argny.', noindex: true });
}
export default async function CouponRoute({ params }: { params: Promise<{ id: string }> }) {
  return <CouponPage id={(await params).id} />;
}
