export const DEFAULT_TIME_ZONE = "UTC";

const MAX_TIME_ZONE_LENGTH = 100;
const RAW_OFFSET_PATTERN = /^[+-]/;
const FIXED_OFFSET_ALIAS_PATTERN = /^(?:UTC|GMT)[+-]/i;

export function isValidIanaTimeZone(value: string): boolean {
  if (value.length === 0 || value.length > MAX_TIME_ZONE_LENGTH || value.trim() !== value) {
    return false;
  }
  if (RAW_OFFSET_PATTERN.test(value) || FIXED_OFFSET_ALIAS_PATTERN.test(value)) {
    return false;
  }

  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone.length > 0;
  }
  catch {
    return false;
  }
}

export function normalizeTimeZone(value: string | null | undefined): string {
  if (typeof value !== "string") {
    return DEFAULT_TIME_ZONE;
  }
  const trimmed = value.trim();
  return isValidIanaTimeZone(trimmed) ? trimmed : DEFAULT_TIME_ZONE;
}
