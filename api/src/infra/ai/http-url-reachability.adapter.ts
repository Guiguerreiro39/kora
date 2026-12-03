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
    const headResponse = await fetchImpl(url, {
      method: "HEAD",
      redirect: "follow",
      signal: createTimeoutSignal(timeoutMs, externalSignal),
      headers: {
        "user-agent": USER_AGENT,
        "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });
    await cancelBodyQuietly(headResponse);

    if (headResponse.status === 405 || headResponse.status === 501) {
      const getResponse = await fetchImpl(url, {
        method: "GET",
        redirect: "follow",
        signal: createTimeoutSignal(timeoutMs, externalSignal),
        headers: {
          "user-agent": USER_AGENT,
          "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
      await cancelBodyQuietly(getResponse);

      return {
        url,
        reachable: isReachableHttpStatus(getResponse.status),
        status: getResponse.status,
        ...(isReachableHttpStatus(getResponse.status) ? {} : { reason: `http_${getResponse.status}` }),
      };
    }

    const reachable = isReachableHttpStatus(headResponse.status);
    return {
      url,
      reachable,
      status: headResponse.status,
      ...(reachable ? {} : { reason: `http_${headResponse.status}` }),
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
