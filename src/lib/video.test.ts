import { describe, expect, it } from "vitest";
import { normalizeVideo, normalizeVideos } from "./video";

describe("normalizeVideo", () => {
  const ok = { type: "video", url: "https://storage.5argny.com/v.mp4", posterUrl: "https://storage.5argny.com/p.webp" };
  it("keeps a video with both urls", () => {
    expect(normalizeVideo(ok)).toEqual({ url: ok.url, posterUrl: ok.posterUrl });
  });
  it("resolves relative paths against the base", () => {
    expect(normalizeVideo({ url: "/m/v.mp4", posterUrl: "/m/p.webp" }, "https://api.5argny.com")).toEqual({
      url: "https://api.5argny.com/m/v.mp4",
      posterUrl: "https://api.5argny.com/m/p.webp",
    });
  });
  it("drops anything half-built or unsafe", () => {
    expect(normalizeVideo(null)).toBeNull();
    expect(normalizeVideo({ url: ok.url })).toBeNull();
    expect(normalizeVideo({ url: "javascript:alert(1)", posterUrl: ok.posterUrl })).toBeNull();
    expect(normalizeVideo({ url: "http://evil.test/v.mp4", posterUrl: ok.posterUrl })).toBeNull();
    expect(normalizeVideos([ok, { url: 1 }, "x"])).toHaveLength(1);
  });
});
