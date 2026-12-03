import type {
  UrlReachabilityPort,
  UrlReachabilityResult,
} from "@/core/ports/url-reachability.port";
import { isReachableHttpStatus, isSafeHttpsUrl } from "@/core/ports/url-reachability.port";

export type FakeUrlOutcome
  = | { status: number }
    | { error: string };

export interface FakeUrlReachabilityOptions {
  outcomes?: Record<string, FakeUrlOutcome>;
  resolve?: (url: string) => FakeUrlOutcome | undefined;
}

export function createFakeUrlReachabilityAdapter(
  options: FakeUrlReachabilityOptions = {},
): UrlReachabilityPort {
  return {
    async checkUrls(urls: readonly string[]): Promise<Map<string, UrlReachabilityResult>> {
      const results = new Map<string, UrlReachabilityResult>();

      for (const url of new Set(urls)) {
        if (!isSafeHttpsUrl(url)) {
          results.set(url, {
            url,
            reachable: false,
            reason: "invalid_or_non_https_url",
          });
          continue;
        }

        const override = options.resolve?.(url) ?? options.outcomes?.[url];
        if (!override) {
          results.set(url, {
            url,
            reachable: true,
            status: 200,
          });
          continue;
        }

        if ("error" in override) {
          results.set(url, {
            url,
            reachable: false,
            reason: override.error,
          });
          continue;
        }

        const reachable = isReachableHttpStatus(override.status);
        results.set(url, {
          url,
          reachable,
          status: override.status,
          ...(reachable ? {} : { reason: `http_${override.status}` }),
        });
      }

      return results;
    },
  };
}
