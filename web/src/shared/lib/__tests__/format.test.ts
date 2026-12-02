import { describe, expect, it } from "vitest";
import { formatDoneDate, formatWeekClose, formatWeekUnit } from "@/shared/lib/format";

describe("formatDoneDate", () => {
  it("formats a Lisbon winter evening as Done 1 Nov", () => {
    expect(formatDoneDate("2026-11-01T23:30:00Z")).toBe("Done 1 Nov");
  });

  it("rolls a summer DST evening into the next Lisbon calendar day", () => {
    expect(formatDoneDate("2026-06-30T23:30:00Z")).toBe("Done 1 Jul");
  });
});

describe("formatWeekClose", () => {
  it("is the minute before a Lisbon winter Monday midnight", () => {
    expect(formatWeekClose("2026-12-07T00:00:00.000Z")).toEqual({
      weekday: "Sunday",
      time: "23:59",
    });
  });

  it("stays on the Lisbon Sunday when Monday midnight is UTC+1", () => {
    // 2026-03-30 is a Monday after the last-Sunday-of-March DST jump.
    expect(formatWeekClose("2026-03-30T00:00:00.000+01:00")).toEqual({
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
