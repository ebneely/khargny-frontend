// A video as every API sends it: { type: "video", url, posterUrl } (row 263). Anything else is dropped, never shown half-built.
export type VideoRef = { url: string; posterUrl: string };

function https(value: unknown, base = ""): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = new URL(value.startsWith("/") ? base + value : value);
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && parsed.hostname === "localhost")
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

/** `base` turns a relative path (the trip endpoints send the cover that way) into an absolute URL. */
export function normalizeVideo(raw: unknown, base = ""): VideoRef | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { url, posterUrl } = raw as Record<string, unknown>;
  const video = https(url, base);
  const poster = https(posterUrl, base);
  return video && poster ? { url: video, posterUrl: poster } : null;
}

export function normalizeVideos(raw: unknown): VideoRef[] {
  return Array.isArray(raw) ? raw.map((item) => normalizeVideo(item)).filter((item): item is VideoRef => item !== null) : [];
}
