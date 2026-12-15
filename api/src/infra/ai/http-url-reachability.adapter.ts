import type {
  UrlReachabilityCheckOptions,
  UrlReachabilityPort,
  UrlReachabilityResult,
} from "@/core/ports/url-reachability.port";
import { isReachableHttpStatus, isSafeHttpsUrl } from "@/core/ports/url-reachability.port";

export interface HttpUrlReachabilityOptions {
  timeoutMs?: number;
  concurrency?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 4000;
const DEFAULT_CONCURRENCY = 6;
const MAX_REDIRECTS = 5;
const MAX_HEAD_BYTES = 65_536;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const HTML_CONTENT_TYPES = new Set(["text/html", "application/xhtml+xml"]);
const USER_AGENT = "KoraLinkVerifier/1.0 (+https://kora.local)";

function createTimeoutSignal(timeoutMs: number, externalSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) {
    return timeoutSignal;
  }
  return AbortSignal.any([externalSignal, timeoutSignal]);
}

async function cancelBodyQuietly(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  }
  catch {
    // Ignore body cancellation failures when discarding unused bodies
  }
}

function isHtmlContentType(rawContentType: string | null): boolean {
  if (!rawContentType) {
    return false;
  }
  const mediaType = rawContentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return HTML_CONTENT_TYPES.has(mediaType);
}

function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-f]+));/gi,
    (match, named: string, dec?: string, hex?: string) => {
      if (dec !== undefined) {
        const codePoint = Number.parseInt(dec, 10);
        if (codePoint > 0 && codePoint <= 0x10FFFF && !(codePoint >= 0xD800 && codePoint <= 0xDFFF)) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      if (hex !== undefined) {
        const codePoint = Number.parseInt(hex, 16);
        if (codePoint > 0 && codePoint <= 0x10FFFF && !(codePoint >= 0xD800 && codePoint <= 0xDFFF)) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      switch (named.toLowerCase()) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return "\"";
        case "apos":
          return "'";
        default:
          return match;
      }
    },
  );
}

function parseMetaAttributes(tagAttributes: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match = attrRegex.exec(tagAttributes);
  while (match !== null) {
    const attrName = match[1]?.toLowerCase();
    const rawValue = match[2] ?? match[3] ?? match[4] ?? "";
    if (attrName) {
      attrs[attrName] = decodeHtmlEntities(rawValue);
    }
    match = attrRegex.exec(tagAttributes);
  }
  return attrs;
}

function extractOgImageFromHtml(html: string, baseUrl: string): string | null {
  const headEndMatch = /<\/head>/i.exec(html);
  const headHtml = headEndMatch ? html.slice(0, headEndMatch.index) : html;

  const ogCandidates: string[] = [];
  const twitterCandidates: string[] = [];
  const metaTagRegex = /<meta\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;

  let match = metaTagRegex.exec(headHtml);
  while (match !== null) {
    const attrs = parseMetaAttributes(match[1] ?? "");
    const key = (attrs.property ?? attrs.name ?? "").trim().toLowerCase();
    const content = attrs.content?.trim();

    if (content) {
      if (key === "og:image") {
        ogCandidates.push(content);
      }
      else if (key === "twitter:image") {
        twitterCandidates.push(content);
      }
    }

    match = metaTagRegex.exec(headHtml);
  }

  for (const candidate of [...ogCandidates, ...twitterCandidates]) {
    try {
      const resolved = new URL(candidate, baseUrl).toString();
      if (isSafeHttpsUrl(resolved)) {
        return resolved;
      }
    }
    catch {
      // Ignore malformed candidate URL
    }
  }

  return null;
}

async function readBoundedHtmlHead(response: Response): Promise<string> {
  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let bytesRead = 0;
  let html = "";

  try {
    while (bytesRead < MAX_HEAD_BYTES) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }

      const remaining = MAX_HEAD_BYTES - bytesRead;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      bytesRead += slice.byteLength;
      html += decoder.decode(slice, { stream: true });

      if (/<\/head>/i.test(html)) {
        break;
      }
    }

    html += decoder.decode();
    return html;
  }
  finally {
    try {
      await reader.cancel();
    }
    catch {
      // Ignore stream cancellation failures
    }
  }
}

type RedirectProbeResult
  = | { ok: true; status: number; finalUrl: string; response: Response }
    | { ok: false; reason: string; status?: number };

async function fetchWithSafeRedirects(
  initialUrl: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<RedirectProbeResult> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isSafeHttpsUrl(currentUrl)) {
      return {
        ok: false,
        reason: hop === 0 ? "invalid_or_non_https_url" : "unsafe_redirect_target",
      };
    }

    const response = await fetchImpl(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: createTimeoutSignal(timeoutMs, externalSignal),
      headers: {
        "user-agent": USER_AGENT,
        "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    const location = REDIRECT_STATUSES.has(response.status)
      ? response.headers.get("location")
      : null;

    if (location !== null) {
      await cancelBodyQuietly(response);

      if (hop === MAX_REDIRECTS) {
        return {
          ok: false,
          status: response.status,
          reason: "too_many_redirects",
        };
      }

      let nextUrl: string;
      try {
        nextUrl = new URL(location, currentUrl).toString();
      }
      catch {
        return {
          ok: false,
          status: response.status,
          reason: "invalid_redirect_url",
        };
      }

      if (!isSafeHttpsUrl(nextUrl)) {
        return {
          ok: false,
          status: response.status,
          reason: "unsafe_redirect_target",
        };
      }

      currentUrl = nextUrl;
      continue;
    }

    return {
      ok: true,
      status: response.status,
      finalUrl: currentUrl,
      response,
    };
  }

  return {
    ok: false,
    reason: "too_many_redirects",
  };
}

async function probeSingleUrl(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<UrlReachabilityResult> {
  if (!isSafeHttpsUrl(url)) {
    return {
      url,
      reachable: false,
      reason: "invalid_or_non_https_url",
      ogImageUrl: null,
    };
  }

  try {
    const getResult = await fetchWithSafeRedirects(url, fetchImpl, timeoutMs, externalSignal);
    if (!getResult.ok) {
      return {
        url,
        reachable: false,
        ...(getResult.status !== undefined ? { status: getResult.status } : {}),
        reason: getResult.reason,
        ogImageUrl: null,
      };
    }

    const { status, finalUrl, response } = getResult;
    const reachable = isReachableHttpStatus(status);
    const shouldExtractHtml = status >= 200 && status < 300 && isHtmlContentType(response.headers.get("content-type"));

    let ogImageUrl: string | null = null;
    if (shouldExtractHtml) {
      const headHtml = await readBoundedHtmlHead(response);
      ogImageUrl = extractOgImageFromHtml(headHtml, finalUrl);
    }
    else {
      await cancelBodyQuietly(response);
    }

    return {
      url,
      reachable,
      status,
      finalUrl,
      ogImageUrl,
      ...(reachable ? {} : { reason: `http_${status}` }),
    };
  }
  catch (err) {
    return {
      url,
      reachable: false,
      reason: err instanceof Error ? err.name : "network_error",
      ogImageUrl: null,
    };
  }
}

export function createHttpUrlReachabilityAdapter(
  options: HttpUrlReachabilityOptions = {},
): UrlReachabilityPort {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    async checkUrls(
      urls: readonly string[],
      checkOptions?: UrlReachabilityCheckOptions,
    ): Promise<Map<string, UrlReachabilityResult>> {
      const uniqueUrls = [...new Set(urls)];
      const results = new Map<string, UrlReachabilityResult>();

      if (uniqueUrls.length === 0) {
        return results;
      }

      let cursor = 0;
      let checked = 0;
      let kept = 0;
      let dropped = 0;
      const total = uniqueUrls.length;
      const workerCount = Math.min(concurrency, total);

      if (!checkOptions?.signal?.aborted) {
        checkOptions?.onProgress?.({ checked: 0, total, kept: 0, dropped: 0 });
      }

      const workers = Array.from({ length: workerCount }, async () => {
        while (cursor < total) {
          if (checkOptions?.signal?.aborted) {
            break;
          }
          const currentIndex = cursor;
          cursor += 1;
          const url = uniqueUrls[currentIndex];
          if (url === undefined) {
            break;
          }
          const result = await probeSingleUrl(url, fetchImpl, timeoutMs, checkOptions?.signal);
          results.set(url, result);
          checked += 1;
          if (result.reachable) {
            kept += 1;
          }
          else {
            dropped += 1;
          }
          if (!checkOptions?.signal?.aborted) {
            checkOptions?.onProgress?.({ checked, total, kept, dropped });
          }
        }
      });

      await Promise.all(workers);
      return results;
    },

    async extractMetadata(
      url: string,
      checkOptions?: UrlReachabilityCheckOptions,
    ): Promise<UrlReachabilityResult> {
      return probeSingleUrl(url, fetchImpl, timeoutMs, checkOptions?.signal);
    },
  };
}
