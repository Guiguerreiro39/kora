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
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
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
    // Ignore body cancellation failures when checking headers only
  }
}

type RedirectProbeResult
  = | { ok: true; status: number; finalUrl: string }
    | { ok: false; reason: string; status?: number };

async function fetchWithSafeRedirects(
  initialUrl: string,
  initialMethod: "HEAD" | "GET",
  fetchImpl: typeof fetch,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<RedirectProbeResult> {
  let currentUrl = initialUrl;
  let method = initialMethod;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isSafeHttpsUrl(currentUrl)) {
      return {
        ok: false,
        reason: hop === 0 ? "invalid_or_non_https_url" : "unsafe_redirect_target",
      };
    }

    const response = await fetchImpl(currentUrl, {
      method,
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
    await cancelBodyQuietly(response);

    if (location !== null) {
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
      if (response.status === 303) {
        method = "GET";
      }
      continue;
    }

    return {
      ok: true,
      status: response.status,
      finalUrl: currentUrl,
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
    };
  }

  try {
    const headResult = await fetchWithSafeRedirects(url, "HEAD", fetchImpl, timeoutMs, externalSignal);
    if (!headResult.ok) {
      return {
        url,
        reachable: false,
        ...(headResult.status !== undefined ? { status: headResult.status } : {}),
        reason: headResult.reason,
      };
    }

    if (headResult.status === 405 || headResult.status === 501) {
      const getResult = await fetchWithSafeRedirects(headResult.finalUrl, "GET", fetchImpl, timeoutMs, externalSignal);
      if (!getResult.ok) {
        return {
          url,
          reachable: false,
          ...(getResult.status !== undefined ? { status: getResult.status } : {}),
          reason: getResult.reason,
        };
      }

      const reachable = isReachableHttpStatus(getResult.status);
      return {
        url,
        reachable,
        status: getResult.status,
        ...(reachable ? {} : { reason: `http_${getResult.status}` }),
      };
    }

    const reachable = isReachableHttpStatus(headResult.status);
    return {
      url,
      reachable,
      status: headResult.status,
      ...(reachable ? {} : { reason: `http_${headResult.status}` }),
    };
  }
  catch (err) {
    return {
      url,
      reachable: false,
      reason: err instanceof Error ? err.name : "network_error",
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
      const workerCount = Math.min(concurrency, uniqueUrls.length);

      const workers = Array.from({ length: workerCount }, async () => {
        while (cursor < uniqueUrls.length) {
          const currentIndex = cursor;
          cursor += 1;
          const url = uniqueUrls[currentIndex];
          if (url === undefined) {
            break;
          }
          const result = await probeSingleUrl(url, fetchImpl, timeoutMs, checkOptions?.signal);
          results.set(url, result);
        }
      });

      await Promise.all(workers);
      return results;
    },
  };
}
