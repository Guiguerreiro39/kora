import type {
  UrlReachabilityCheckOptions,
  UrlReachabilityPort,
  UrlReachabilityResult,
} from "@/core/ports/url-reachability.port";
import { isReachableHttpStatus, isSafeHttpsUrl } from "@/core/ports/url-reachability.port";

export type FakeUrlOutcome
  = | { status: number; ogImageUrl?: string | null; finalUrl?: string }
    | { error: string };

export interface FakeUrlReachabilityOptions {
  outcomes?: Record<string, FakeUrlOutcome>;
  resolve?: (url: string) => FakeUrlOutcome | undefined;
}

function resolveFakeOutcome(
  url: string,
  options: FakeUrlReachabilityOptions,
): UrlReachabilityResult {
  if (!isSafeHttpsUrl(url)) {
    return {
      url,
      reachable: false,
      reason: "invalid_or_non_https_url",
      ogImageUrl: null,
    };
  }

  const override = options.resolve?.(url) ?? options.outcomes?.[url];
  if (!override) {
    return {
      url,
      reachable: true,
      status: 200,
      finalUrl: url,
      ogImageUrl: null,
    };
  }

  if ("error" in override) {
    return {
      url,
      reachable: false,
      reason: override.error,
      ogImageUrl: null,
    };
  }

  const reachable = isReachableHttpStatus(override.status);
  return {
    url,
    reachable,
    status: override.status,
    finalUrl: override.finalUrl ?? url,
    ogImageUrl: override.ogImageUrl ?? null,
    ...(reachable ? {} : { reason: `http_${override.status}` }),
  };
}

export function createFakeUrlReachabilityAdapter(
  options: FakeUrlReachabilityOptions = {},
): UrlReachabilityPort {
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

      const total = uniqueUrls.length;
      let checked = 0;
      let kept = 0;
      let dropped = 0;

      if (!checkOptions?.signal?.aborted) {
        checkOptions?.onProgress?.({ checked: 0, total, kept: 0, dropped: 0 });
      }

      for (const url of uniqueUrls) {
        if (checkOptions?.signal?.aborted) {
          break;
        }
        const outcome = resolveFakeOutcome(url, options);
        results.set(url, outcome);
        checked += 1;
        if (outcome.reachable) {
          kept += 1;
        }
        else {
          dropped += 1;
        }
        if (!checkOptions?.signal?.aborted) {
          checkOptions?.onProgress?.({ checked, total, kept, dropped });
        }
      }

      return results;
    },

    async extractMetadata(url: string): Promise<UrlReachabilityResult> {
      return resolveFakeOutcome(url, options);
    },
  };
}
