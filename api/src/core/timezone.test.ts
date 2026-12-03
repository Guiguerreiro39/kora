import { describe, expect, it } from "vitest";

import { DEFAULT_TIME_ZONE, isValidIanaTimeZone } from "@/core/timezone";

describe("timezone", () => {
  it("defaults to UTC", () => {
    expect(DEFAULT_TIME_ZONE).toBe("UTC");
  });

  it.each([
    "UTC",
    "Etc/UTC",
    "Europe/Lisbon",
    "America/New_York",
    "Asia/Tokyo",
    "Asia/Kolkata",
    "Pacific/Auckland",
    "America/Argentina/Buenos_Aires",
  ])("accepts valid IANA timezone %s", (tz) => {
    expect(isValidIanaTimeZone(tz)).toBe(true);
  });

  it.each([
    "",
    "   ",
    " UTC ",
    "Mars/Olympus",
    "Invalid/Zone",
    "+02:00",
    "-05:00",
    "UTC+1",
    "GMT+02:00",
  ])("rejects invalid or non-IANA timezone %j", (tz) => {
    expect(isValidIanaTimeZone(tz)).toBe(false);
  });
});
