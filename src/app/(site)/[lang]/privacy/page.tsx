import type { Metadata } from "next";
import { PrivacyPolicyContent } from "@/components/privacy/PrivacyPolicyContent";
import { BreadcrumbJsonLd } from "@/components/seo/BreadcrumbJsonLd";
import { currentLocale, pageMetadata } from "@/lib/seo";
import { STATIC_PAGE_META } from "@/lib/page-meta";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  return pageMetadata({ path: "/privacy", locale, ...STATIC_PAGE_META.privacy[locale] });
}

export default async function PrivacyPolicy() {
  const locale = await currentLocale();
  return <><BreadcrumbJsonLd locale={locale} name={locale === "ar" ? "سياسة الخصوصية" : "Privacy policy"} path="/privacy" /><PrivacyPolicyContent locale={locale} /></>;
}
