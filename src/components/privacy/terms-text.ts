// Terms and conditions, English and Arabic. PLACEHOLDER BODY: the owner edits the wording here (marked TODO-OWNER).
import type { PolicyLocale, PolicyText } from "./policy-text";

export const TERMS: Record<PolicyLocale, PolicyText> = {
  en: {
    title: "Terms and conditions",
    updated: "Version 2026-12-01",
    back: "Back to home",
    draft: "Draft for owner review",
    sections: [
      { h: "TODO-OWNER: replace this text", p: ["This page is a placeholder. The owner writes the real terms here before they are shown to people who ask to monetize with 5argny."] },
      { h: "What you agree to", p: ["By tapping \"I accept the terms and conditions\" you agree to the terms of listing trips or a place with 5argny. 5argny is a marketplace and is not a party to the deal between you and your customers."] },
    ],
  },
  ar: {
    title: "الشروط والأحكام",
    updated: "النسخة 2026-12-01",
    back: "الرجوع للرئيسية",
    draft: "مسودة لمراجعة المالك",
    sections: [
      { h: "TODO-OWNER: غيّر النص ده", p: ["الصفحة دي مكان مؤقت. المالك بيكتب الشروط الحقيقية هنا قبل ما تظهر للي بيطلبوا يكسبوا مع خرجني."] },
      { h: "إنت موافق على إيه", p: ["لما تدوس «أوافق على الشروط والأحكام» إنت بتوافق على شروط عرض الرحلات أو المكان على خرجني. خرجني سوق ومش طرف في الاتفاق بينك وبين عملائك."] },
    ],
  },
};
