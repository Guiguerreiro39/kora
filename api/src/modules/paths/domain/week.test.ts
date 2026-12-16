import { describe, expect, it } from "vitest";
import { addWeeks, weekClosesAt, weekStartInTimeZone } from "@/modules/paths/domain/week";

describe("weekStartInTimeZone", () => {
  const cases: Array<[label: string, instant: string, timeZone: string, weekStart: string]> = [
    ["UTC Sunday 23:59:59.999", "2026-12-06T23:59:59.999Z", "UTC", "2026-11-30"],
    ["UTC Monday 00:00:00.000", "2026-12-07T00:00:00.000Z", "UTC", "2026-12-07"],
    ["Lisbon winter Sunday 23:59 (UTC+0)", "2026-12-06T23:59:00.000Z", "Europe/Lisbon", "2026-11-30"],
    ["Lisbon winter Monday 00:00", "2026-12-07T00:00:00.000Z", "Europe/Lisbon", "2026-12-07"],
    ["Lisbon summer Sunday 23:59 (UTC+1)", "2026-07-26T22:59:00.000Z", "Europe/Lisbon", "2026-07-20"],
    ["Lisbon summer Monday 00:01 (23:01 UTC Sunday)", "2026-07-26T23:01:00.000Z", "Europe/Lisbon", "2026-07-27"],
    ["Lisbon DST end Sunday 2026-10-25 01:30 summer time", "2026-10-25T00:30:00.000Z", "Europe/Lisbon", "2026-10-19"],
    ["Lisbon DST end Sunday 2026-10-25 23:59", "2026-10-25T23:59:00.000Z", "Europe/Lisbon", "2026-10-19"],
    ["Lisbon DST end Monday 2026-10-26 00:01", "2026-10-26T00:01:00.000Z", "Europe/Lisbon", "2026-10-26"],
    ["Lisbon DST start Sunday 2027-03-28 23:59 (UTC+1)", "2027-03-28T22:59:00.000Z", "Europe/Lisbon", "2027-03-22"],
    ["Lisbon DST start Monday 2027-03-29 00:01", "2027-03-28T23:01:00.000Z", "Europe/Lisbon", "2027-03-29"],
    ["New York winter Sunday 23:59 EST (Monday 04:59 UTC)", "2026-12-07T04:59:00.000Z", "America/New_York", "2026-11-30"],
    ["New York winter Monday 00:00 EST (Monday 05:00 UTC)", "2026-12-07T05:00:00.000Z", "America/New_York", "2026-12-07"],
    ["New York DST start Sunday 2026-03-08 23:59 EDT (Monday 03:59 UTC)", "2026-03-09T03:59:00.000Z", "America/New_York", "2026-03-02"],
    ["New York DST start Monday 2026-03-09 00:00 EDT (Monday 04:00 UTC)", "2026-03-09T04:00:00.000Z", "America/New_York", "2026-03-09"],
    ["New York DST end Sunday 2026-11-01 23:59 EST (Monday 04:59 UTC)", "2026-11-02T04:59:00.000Z", "America/New_York", "2026-10-26"],
    ["New York DST end Monday 2026-11-02 00:00 EST (Monday 05:00 UTC)", "2026-11-02T05:00:00.000Z", "America/New_York", "2026-11-02"],
    ["Tokyo Sunday 23:59 JST (Sunday 14:59 UTC)", "2026-12-06T14:59:00.000Z", "Asia/Tokyo", "2026-11-30"],
    ["Tokyo Monday 00:00 JST (Sunday 15:00 UTC)", "2026-12-06T15:00:00.000Z", "Asia/Tokyo", "2026-12-07"],
    ["Kolkata Sunday 23:59 IST (Sunday 18:29 UTC)", "2026-12-06T18:29:00.000Z", "Asia/Kolkata", "2026-11-30"],
    ["Kolkata Monday 00:00 IST (Sunday 18:30 UTC)", "2026-12-06T18:30:00.000Z", "Asia/Kolkata", "2026-12-07"],
    ["Auckland DST spring-forward Sunday 2026-09-27 23:59 NZDT (10:59 UTC)", "2026-09-27T10:59:00.000Z", "Pacific/Auckland", "2026-09-21"],
    ["Auckland DST spring-forward Monday 2026-09-28 00:00 NZDT (11:00 UTC)", "2026-09-27T11:00:00.000Z", "Pacific/Auckland", "2026-09-28"],
    ["Auckland DST fall-back Sunday 2026-04-05 23:59 NZST (11:59 UTC)", "2026-04-05T11:59:00.000Z", "Pacific/Auckland", "2026-03-30"],
    ["Auckland DST fall-back Monday 2026-04-06 00:00 NZST (12:00 UTC)", "2026-04-05T12:00:00.000Z", "Pacific/Auckland", "2026-04-06"],
    ["year boundary Friday", "2027-01-01T09:00:00.000Z", "UTC", "2026-12-28"],
    ["leap day Thursday", "2024-02-29T12:00:00.000Z", "UTC", "2024-02-26"],
    ["Sunday that falls in previous year", "2021-01-03T12:00:00.000Z", "UTC", "2020-12-28"],
  ];

  it.each(cases)("%s", (_label, instant, timeZone, weekStart) => {
    expect(weekStartInTimeZone(new Date(instant), timeZone)).toBe(weekStart);
  });
});

describe("addWeeks", () => {
  it("steps whole weeks on calendar dates, across months and years", () => {
    expect(addWeeks("2026-11-30", 1)).toBe("2026-12-07");
    expect(addWeeks("2026-11-30", -1)).toBe("2026-11-23");
    expect(addWeeks("2026-11-30", -12)).toBe("2026-09-07");
    expect(addWeeks("2026-12-28", 1)).toBe("2027-01-04");
    expect(addWeeks("2024-02-26", 1)).toBe("2024-03-04");
  });

  it("keeps landing on Mondays across DST changes", () => {
    expect(addWeeks("2026-10-19", 1)).toBe("2026-10-26");
    expect(addWeeks("2027-03-22", 1)).toBe("2027-03-29");
  });
});

describe("weekClosesAt", () => {
  const cases: Array<[label: string, weekStart: string, timeZone: string, closes: string]> = [
    ["UTC", "2026-11-30", "UTC", "2026-12-07T00:00:00.000Z"],
    ["Lisbon winter", "2026-11-30", "Europe/Lisbon", "2026-12-07T00:00:00.000Z"],
    ["Lisbon summer", "2026-07-20", "Europe/Lisbon", "2026-07-26T23:00:00.000Z"],
    ["Lisbon fall-back week", "2026-10-19", "Europe/Lisbon", "2026-10-26T00:00:00.000Z"],
    ["Lisbon spring-forward week", "2027-03-22", "Europe/Lisbon", "2027-03-28T23:00:00.000Z"],
    ["New York winter (EST UTC-5)", "2026-11-30", "America/New_York", "2026-12-07T05:00:00.000Z"],
    ["New York summer (EDT UTC-4)", "2026-07-20", "America/New_York", "2026-07-27T04:00:00.000Z"],
    ["New York spring-forward week", "2026-03-02", "America/New_York", "2026-03-09T04:00:00.000Z"],
    ["New York fall-back week", "2026-10-26", "America/New_York", "2026-11-02T05:00:00.000Z"],
    ["Tokyo (JST UTC+9)", "2026-11-30", "Asia/Tokyo", "2026-12-06T15:00:00.000Z"],
    ["Kolkata (IST UTC+5:30)", "2026-11-30", "Asia/Kolkata", "2026-12-06T18:30:00.000Z"],
    ["Auckland spring-forward week (NZDT UTC+13)", "2026-09-21", "Pacific/Auckland", "2026-09-27T11:00:00.000Z"],
    ["Auckland fall-back week (NZST UTC+12)", "2026-03-30", "Pacific/Auckland", "2026-04-05T12:00:00.000Z"],
  ];

  it.each(cases)("returns next Monday 00:00 in %s", (_label, weekStart, timeZone, closes) => {
    expect(weekClosesAt(weekStart, timeZone)).toBe(closes);
  });

  it("is the exact first millisecond of the next week across timezones and DST changes", () => {
    const checks: Array<[weekStart: string, timeZone: string]> = [
      ["2026-11-30", "UTC"],
      ["2026-11-30", "Europe/Lisbon"],
      ["2026-07-20", "Europe/Lisbon"],
      ["2026-10-19", "Europe/Lisbon"],
      ["2027-03-22", "Europe/Lisbon"],
      ["2026-03-02", "America/New_York"],
      ["2026-10-26", "America/New_York"],
      ["2026-11-30", "Asia/Kolkata"],
      ["2026-11-30", "Asia/Tokyo"],
      ["2026-09-21", "Pacific/Auckland"],
      ["2026-03-30", "Pacific/Auckland"],
      ["2026-03-02", "America/Havana"],
    ];

    for (const [weekStart, timeZone] of checks) {
      const closes = new Date(weekClosesAt(weekStart, timeZone));
      expect(weekStartInTimeZone(closes, timeZone), `${timeZone} ${weekStart}`).toBe(addWeeks(weekStart, 1));
      expect(weekStartInTimeZone(new Date(closes.getTime() - 1), timeZone), `${timeZone} ${weekStart} -1ms`).toBe(weekStart);
    }
  });

  it("falls back to UTC when given an invalid timezone", () => {
    expect(weekStartInTimeZone(new Date("2026-12-06T23:59:59.999Z"), "Mars/Olympus")).toBe("2026-11-30");
    expect(weekClosesAt("2026-11-30", "Mars/Olympus")).toBe("2026-12-07T00:00:00.000Z");
    expect(weekStartInTimeZone(new Date("2026-12-07T00:00:00.000Z"), "")).toBe("2026-12-07");
    expect(weekClosesAt("2026-12-07", "UTC+1")).toBe("2026-12-14T00:00:00.000Z");
  });
});
