// Row 21 (W65 website, same rules as the app's W64 components/k/reviews.ts; spec briefs/b43/w64-ratings-ui-spec.md). Pure, Vitest checks it (reviews.test.ts).
// Backend W47: one review per booking with two parts (the trip, the organizer); at least one part rated; edit 48 h; window 14 days.

/** The organizer tags the backend accepts (reviews-domain.ts HOST_TAGS), in its order. */
export const HOST_TAGS = ["on_time", "as_described", "friendly", "well_organised", "good_value", "safe", "clean_comfortable"] as const;
export type HostTag = (typeof HOST_TAGS)[number];

/** Report reasons (the DTO takes any text up to 500; these codes are what the team reads in the queue). */
export const REPORT_REASONS = ["fake", "offensive", "personal", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** The customer's own review (GET review-state `review`, POST/PATCH answer). */
export type OwnReview = {
  id: string; tripStars: number | null; tripText: string | null; hostStars: number | null; hostTags: string[]; hostText: string | null;
  reply: { text: string; at: string } | null; createdAt: string; editableUntil: string;
};
export type ReviewState = { canReview: boolean; reason?: string | null; opensAt: string; closesAt: string; editableUntil: string | null; review: OwnReview | null };

/** What a Past row of My trips offers: rate it, edit the review (48 h), show the stars given (closed), or nothing. */
export function reviewAction(s: ReviewState | null | undefined, now = Date.now()): "rate" | "edit" | "closed" | null {
  if (!s) return null;
  if (s.review) return Date.parse(s.review.editableUntil ?? s.editableUntil ?? "") > now ? "edit" : "closed";
  return s.canReview ? "rate" : null;
}

/** Trip Manager: Reply shows while there is no reply yet, or its 24 h edit time is still running. */
export const canReply = (r: { reply: unknown; replyEditableUntil?: string | null }, now = Date.now()) =>
  !r.reply || (!!r.replyEditableUntil && Date.parse(r.replyEditableUntil) > now);

/** The sheet's draft: 0 stars = that part is skipped. */
export type Draft = { tripStars: number; tripText: string; hostStars: number; hostTags: string[]; hostText: string };
export const draftOf = (r: OwnReview | null | undefined): Draft => ({
  tripStars: r?.tripStars ?? 0, tripText: r?.tripText ?? "", hostStars: r?.hostStars ?? 0, hostTags: r?.hostTags ?? [], hostText: r?.hostText ?? "",
});

/** The body POST/PATCH send (null clears a skipped part, so an edit can drop one), or "empty" when neither part is rated.
 * Text and tags ride only with their part's stars (the backend refuses text without stars). */
export function reviewBody(d: Draft):
  | { tripStars: number | null; tripText: string | null; hostStars: number | null; hostTags: string[]; hostText: string | null }
  | "empty" {
  const trip = d.tripStars >= 1 && d.tripStars <= 5, host = d.hostStars >= 1 && d.hostStars <= 5;
  if (!trip && !host) return "empty";
  const text = (s: string) => s.trim() || null;
  return {
    tripStars: trip ? d.tripStars : null,
    tripText: trip ? text(d.tripText) : null,
    hostStars: host ? d.hostStars : null,
    hostTags: host ? [...new Set(d.hostTags)].filter((t) => (HOST_TAGS as readonly string[]).includes(t)) : [],
    hostText: host ? text(d.hostText) : null,
  };
}

/** Under 3 ratings the clients say "New" instead of an average (W47 decision). */
export const NEW_BELOW = 3;

/** One decimal, Western digits in both languages (owner rule): 4.5 / "4.5". */
export const oneDecimal = (n: number, lang: string) =>
  n.toLocaleString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** The average a summary shows, or null for "New" (no average yet, or fewer than 3 ratings). */
export const averageLabel = (r: { avg: number | null; count: number } | null | undefined, lang: string) =>
  r && r.avg != null && r.count >= NEW_BELOW ? oneDecimal(r.avg, lang) : null;

/** The 5..1 bars: each row's count and its share of all ratings (0..1). */
export function distributionRows(d: Partial<Record<"1" | "2" | "3" | "4" | "5", number>> | null | undefined) {
  const n = (k: string) => Math.max(0, Number(d?.[k as "1"] ?? 0));
  const total = [1, 2, 3, 4, 5].reduce((a, s) => a + n(String(s)), 0);
  return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: n(String(stars)), share: total ? n(String(stars)) / total : 0 }));
}

/** Server code -> the copy key (rate.errors) the person reads. Anything unknown is "failed". */
const ERRORS: Record<string, string> = {
  REVIEW_WINDOW_CLOSED: "windowClosed", EDIT_WINDOW_CLOSED: "editClosed", OWN_TRIP: "ownTrip", TRIP_CANCELLED: "tripCancelled",
  BOOKING_CANCELLED: "bookingCancelled", TRIP_NOT_ENDED: "notEnded", ALREADY_REVIEWED: "already", TOO_MANY_REVIEWS: "tooMany",
  REVIEW_EMPTY: "empty", STARS_REQUIRED: "empty", REPLY_LOCKED: "replyLocked", REVIEW_NOT_FOUND: "gone", NETWORK: "network",
};
export const reviewErrorKey = (code: string | null | undefined) => ERRORS[code ?? ""] ?? "failed";
