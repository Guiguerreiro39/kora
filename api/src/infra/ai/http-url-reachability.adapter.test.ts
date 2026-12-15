import { describe, expect, it } from "vitest";

import { createFakeUrlReachabilityAdapter } from "@/infra/ai/fake-url-reachability.adapter";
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

  it("blocks SSRF targets (loopback, link-local, RFC1918, ULA, CGNAT, unspecified, IPv4-mapped IPv6) without issuing fetch", async () => {
    const contacted: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      contacted.push(url);
      return new Response(null, { status: 200 });
    };

    const adapter = createHttpUrlReachabilityAdapter({ fetchImpl: fakeFetch });
    const ssrfUrls = [
      "https://127.0.0.1/admin",
      "https://127.255.0.1/internal",
      "https://localhost:8443/internal",
      "https://api.localhost/secret",
      "https://[::1]/secret",
      "https://[::]/zero",
      "https://0.0.0.0/zero",
      "https://169.254.169.254/latest/meta-data/",
      "https://[fe80::1]/link-local",
      "https://10.0.0.1/internal",
      "https://172.16.0.1/vpc",
      "https://172.31.255.254/vpc",
      "https://192.168.1.1/router",
      "https://[fc00::1]/ula",
      "https://[fd12:3456::1]/ula",
      "https://100.64.0.1/cgnat",
      "https://100.127.255.254/cgnat",
      "https://[::ffff:127.0.0.1]/mapped",
      "https://[::ffff:169.254.169.254]/mapped-meta",
    ];

    const results = await adapter.checkUrls(ssrfUrls);
    expect(contacted).toHaveLength(0);
    for (const url of ssrfUrls) {
      expect(results.get(url)?.reachable, `Expected ${url} to be rejected`).toBe(false);
    }
  });

  it("follows safe HTTPS redirects manually with bounded hops and blocks redirects to HTTP or private targets", async () => {
    const contacted: Array<{ url: string; redirect?: RequestRedirect }> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      contacted.push({ url, redirect: init?.redirect });

      if (url === "https://docs.example.com/start") {
        return new Response(null, { status: 301, headers: { location: "/moved" } });
      }
      if (url === "https://docs.example.com/moved") {
        return new Response(null, { status: 200 });
      }
      if (url === "https://docs.example.com/to-http") {
        return new Response(null, { status: 302, headers: { location: "http://docs.example.com/insecure" } });
      }
      if (url === "https://docs.example.com/to-ssrf") {
        return new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest/meta-data/" } });
      }
      if (url.startsWith("https://docs.example.com/loop/")) {
        const step = Number(url.split("/").pop() ?? "0");
        return new Response(null, { status: 302, headers: { location: `/loop/${step + 1}` } });
      }
      return new Response(null, { status: 404 });
    };

    const adapter = createHttpUrlReachabilityAdapter({ fetchImpl: fakeFetch });
    const results = await adapter.checkUrls([
      "https://docs.example.com/start",
      "https://docs.example.com/to-http",
      "https://docs.example.com/to-ssrf",
      "https://docs.example.com/loop/0",
    ]);

    expect(contacted.every(c => c.redirect === "manual")).toBe(true);
    expect(results.get("https://docs.example.com/start")?.reachable).toBe(true);
    expect(results.get("https://docs.example.com/to-http")?.reachable).toBe(false);
    expect(results.get("https://docs.example.com/to-ssrf")?.reachable).toBe(false);
    expect(results.get("https://docs.example.com/loop/0")?.reachable).toBe(false);

    expect(contacted.some(c => c.url.includes("169.254.169.254"))).toBe(false);
    expect(contacted.some(c => c.url.startsWith("http://"))).toBe(false);
  });

  it("extracts og:image and twitter:image across attribute orders, quotes, entities, and relative redirects", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url === "https://blog.example.com/start") {
        return new Response(null, {
          status: 301,
          headers: { location: "https://cdn.example.com/articles/post-1" },
        });
      }
      if (url === "https://cdn.example.com/articles/post-1") {
        const html = `<!doctype html><html><head>
          <meta content="/assets/hero.png?w=1200&amp;fit=crop&#38;q=&#x26;tag=&quot;a&quot;&#39;" property="og:image" />
        </head><body></body></html>`;
        return new Response(html, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }
      if (url === "https://docs.example.com/twitter-fallback") {
        const html = `<html><head>
          <meta name='twitter:image' content='//images.example.com/card.webp?v=1&amp;size=lg'>
        </head></html>`;
        return new Response(html, {
          status: 200,
          headers: { "content-type": "application/xhtml+xml" },
        });
      }
      if (url === "https://docs.example.com/og-wins-over-twitter") {
        const html = `<html><head>
          <meta name="twitter:image" content="https://images.example.com/twitter.png">
          <meta name="og:image" content="https://images.example.com/og.png">
        </head></html>`;
        return new Response(html, {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      return new Response(null, { status: 404 });
    };

    const adapter = createHttpUrlReachabilityAdapter({ fetchImpl: fakeFetch });

    const redirectMeta = await adapter.extractMetadata("https://blog.example.com/start");
    expect(redirectMeta).toMatchObject({
      url: "https://blog.example.com/start",
      reachable: true,
      status: 200,
      finalUrl: "https://cdn.example.com/articles/post-1",
      ogImageUrl: "https://cdn.example.com/assets/hero.png?w=1200&fit=crop&q=&tag=%22a%22%27",
    });

    const batch = await adapter.checkUrls([
      "https://docs.example.com/twitter-fallback",
      "https://docs.example.com/og-wins-over-twitter",
    ]);
    expect(batch.get("https://docs.example.com/twitter-fallback")?.ogImageUrl).toBe(
      "https://images.example.com/card.webp?v=1&size=lg",
    );
    expect(batch.get("https://docs.example.com/og-wins-over-twitter")?.ogImageUrl).toBe(
      "https://images.example.com/og.png",
    );
  });

  it("stops reading HTML early at </head> or 64 KB and ignores non-HTML responses", async () => {
    let headCancelled = false;
    let trailingChunkPulled = false;
    let oversizedChunksPulled = 0;
    let pdfBodyPulled = false;

    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url === "https://example.com/early-head") {
        let index = 0;
        const chunks = [
          new TextEncoder().encode("<html><head><meta property=\"og:image\" content=\"https://cdn.example.com/early.png\"></he"),
          new TextEncoder().encode("ad><body>"),
          new TextEncoder().encode("<div>buffer-chunk</div>"),
          new TextEncoder().encode("<div>never-pulled</div>"),
        ];
        const stream = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (index >= chunks.length) {
              controller.close();
              return;
            }
            if (index === 3) {
              trailingChunkPulled = true;
            }
            controller.enqueue(chunks[index]!);
            index += 1;
          },
          cancel() {
            headCancelled = true;
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      }

      if (url === "https://example.com/no-head-close-oversized") {
        const stream = new ReadableStream<Uint8Array>({
          pull(controller) {
            oversizedChunksPulled += 1;
            const chunk = new Uint8Array(16_384).fill(65); // 16 KB of 'A'
            controller.enqueue(chunk);
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }

      if (url === "https://example.com/manual.pdf") {
        const stream = new ReadableStream<Uint8Array>(
          {
            pull(controller) {
              pdfBodyPulled = true;
              controller.enqueue(new TextEncoder().encode("%PDF-1.7"));
              controller.close();
            },
          },
          { highWaterMark: 0 },
        );
        return new Response(stream, {
          status: 200,
          headers: { "content-type": "application/pdf" },
        });
      }

      return new Response(null, { status: 404 });
    };

    const adapter = createHttpUrlReachabilityAdapter({ fetchImpl: fakeFetch });

    const early = await adapter.extractMetadata("https://example.com/early-head");
    expect(early.ogImageUrl).toBe("https://cdn.example.com/early.png");
    expect(headCancelled).toBe(true);
    expect(trailingChunkPulled).toBe(false);

    const oversized = await adapter.extractMetadata("https://example.com/no-head-close-oversized");
    expect(oversized.reachable).toBe(true);
    expect(oversized.ogImageUrl).toBeNull();
    expect(oversizedChunksPulled).toBeLessThanOrEqual(5);

    const pdf = await adapter.extractMetadata("https://example.com/manual.pdf");
    expect(pdf.reachable).toBe(true);
    expect(pdf.ogImageUrl).toBeNull();
    expect(pdfBodyPulled).toBe(false);
  });

  it("rejects unsafe og:image URLs and respects AbortSignal during metadata extraction", async () => {
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url === "https://example.com/unsafe-http") {
        return new Response(
          `<html><head><meta property="og:image" content="http://cdn.example.com/a.png"></head></html>`,
          { status: 200, headers: { "content-type": "text/html" } },
        );
      }
      if (url === "https://example.com/unsafe-js") {
        return new Response(
          `<html><head><meta property="og:image" content="javascript:alert(1)"></head></html>`,
          { status: 200, headers: { "content-type": "text/html" } },
        );
      }
      if (url === "https://example.com/unsafe-ssrf") {
        return new Response(
          `<html><head><meta property="og:image" content="https://169.254.169.254/latest/meta-data/"></head></html>`,
          { status: 200, headers: { "content-type": "text/html" } },
        );
      }
      if (url === "https://example.com/aborted") {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return new Response(null, { status: 404 });
    };

    const adapter = createHttpUrlReachabilityAdapter({ fetchImpl: fakeFetch, timeoutMs: 5000 });

    expect((await adapter.extractMetadata("https://example.com/unsafe-http")).ogImageUrl).toBeNull();
    expect((await adapter.extractMetadata("https://example.com/unsafe-js")).ogImageUrl).toBeNull();
    expect((await adapter.extractMetadata("https://example.com/unsafe-ssrf")).ogImageUrl).toBeNull();

    const controller = new AbortController();
    setTimeout(() => controller.abort(), 15);
    const aborted = await adapter.extractMetadata("https://example.com/aborted", {
      signal: controller.signal,
    });
    expect(aborted.reachable).toBe(false);
    expect(aborted.ogImageUrl).toBeNull();
  });

  it("reports incremental onProgress counts across concurrent probes and empty batches", async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      await new Promise(resolve => setTimeout(resolve, 5));
      if (url.endsWith("/ok-1") || url.endsWith("/ok-2")) {
        return new Response(null, { status: 200 });
      }
      return new Response(null, { status: 404 });
    };

    const adapter = createHttpUrlReachabilityAdapter({
      fetchImpl: fakeFetch,
      concurrency: 2,
      timeoutMs: 1000,
    });

    const events: Array<{ checked: number; total: number; kept: number; dropped: number }> = [];
    await adapter.checkUrls(
      [
        "https://example.com/ok-1",
        "https://example.com/ok-1", // duplicate ignored
        "https://example.com/missing-1",
        "https://example.com/ok-2",
        "http://insecure.example.com/nope",
      ],
      {
        onProgress(progress) {
          events.push({ ...progress });
        },
      },
    );

    expect(events[0]).toEqual({ checked: 0, total: 4, kept: 0, dropped: 0 });
    expect(events).toHaveLength(5);
    expect(events.map(e => e.checked)).toEqual([0, 1, 2, 3, 4]);
    expect(events.at(-1)).toEqual({ checked: 4, total: 4, kept: 2, dropped: 2 });
    for (const ev of events) {
      expect(ev.kept + ev.dropped).toBe(ev.checked);
    }

    const emptyEvents: Array<{ checked: number; total: number; kept: number; dropped: number }> = [];
    await adapter.checkUrls([], {
      onProgress(progress) {
        emptyEvents.push({ ...progress });
      },
    });
    expect(emptyEvents).toEqual([]);
  });

  it("reports onProgress counts in fakeUrlReachabilityAdapter", async () => {
    const fake = createFakeUrlReachabilityAdapter({
      outcomes: {
        "https://docs.example.com/ok": { status: 200 },
        "https://docs.example.com/dead": { status: 404 },
      },
    });

    const events: Array<{ checked: number; total: number; kept: number; dropped: number }> = [];
    const results = await fake.checkUrls(
      [
        "https://docs.example.com/ok",
        "https://docs.example.com/ok",
        "https://docs.example.com/dead",
        "http://bad.example.com/page",
      ],
      {
        onProgress(progress) {
          events.push({ ...progress });
        },
      },
    );

    expect(results.size).toBe(3);
    expect(events).toEqual([
      { checked: 0, total: 3, kept: 0, dropped: 0 },
      { checked: 1, total: 3, kept: 1, dropped: 0 },
      { checked: 2, total: 3, kept: 1, dropped: 1 },
      { checked: 3, total: 3, kept: 1, dropped: 2 },
    ]);
  });
});
