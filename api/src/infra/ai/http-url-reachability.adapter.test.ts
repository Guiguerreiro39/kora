import { describe, expect, it } from "vitest";

import { createHttpUrlReachabilityAdapter } from "@/infra/ai/http-url-reachability.adapter";

describe("httpUrlReachabilityAdapter", () => {
  it("retains reachable https URLs returning 2xx, 3xx, or 403 and drops 404, 410, 5xx, non-HTTPS, malformed, and errors", async () => {
    const called: Array<{ url: string; method: string }> = [];

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? "GET";
      called.push({ url, method });

      if (url.includes("ok-200")) {
        return new Response(null, { status: 200 });
      }
      if (url.includes("redirect-302")) {
        return new Response(null, { status: 302 });
      }
      if (url.includes("botwall-403")) {
        return new Response(null, { status: 403 });
      }
      if (url.includes("head-405")) {
        if (method === "HEAD") {
          return new Response(null, { status: 405 });
        }
        return new Response("ok", { status: 200 });
      }
      if (url.includes("missing-404")) {
        return new Response(null, { status: 404 });
      }
      if (url.includes("gone-410")) {
        return new Response(null, { status: 410 });
      }
      if (url.includes("server-503")) {
        return new Response(null, { status: 503 });
      }
      if (url.includes("network-fail")) {
        throw new TypeError("fetch failed");
      }
      return new Response(null, { status: 500 });
    };

    const adapter = createHttpUrlReachabilityAdapter({
      fetchImpl: fakeFetch,
      timeoutMs: 1000,
      concurrency: 3,
    });

    const urls = [
      "https://docs.example.com/ok-200",
      "https://docs.example.com/ok-200", // duplicate should only be fetched once
      "https://docs.example.com/redirect-302",
      "https://docs.example.com/botwall-403",
      "https://docs.example.com/head-405",
      "https://docs.example.com/missing-404",
      "https://docs.example.com/gone-410",
      "https://docs.example.com/server-503",
      "https://docs.example.com/network-fail",
      "http://insecure.example.com/ok-200",
      "javascript:alert(1)",
      "not-a-url",
    ];

    const results = await adapter.checkUrls(urls);

    expect(results.get("https://docs.example.com/ok-200")?.reachable).toBe(true);
    expect(results.get("https://docs.example.com/redirect-302")?.reachable).toBe(true);
    expect(results.get("https://docs.example.com/botwall-403")?.reachable).toBe(true);
    expect(results.get("https://docs.example.com/head-405")?.reachable).toBe(true);

    expect(results.get("https://docs.example.com/missing-404")?.reachable).toBe(false);
    expect(results.get("https://docs.example.com/gone-410")?.reachable).toBe(false);
    expect(results.get("https://docs.example.com/server-503")?.reachable).toBe(false);
    expect(results.get("https://docs.example.com/network-fail")?.reachable).toBe(false);
    expect(results.get("http://insecure.example.com/ok-200")?.reachable).toBe(false);
    expect(results.get("javascript:alert(1)")?.reachable).toBe(false);
    expect(results.get("not-a-url")?.reachable).toBe(false);

    // Duplicate URL fetched only once; non-HTTPS/malformed never fetched
    expect(called.filter(c => c.url === "https://docs.example.com/ok-200")).toHaveLength(1);
    expect(called.some(c => c.url.startsWith("http://"))).toBe(false);
    expect(called.some(c => c.url.includes("head-405") && c.method === "GET")).toBe(true);
  });

  it("drops URLs that exceed the configured timeout", async () => {
    const slowFetch: typeof fetch = async (_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Timed out", "TimeoutError"));
        });
      });
    };

    const adapter = createHttpUrlReachabilityAdapter({
      fetchImpl: slowFetch,
      timeoutMs: 30,
      concurrency: 2,
    });

    const results = await adapter.checkUrls(["https://slow.example.com/hang"]);
    expect(results.get("https://slow.example.com/hang")?.reachable).toBe(false);
  });
});
