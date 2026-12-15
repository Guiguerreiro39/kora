import { describe, expect, it } from "vitest";
import { parseRedirectTarget } from "@/features/auth/model/schemas";

describe("parseRedirectTarget", () => {
  it("falls back to root for missing or unsafe redirect URLs", () => {
    expect(parseRedirectTarget(undefined)).toEqual({ to: "/" });
    expect(parseRedirectTarget(null)).toEqual({ to: "/" });
    expect(parseRedirectTarget("")).toEqual({ to: "/" });
    expect(parseRedirectTarget("//evil.com/new?topic=Rust")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/\\evil.com/new?topic=Rust")).toEqual({ to: "/" });
    expect(parseRedirectTarget("https://evil.com/new?topic=Rust")).toEqual({ to: "/" });
  });

  it("preserves clean paths without search or hash", () => {
    expect(parseRedirectTarget("/")).toEqual({ to: "/" });
    expect(parseRedirectTarget("/settings")).toEqual({ to: "/settings" });
    expect(parseRedirectTarget("/paths/path-123")).toEqual({ to: "/paths/path-123" });
  });

  it("preserves query parameters including spaces and ampersands", () => {
    expect(parseRedirectTarget("/new?topic=Rust%20Systems%20Programming")).toEqual({
      to: "/new",
      search: { topic: "Rust Systems Programming" },
    });

    expect(parseRedirectTarget("/new?topic=SQL%20%26%20Database%20Internals")).toEqual({
      to: "/new",
      search: { topic: "SQL & Database Internals" },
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
