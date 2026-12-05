import type {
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
    async checkUrls(urls: readonly string[]): Promise<Map<string, UrlReachabilityResult>> {
      const results = new Map<string, UrlReachabilityResult>();

      for (const url of new Set(urls)) {
        results.set(url, resolveFakeOutcome(url, options));
      }

      return results;
    },

    async extractMetadata(url: string): Promise<UrlReachabilityResult> {
      return resolveFakeOutcome(url, options);
    },
  };
}
