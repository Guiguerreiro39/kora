export interface UrlReachabilityResult {
  url: string;
  reachable: boolean;
  status?: number;
  reason?: string;
  ogImageUrl?: string | null;
  finalUrl?: string;
}

export interface UrlReachabilityProgress {
  checked: number;
  total: number;
  kept: number;
  dropped: number;
}

export interface UrlReachabilityCheckOptions {
  signal?: AbortSignal;
  onProgress?: (progress: UrlReachabilityProgress) => void;
}

export interface UrlReachabilityPort {
  checkUrls: (
    urls: readonly string[],
    options?: UrlReachabilityCheckOptions,
  ) => Promise<Map<string, UrlReachabilityResult>>;
  extractMetadata: (
    url: string,
    options?: UrlReachabilityCheckOptions,
  ) => Promise<UrlReachabilityResult>;
}

function parseIpv4(host: string): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) {
    return null;
  }
  const octets = match.slice(1).map(part => Number.parseInt(part, 10));
  if (octets.some(n => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!];
}

function isBlockedIpv4(octets: readonly [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127 || a >= 224) {
    return true;
  }
  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  return false;
}

function parseIpv6Part(segments: readonly string[]): number[] | null {
  const groups: number[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    if (seg.includes(".")) {
      if (i !== segments.length - 1) {
        return null;
      }
      const v4 = parseIpv4(seg);
      if (!v4) {
        return null;
      }
      groups.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
    }
    else {
      if (!/^[0-9a-f]{1,4}$/.test(seg)) {
        return null;
      }
      groups.push(Number.parseInt(seg, 16));
    }
  }
  return groups;
}

function parseIpv6(raw: string): number[] | null {
  const withoutZone = (raw.split("%")[0] ?? "").toLowerCase();
  if (!withoutZone) {
    return null;
  }

  const halves = withoutZone.split("::");
  if (halves.length > 2) {
    return null;
  }

  const leftSegments = halves[0] ? halves[0].split(":") : [];
  const rightSegments = halves.length === 2 && halves[1] ? halves[1].split(":") : [];

  const leftGroups = parseIpv6Part(leftSegments);
  const rightGroups = parseIpv6Part(rightSegments);
  if (!leftGroups || !rightGroups) {
    return null;
  }

  if (halves.length === 1) {
    return leftGroups.length === 8 ? leftGroups : null;
  }

  const missing = 8 - (leftGroups.length + rightGroups.length);
  if (missing < 1) {
    return null;
  }

  return [...leftGroups, ...Array.from<number>({ length: missing }).fill(0), ...rightGroups];
}

function isBlockedIpv6(groups: readonly number[]): boolean {
  const allZeroPrefix5 = groups.slice(0, 5).every(g => g === 0);
  // IPv4-mapped IPv6 (::ffff:0:0/96)
  if (allZeroPrefix5 && groups[5] === 0xFFFF) {
    return true;
  }
  // Unspecified (::), loopback (::1), and IPv4-compatible (::/96)
  if (allZeroPrefix5 && groups[5] === 0) {
    const g6 = groups[6]!;
    const g7 = groups[7]!;
    if (g6 === 0 && (g7 === 0 || g7 === 1)) {
      return true;
    }
    if (isBlockedIpv4([(g6 >> 8) & 0xFF, g6 & 0xFF, (g7 >> 8) & 0xFF, g7 & 0xFF])) {
      return true;
    }
  }
  const first = groups[0]!;
  // Unique Local (fc00::/7), Link-local (fe80::/10), Multicast (ff00::/8)
  if ((first & 0xFE00) === 0xFC00 || (first & 0xFFC0) === 0xFE80 || (first & 0xFF00) === 0xFF00) {
    return true;
  }
  return false;
}

function isBlockedHostname(rawHostname: string): boolean {
  const normalized = rawHostname.toLowerCase().replace(/\.+$/, "");
  if (!normalized) {
    return true;
  }

  if (normalized === "localhost" || normalized.endsWith(".localhost")) {
    return true;
  }

  if (normalized.startsWith("[") && normalized.endsWith("]")) {
    const groups = parseIpv6(normalized.slice(1, -1));
    return groups === null || isBlockedIpv6(groups);
  }

  if (normalized.includes(":")) {
    const groups = parseIpv6(normalized);
    return groups === null || isBlockedIpv6(groups);
  }

  const ipv4 = parseIpv4(normalized);
  if (ipv4) {
    return isBlockedIpv4(ipv4);
  }

  return false;
}

export function isSafeHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" || parsed.hostname.length === 0) {
      return false;
    }
    return !isBlockedHostname(parsed.hostname);
  }
  catch {
    return false;
  }
}

export function isReachableHttpStatus(status: number): boolean {
  return (status >= 200 && status < 400) || status === 403;
}
