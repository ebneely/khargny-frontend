"use client";

import { adEventOf, createAdOnce, type AdEventType, type Promo } from "@5argny/core/rules";
import { isTrackingAllowed, sendTrackingBatch } from "@/lib/analytics/track";
import { visitorId } from "@/lib/analytics/visitor";

// Row 215: the sponsored impression (card half on screen for 1 s) and tap of a paid card, batched to POST /v1/ads/events.
// Failures are dropped: ads accounting never affects the page.
const FLUSH_MS = 5_000, FLUSH_AT = 10, MAX_QUEUED = 100;
const once = createAdOnce();
const queue: ReturnType<typeof adEventOf>[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function allowed(): boolean {
  return isTrackingAllowed() && !(document as Document & { prerendering?: boolean }).prerendering && !/bot|crawler|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent);
}

export function flushPromoEvents(keepalive = false): void {
  if (timer) { clearTimeout(timer); timer = null; }
  const deviceId = visitorId();
  if (!deviceId) { queue.length = 0; return; }
  while (queue.length) void sendTrackingBatch("/v1/ads/events", { platform: "web", deviceId, events: queue.splice(0, 50) }, keepalive);
}

export function trackPromo(promo: Promo | null | undefined, placeId: string, type: AdEventType): void {
  if (!promo || typeof window === "undefined" || !allowed() || !once(promo, placeId, type)) return;
  if (!listening) {
    listening = true;
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPromoEvents(true); });
    window.addEventListener("pagehide", () => flushPromoEvents(true));
  }
  if (queue.length < MAX_QUEUED) queue.push(adEventOf(promo, placeId, type));
  if (type === "tap" || queue.length >= FLUSH_AT) flushPromoEvents(type === "tap"); // a tap leaves with the page
  else if (!timer) timer = setTimeout(() => flushPromoEvents(), FLUSH_MS);
}
