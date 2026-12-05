import { describe, expect, it } from "vitest";
import { parseVideoEmbed } from "@/shared/lib/video-embed";

describe("parseVideoEmbed", () => {
  describe("YouTube URLs", () => {
    const validId = "dQw4w9WgXcQ";

    it.each([
      `https://www.youtube.com/watch?v=${validId}`,
      `https://youtube.com/watch?v=${validId}&feature=youtu.be`,
      `https://m.youtube.com/watch?v=${validId}`,
      `http://www.youtube.com/watch?v=${validId}`,
      `https://youtu.be/${validId}`,
      `https://www.youtube.com/shorts/${validId}`,
      `https://www.youtube.com/embed/${validId}`,
      `https://www.youtube.com/live/${validId}`,
      `https://www.youtube-nocookie.com/embed/${validId}`,
    ])("parses valid YouTube URL %s into a youtube-nocookie embed", (url) => {
      const result = parseVideoEmbed(url);
      expect(result).toEqual({
        provider: "youtube",
        videoId: validId,
        embedUrl: `https://www.youtube-nocookie.com/embed/${validId}?rel=0&autoplay=1`,
        posterUrl: `https://i.ytimg.com/vi/${validId}/hqdefault.jpg`,
        fallbackPosterUrl: null,
        startSeconds: null,
      });
    });

    it.each([
      "https://www.youtube.com/watch?v=abc123",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ12",
      "https://www.youtube.com/watch?v=dQw4w9WgXc!",
      "https://www.youtube.com/watch",
      "https://youtu.be/short",
      "https://www.youtube.com/shorts/bad-id",
      "https://www.youtube.com/embed/bad-id",
      "https://www.youtube.com/channel/UC_x5XG1OV2P6uZZ5FSM9Ttw",
      "https://notyoutube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
      `https://user:pass@www.youtube.com/watch?v=${validId}`,
      `javascript:alert('${validId}')`,
      `data:text/html,${validId}`,
      "",
      "not a url",
    ])("rejects invalid or unsafe YouTube/non-video URL %s", (url) => {
      expect(parseVideoEmbed(url)).toBeNull();
    });

    it("uses safe HTTPS ogImageUrl as YouTube fallbackPosterUrl and ignores unsafe ogImageUrl", () => {
      expect(
        parseVideoEmbed(
          `https://www.youtube.com/watch?v=${validId}`,
          "https://cdn.example.com/custom-thumb.jpg",
        ),
      ).toMatchObject({
        posterUrl: `https://i.ytimg.com/vi/${validId}/hqdefault.jpg`,
        fallbackPosterUrl: "https://cdn.example.com/custom-thumb.jpg",
      });

      expect(
        parseVideoEmbed(
          `https://www.youtube.com/watch?v=${validId}`,
          "http://insecure.example.com/thumb.jpg",
        ),
      ).toMatchObject({
        posterUrl: `https://i.ytimg.com/vi/${validId}/hqdefault.jpg`,
        fallbackPosterUrl: null,
      });
    });
  });

  describe("Vimeo URLs", () => {
    it.each([
      "https://vimeo.com/76979871",
      "https://www.vimeo.com/76979871",
      "https://player.vimeo.com/video/76979871",
      "http://vimeo.com/76979871",
    ])("parses valid Vimeo URL %s into player.vimeo.com embed", (url) => {
      expect(parseVideoEmbed(url)).toEqual({
        provider: "vimeo",
        videoId: "76979871",
        embedUrl: "https://player.vimeo.com/video/76979871?autoplay=1",
        posterUrl: null,
        fallbackPosterUrl: null,
        startSeconds: null,
      });
    });

    it("uses safe HTTPS ogImageUrl as Vimeo posterUrl and ignores unsafe URLs", () => {
      expect(
        parseVideoEmbed("https://vimeo.com/76979871", "https://i.vimeocdn.com/video/123.jpg"),
      ).toMatchObject({
        posterUrl: "https://i.vimeocdn.com/video/123.jpg",
        fallbackPosterUrl: null,
      });

      expect(
        parseVideoEmbed("https://vimeo.com/76979871", "http://i.vimeocdn.com/video/123.jpg"),
      ).toMatchObject({
        posterUrl: null,
      });
    });

    it.each([
      "https://vimeo.com/channels/staffpicks",
      "https://vimeo.com/76979871abc",
      "https://vimeo.com/",
      "https://player.vimeo.com/76979871",
      "https://player.vimeo.com/video/not-digits",
      "https://notvimeo.com/76979871",
    ])("rejects invalid Vimeo URL %s", (url) => {
      expect(parseVideoEmbed(url)).toBeNull();
    });
  });

  describe("Start timestamps", () => {
    const validId = "dQw4w9WgXcQ";

    it.each([
      [`https://www.youtube.com/watch?v=${validId}&t=90`, 90],
      [`https://www.youtube.com/watch?v=${validId}&t=90s`, 90],
      [`https://youtu.be/${validId}?t=1m30s`, 90],
      [`https://www.youtube.com/watch?v=${validId}&t=1h2m3s`, 3723],
      [`https://www.youtube.com/embed/${validId}?start=45`, 45],
      [`https://www.youtube.com/live/${validId}?t=1m30s`, 90],
      [`https://www.youtube.com/watch?v=${validId}#t=2m10s`, 130],
    ])("parses YouTube timestamp %s -> start=%i", (url, expectedSeconds) => {
      const result = parseVideoEmbed(url);
      expect(result?.startSeconds).toBe(expectedSeconds);
      expect(result?.embedUrl).toBe(
        `https://www.youtube-nocookie.com/embed/${validId}?rel=0&autoplay=1&start=${expectedSeconds}`,
      );
    });

    it.each([
      ["https://vimeo.com/76979871#t=90", 90],
      ["https://vimeo.com/76979871#t=90s", 90],
      ["https://vimeo.com/76979871#t=1m30s", 90],
      ["https://vimeo.com/76979871?t=1h2m3s", 3723],
      ["https://player.vimeo.com/video/76979871?start=45#ignored", 45],
    ])("parses Vimeo timestamp %s -> #t=%is", (url, expectedSeconds) => {
      const result = parseVideoEmbed(url);
      expect(result?.startSeconds).toBe(expectedSeconds);
      expect(result?.embedUrl).toBe(
        `https://player.vimeo.com/video/76979871?autoplay=1#t=${expectedSeconds}s`,
      );
    });

    it.each([
      `https://www.youtube.com/watch?v=${validId}&t=0`,
      `https://www.youtube.com/watch?v=${validId}&t=0s`,
      `https://www.youtube.com/watch?v=${validId}&t=invalid`,
      `https://www.youtube.com/watch?v=${validId}&t=-5`,
    ])("ignores zero or malformed timestamp in %s", (url) => {
      const result = parseVideoEmbed(url);
      expect(result?.startSeconds).toBeNull();
      expect(result?.embedUrl).toBe(
        `https://www.youtube-nocookie.com/embed/${validId}?rel=0&autoplay=1`,
      );
    });
  });
});
