import type { Metadata } from "next";
import { ContactForm } from "@/components/contact/ContactForm";
import { BreadcrumbJsonLd } from "@/components/seo/BreadcrumbJsonLd";
import { alternatesFor, currentLocale, ogLocale, urlFor } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const isAr = locale === "ar";
  const title = isAr ? "تواصل معنا" : "Contact us";
  const description = isAr
    ? "اقترح مكان، أو بلّغنا عن معلومة غلط، أو كلّم فريق خرجني."
    : "Suggest a place, report something inaccurate, or get in touch with the Khargny team.";

  return {
    title,
    description,
    alternates: alternatesFor("/contact", locale),
    openGraph: {
      type: "website",
      title,
      description,
      url: urlFor("/contact", locale),
      locale: ogLocale(locale),
    },
  };
}

export default async function ContactPage() {
  const locale = await currentLocale();
  return <><BreadcrumbJsonLd locale={locale} name={locale === "ar" ? "تواصل معنا" : "Contact us"} path="/contact" /><ContactForm /></>;
}
