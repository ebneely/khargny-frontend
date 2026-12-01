import type { Metadata } from "next";
import { PrivacyPolicyContent } from "@/components/privacy/PrivacyPolicyContent";
import { TERMS } from "@/components/privacy/terms-text";
import { alternatesFor, currentLocale } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  // a placeholder until the owner writes the terms: out of search results
  return { title: TERMS[locale].title, alternates: alternatesFor("/terms", locale), robots: { index: false, follow: true } };
}

export default async function Terms() {
  const locale = await currentLocale();
  return <PrivacyPolicyContent locale={locale} doc={TERMS[locale]} />;
}
