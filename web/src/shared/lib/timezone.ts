import { DEFAULT_TIME_ZONE } from "@/shared/lib/format";

const FALLBACK_TIME_ZONES = [
  "UTC",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Lisbon",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
] as const;

export function detectBrowserTimeZone(): string {
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof detected === "string" && detected.trim().length > 0) {
      const normalized = detected.trim();
      new Intl.DateTimeFormat("en-US", { timeZone: normalized });
      return normalized;
    }
  } catch {
    // Fall back to UTC if Intl timezone detection is unavailable
  }
  return DEFAULT_TIME_ZONE;
}

export function getSupportedTimeZones(): string[] {
  try {
    const intlWithSupported = Intl as typeof Intl & {
      supportedValuesOf?: (key: "timeZone") => string[];
    };
    if (typeof intlWithSupported.supportedValuesOf === "function") {
      const zones = intlWithSupported.supportedValuesOf("timeZone");
      if (zones.length > 0) {
        const set = new Set(zones);
        set.add(DEFAULT_TIME_ZONE);
        return [...set].sort();
      }
    }
  } catch {
    // Fall back to curated list
  }
  return [...FALLBACK_TIME_ZONES];
}
