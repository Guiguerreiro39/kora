import { describe, expect, it } from "vitest";
import { Route as RootRoute } from "@/routes/__root";
import { Route as IndexRoute } from "@/routes/index";

describe("Root Document <head> Brand Metadata", () => {
  it("wires origin-agnostic favicon, manifest, description, and Open Graph / Twitter tags", async () => {
    const headFn = RootRoute.options.head;
    expect(typeof headFn).toBe("function");

    const headResult = await headFn?.({} as Parameters<NonNullable<typeof headFn>>[0]);
    const meta = (headResult?.meta ?? []) as Array<Record<string, unknown>>;
    const links = (headResult?.links ?? []) as Array<Record<string, unknown>>;

    const expectedDescription =
      "Turn any topic into a structured AI learning Path with Study Guides, Tutor coaching, Quizzes, and weekly Streaks.";

    expect(meta).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "description", content: expectedDescription }),
        expect.objectContaining({ property: "og:type", content: "website" }),
        expect.objectContaining({ property: "og:site_name", content: "Kora" }),
        expect.objectContaining({
          property: "og:title",
          content: "Kora — Structured AI learning Paths",
        }),
        expect.objectContaining({ property: "og:description", content: expectedDescription }),
        expect.objectContaining({ property: "og:image", content: "/og-image.png" }),
        expect.objectContaining({ property: "og:image:width", content: "1200" }),
        expect.objectContaining({ property: "og:image:height", content: "630" }),
        expect.objectContaining({ name: "twitter:card", content: "summary_large_image" }),
        expect.objectContaining({
          name: "twitter:title",
          content: "Kora — Structured AI learning Paths",
        }),
        expect.objectContaining({ name: "twitter:description", content: expectedDescription }),
        expect.objectContaining({ name: "twitter:image", content: "/og-image.png" }),
      ]),
    );

    expect(links).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }),
        expect.objectContaining({ rel: "icon", href: "/favicon.ico", sizes: "any" }),
        expect.objectContaining({ rel: "apple-touch-icon", href: "/apple-touch-icon.png" }),
        expect.objectContaining({ rel: "manifest", href: "/site.webmanifest" }),
      ]),
    );
  });

  it("wires landing-specific title and OG/Twitter metadata on /", async () => {
    const headFn = IndexRoute.options.head;
    expect(typeof headFn).toBe("function");

    const headResult = await headFn?.({} as Parameters<NonNullable<typeof headFn>>[0]);
    const meta = (headResult?.meta ?? []) as Array<Record<string, unknown>>;

    expect(meta).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: "Kora — Structured AI learning Paths" }),
        expect.objectContaining({
          name: "description",
          content: expect.stringContaining("Path"),
        }),
        expect.objectContaining({
          property: "og:title",
          content: "Kora — Structured AI learning Paths",
        }),
        expect.objectContaining({
          property: "og:description",
          content: expect.stringContaining("Path"),
        }),
        expect.objectContaining({ property: "og:image", content: "/og-image.png" }),
        expect.objectContaining({
          name: "twitter:title",
          content: "Kora — Structured AI learning Paths",
        }),
        expect.objectContaining({
          name: "twitter:description",
          content: expect.stringContaining("Path"),
        }),
        expect.objectContaining({ name: "twitter:image", content: "/og-image.png" }),
      ]),
    );
  });
});
