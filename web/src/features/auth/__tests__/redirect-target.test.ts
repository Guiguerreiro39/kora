import { describe, expect, it } from "vitest";
import { parseRedirectTarget, sanitizeRedirect } from "@/features/auth/model/schemas";

describe("sanitizeRedirect", () => {
  it("rejects control characters, encoded leading slashes/backslashes, and cross-origin paths", () => {
    expect(sanitizeRedirect("/\\evil.com")).toBe("/");
    expect(sanitizeRedirect("/%2f/evil.com")).toBe("/");
    expect(sanitizeRedirect("/%2F/evil.com")).toBe("/");
    expect(sanitizeRedirect("/%5cevil.com")).toBe("/");
    expect(sanitizeRedirect("/\t/evil.com/new?topic=Rust")).toBe("/");
    expect(sanitizeRedirect("/%09/evil.com/new?topic=Rust")).toBe("/");
    expect(sanitizeRedirect("/a/../..//evil.com")).toBe("/");
    expect(sanitizeRedirect("/\u007fevil.com")).toBe("/");
  });
});

describe("parseRedirectTarget", () => {
  it("falls back to root for missing or unsafe redirect URLs", () => {
    expect(parseRedirectTarget(undefined)).toEqual({ to: "/" });
    expect(parseRedirectTarget(null)).toEqual({ to: "/" });
    expect(parseRedirectTarget("")).toEqual({ to: "/" });
    expect(parseRedirectTarget("//evil.com/new?topic=Rust")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/\\evil.com/new?topic=Rust")).toEqual({ to: "/" });
    expect(parseRedirectTarget("https://evil.com/new?topic=Rust")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/%2f/evil.com")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/%2F/evil.com")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/%5cevil.com")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/\t/evil.com/new?topic=Rust")).toEqual({ to: "/" });
  });

  it("preserves clean paths without search or hash", () => {
    expect(parseRedirectTarget("/")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/settings")).toEqual({ to: "/settings" });
    expect(parseRedirectTarget("/paths/path-123")).toEqual({ to: "/paths/path-123" });
  });

  it("preserves query parameters including spaces, ampersands, pluses, and literal percent sequences", () => {
    expect(parseRedirectTarget("/new?topic=Rust%20Systems%20Programming")).toEqual({
      to: "/new",
      search: { topic: "Rust Systems Programming" },
    });

    expect(parseRedirectTarget("/new?topic=SQL%20%26%20Database%20Internals")).toEqual({
      to: "/new",
      search: { topic: "SQL & Database Internals" },
    });

    expect(parseRedirectTarget("/new?topic=foo%bar")).toEqual({
      to: "/new",
      search: { topic: "foo%bar" },
    });

    expect(parseRedirectTarget("/new?topic=C%2B%2B")).toEqual({
      to: "/new",
      search: { topic: "C++" },
    });

    expect(parseRedirectTarget("/new?topic=C%23%20%26%20100%25%20%3D%20Fun")).toEqual({
      to: "/new",
      search: { topic: "C# & 100% = Fun" },
    });
  });

  it("preserves multiple query parameters and hash fragments", () => {
    expect(parseRedirectTarget("/paths/p1/plan?open=ch-2&view=tree#step-4")).toEqual({
      to: "/paths/p1/plan",
      search: { open: "ch-2", view: "tree" },
      hash: "step-4",
    });
  });
});
