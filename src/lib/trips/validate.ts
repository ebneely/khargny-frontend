// Sign-up checks, run before anything is sent (row 162). Same rules as the app's lib/account/validate.ts and the server's normalizePhone.

/** An Egyptian mobile typed as 01012431350, 1012431350 (or +20 / 0020 / 20 in front) -> "+201012431350"; null if it is not one. */
export function egyptPhone(input: string): string | null {
  const d = input.replace(/[\s\-()]/g, "").replace(/^(?:\+20|0020|20)(?=1)/, "").replace(/^0/, "");
  return /^1[0125]\d{8}$/.test(d) ? `+20${d}` : null;
}

/** What the field shows after its fixed +20: digits only, the leading 0 dropped, at most 10. */
export const phoneDigits = (input: string) => input.replace(/\D/g, "").replace(/^(?:00)?20/, "").replace(/^0+/, "").slice(0, 10); // a pasted +20... loses its +20

/** What the SMS code field holds: digits only, at most 8; Arabic-Indic and Persian digits typed from an Arabic keyboard become 0-9. */
export const codeDigits = (input: string) =>
  input.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/\D/g, "").slice(0, 8);

export type SignUpField = "name" | "email" | "phone" | "password" | "confirm";
export type SignUpIssue = { field: SignUpField; key: "required" | "emailBad" | "mobile" | "passwordShort" | "mismatch" };

/** The first thing wrong with a sign-up form, or null. */
export function signUpIssue(f: { name: string; email: string; phone: string; password: string; confirm: string }): SignUpIssue | null {
  if (!f.name.trim()) return { field: "name", key: "required" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return { field: "email", key: "emailBad" };
  if (!egyptPhone(f.phone)) return { field: "phone", key: "mobile" };
  if (f.password.length < 8) return { field: "password", key: "passwordShort" };
  if (f.confirm !== f.password) return { field: "confirm", key: "mismatch" };
  return null;
}
