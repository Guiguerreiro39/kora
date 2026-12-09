import { describe, expect, it } from "vitest";
import {
  formatBadgeCount,
  formatBadgeDate,
  formatDoneDate,
  formatShortDate,
  formatWeekClose,
  formatWeekUnit,
} from "@/shared/lib/format";
import { badgesFixture, noBadgesEarnedFixture } from "@/test/fixtures/progress.fixture";

describe("formatShortDate", () => {
  it("formats a UTC date without a Done prefix", () => {
    expect(formatShortDate("2026-11-01T23:30:00Z")).toBe("1 Nov");
  });

  it("rolls a summer DST evening into the next Lisbon calendar day when timezone is Europe/Lisbon", () => {
    expect(formatShortDate("2026-06-30T23:30:00Z", "Europe/Lisbon")).toBe("1 Jul");
  });
});

describe("formatDoneDate", () => {
  it("formats a UTC date by default", () => {
    expect(formatDoneDate("2026-11-01T23:30:00Z")).toBe("Done 1 Nov");
  });

  it("rolls a summer DST evening into the next Lisbon calendar day when timezone is Europe/Lisbon", () => {
    expect(formatDoneDate("2026-06-30T23:30:00Z", "Europe/Lisbon")).toBe("Done 1 Jul");
  });
});

describe("formatWeekClose", () => {
  it("is the minute before a UTC Monday midnight by default", () => {
    expect(formatWeekClose("2026-12-07T00:00:00.000Z")).toEqual({
      weekday: "Sunday",
      time: "23:59",
    });
  });

  it("stays on the local Sunday across timezones and DST", () => {
    expect(formatWeekClose("2026-03-30T00:00:00.000+01:00", "Europe/Lisbon")).toEqual({
      weekday: "Sunday",
      time: "23:59",
    });
    expect(formatWeekClose("2026-12-07T05:00:00.000Z", "America/New_York")).toEqual({
      weekday: "Sunday",
      time: "23:59",
    });
  });
});

describe("formatWeekUnit", () => {
  it("is weeks at 0, week at 1, and weeks at 2", () => {
    expect(formatWeekUnit(0)).toBe("weeks");
    expect(formatWeekUnit(1)).toBe("week");
    expect(formatWeekUnit(2)).toBe("weeks");
  });
});

describe("formatBadgeDate", () => {
  it("formats a UTC day as 2 Nov 2026", () => {
    expect(formatBadgeDate("2026-11-02T12:00:00.000Z")).toBe("2 Nov 2026");
  });

  it("rolls a summer DST evening into the next Lisbon calendar day when timezone is Europe/Lisbon", () => {
    expect(formatBadgeDate("2026-06-30T23:30:00Z", "Europe/Lisbon")).toBe("1 Jul 2026");
  });
});

describe("formatBadgeCount", () => {
  it("is earned over total", () => {
    expect(formatBadgeCount(badgesFixture)).toBe("1/4");
    expect(formatBadgeCount(noBadgesEarnedFixture)).toBe("0/4");
    expect(formatBadgeCount([])).toBe("0/0");
  });
});
