import { describe, expect, it } from "vitest";
import { addWeeks, lisbonWeekStart, weekClosesAt } from "@/modules/progress/domain/week";

describe("lisbonWeekStart", () => {
  const cases: Array<[label: string, instant: string, weekStart: string]> = [
    ["winter Sunday 23:59 Lisbon (UTC+0)", "2026-12-06T23:59:00.000Z", "2026-11-30"],
    ["winter Sunday 23:59:59.999 Lisbon", "2026-12-06T23:59:59.999Z", "2026-11-30"],
    ["winter Monday 00:00 Lisbon", "2026-12-07T00:00:00.000Z", "2026-12-07"],
    ["winter Monday 00:01 Lisbon", "2026-12-07T00:01:00.000Z", "2026-12-07"],
    ["summer Sunday 23:59 Lisbon (UTC+1)", "2026-07-26T22:59:00.000Z", "2026-07-20"],
    ["summer Sunday 23:30 UTC is already Monday in Lisbon", "2026-07-26T23:30:00.000Z", "2026-07-27"],
    ["summer Monday 00:01 Lisbon", "2026-07-26T23:01:00.000Z", "2026-07-27"],
    ["DST end Sunday 2026-10-25, 01:30 Lisbon summer time", "2026-10-25T00:30:00.000Z", "2026-10-19"],
    ["DST end Sunday 2026-10-25, 23:59 Lisbon", "2026-10-25T23:59:00.000Z", "2026-10-19"],
    ["DST end Monday 2026-10-26, 00:01 Lisbon", "2026-10-26T00:01:00.000Z", "2026-10-26"],
    ["DST start Sunday 2027-03-28, 00:30 Lisbon", "2027-03-28T00:30:00.000Z", "2027-03-22"],
    ["DST start Sunday 2027-03-28, 23:59 Lisbon (UTC+1)", "2027-03-28T22:59:00.000Z", "2027-03-22"],
    ["DST start Monday 2027-03-29, 00:01 Lisbon", "2027-03-28T23:01:00.000Z", "2027-03-29"],
    ["a Monday midday", "2026-11-30T12:00:00.000Z", "2026-11-30"],
    ["a Wednesday", "2026-12-02T10:00:00.000Z", "2026-11-30"],
    ["a year boundary Friday", "2027-01-01T09:00:00.000Z", "2026-12-28"],
    ["a leap day Thursday", "2024-02-29T12:00:00.000Z", "2024-02-26"],
    ["a Sunday that falls in the previous year", "2021-01-03T12:00:00.000Z", "2020-12-28"],
  ];

  it.each(cases)("%s", (_label, instant, weekStart) => {
    expect(lisbonWeekStart(new Date(instant))).toBe(weekStart);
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

  it("keeps landing on Mondays across both DST changes", () => {
    expect(addWeeks("2026-10-19", 1)).toBe("2026-10-26");
    expect(addWeeks("2027-03-22", 1)).toBe("2027-03-29");
  });
});

describe("weekClosesAt", () => {
  it.each([
    ["winter", "2026-11-30", "2026-12-07T00:00:00.000Z"],
    ["summer", "2026-07-20", "2026-07-26T23:00:00.000Z"],
    ["the week the clocks go back", "2026-10-19", "2026-10-26T00:00:00.000Z"],
    ["the week the clocks go forward", "2027-03-22", "2027-03-28T23:00:00.000Z"],
  ])("returns next Monday 00:00 Lisbon as an instant in %s", (_label, weekStart, closes) => {
    expect(weekClosesAt(weekStart)).toBe(closes);
  });

  it("is the first instant of the next week and not a millisecond earlier", () => {
    for (const weekStart of ["2026-11-30", "2026-07-20", "2026-10-19", "2027-03-22"]) {
      const closes = new Date(weekClosesAt(weekStart));
      expect(lisbonWeekStart(closes)).toBe(addWeeks(weekStart, 1));
      expect(lisbonWeekStart(new Date(closes.getTime() - 1))).toBe(weekStart);
    }
  });
});
