export interface UrlReachabilityResult {
  url: string;
  reachable: boolean;
  status?: number;
  reason?: string;
}

export interface UrlReachabilityCheckOptions {
  signal?: AbortSignal;
}

export interface UrlReachabilityPort {
  checkUrls: (
    urls: readonly string[],
    options?: UrlReachabilityCheckOptions,
  ) => Promise<Map<string, UrlReachabilityResult>>;
}

export function isSafeHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  }
  catch {
    return false;
  }
}

export function isReachableHttpStatus(status: number): boolean {
  return (status >= 200 && status < 400) || status === 403;
}
