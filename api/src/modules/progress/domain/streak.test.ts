import { describe, expect, it } from "vitest";
import { deriveStreak } from "@/modules/progress/domain/streak";
import { addWeeks } from "@/modules/progress/domain/week";

const now = new Date("2026-12-02T10:00:00.000Z");
const THIS_WEEK = "2026-11-30";

function inWeek(weekStart: string): Date {
  return new Date(`${weekStart}T12:00:00.000Z`);
}

function weeksAgo(n: number): string {
  return addWeeks(THIS_WEEK, -n);
}

function counted(...agos: number[]): Date[] {
  return agos.map(n => inWeek(weeksAgo(n)));
}

describe("deriveStreak", () => {
  it("with no completions is empty and still returns the 12-week strip and the close instant", () => {
    const streak = deriveStreak([], now);

    expect(streak.current).toBe(0);
    expect(streak.longest).toBe(0);
    expect(streak.thisWeekCounted).toBe(false);
    expect(streak.weekClosesAt).toBe("2026-12-07T00:00:00.000Z");
    expect(streak.weeks).toHaveLength(12);
    expect(streak.weeks.every(week => !week.counted)).toBe(true);
  });

  it("lists 12 Mondays oldest first, ending with this week's Monday", () => {
    const { weeks } = deriveStreak([], now);

    expect(weeks[0].weekStart).toBe("2026-09-14");
    expect(weeks[11].weekStart).toBe(THIS_WEEK);
    expect(weeks.map(week => week.weekStart)).toEqual(
      Array.from({ length: 12 }, (_, i) => addWeeks("2026-09-14", i)),
    );
  });

  it("lists consecutive Mondays across both DST changes", () => {
    const spring = deriveStreak([], new Date("2027-04-07T10:00:00.000Z")).weeks.map(week => week.weekStart);
    expect(spring[0]).toBe("2027-01-18");
    expect(spring).toContain("2027-03-22");
    expect(spring).toContain("2027-03-29");
    expect(spring[11]).toBe("2027-04-05");

    const autumn = deriveStreak([], new Date("2026-11-04T10:00:00.000Z")).weeks.map(week => week.weekStart);
    expect(autumn).toContain("2026-10-19");
    expect(autumn).toContain("2026-10-26");
    expect(autumn[11]).toBe("2026-11-02");
  });

  it("counts W-3..W-1 as current 3 with this week not yet counted", () => {
    const streak = deriveStreak(counted(3, 2, 1), now);

    expect(streak.current).toBe(3);
    expect(streak.thisWeekCounted).toBe(false);
    expect(streak.longest).toBe(3);
  });

  it("ticking this week on top of that gives current 4", () => {
    const streak = deriveStreak([...counted(3, 2, 1), now], now);

    expect(streak.current).toBe(4);
    expect(streak.thisWeekCounted).toBe(true);
    expect(streak.longest).toBe(4);
  });

  it("with only this week counted gives current 1", () => {
    const streak = deriveStreak([now], now);

    expect(streak.current).toBe(1);
    expect(streak.thisWeekCounted).toBe(true);
  });

  it("counts a week once however many completions fall in it", () => {
    const streak = deriveStreak([...counted(1, 1, 1), now, now], now);

    expect(streak.current).toBe(2);
    expect(streak.weeks.filter(week => week.counted)).toHaveLength(2);
  });

  it("a missed week breaks current and past weeks stay counted in the strip", () => {
    const streak = deriveStreak(counted(5, 4, 2, 1), now);

    expect(streak.current).toBe(2);
    expect(streak.longest).toBe(2);
    expect(streak.weeks.filter(week => week.counted).map(week => week.weekStart)).toEqual(
      [5, 4, 2, 1].map(weeksAgo),
    );
  });

  it("is 0 when last week and this week are both empty, whatever came before", () => {
    const streak = deriveStreak(counted(4, 3, 2), now);

    expect(streak.current).toBe(0);
    expect(streak.thisWeekCounted).toBe(false);
    expect(streak.longest).toBe(3);
  });

  it("drops longest to the next-best run when the only completion in a record week is gone", () => {
    const record = counted(30, 29, 28, 27, 26);
    const recent = counted(3, 2, 1);

    expect(deriveStreak([...record, ...recent], now).longest).toBe(5);

    const withoutMiddle = [...counted(30, 29, 27, 26), ...recent];
    const streak = deriveStreak(withoutMiddle, now);
    expect(streak.longest).toBe(3);
    expect(streak.current).toBe(3);
  });

  it("counts weeks older than the strip for longest", () => {
    const streak = deriveStreak(counted(60, 59, 58, 57), now);

    expect(streak.longest).toBe(4);
    expect(streak.current).toBe(0);
    expect(streak.weeks.every(week => !week.counted)).toBe(true);
  });

  it("ignores completions dated after this week", () => {
    const streak = deriveStreak([...counted(1), inWeek(addWeeks(THIS_WEEK, 1)), inWeek(addWeeks(THIS_WEEK, 2))], now);

    expect(streak.longest).toBe(1);
    expect(streak.current).toBe(1);
    expect(streak.weeks).toHaveLength(12);
  });

  describe("week boundaries across timezones and DST", () => {
    const pairs: Array<[label: string, timeZone: string, sunday: string, monday: string, laterNow: string]> = [
      ["UTC", "UTC", "2026-12-06T23:59:00.000Z", "2026-12-07T00:01:00.000Z", "2026-12-08T10:00:00.000Z"],
      ["Lisbon winter", "Europe/Lisbon", "2026-12-06T23:59:00.000Z", "2026-12-07T00:01:00.000Z", "2026-12-08T10:00:00.000Z"],
      ["Lisbon summer", "Europe/Lisbon", "2026-07-26T22:59:00.000Z", "2026-07-26T23:01:00.000Z", "2026-07-28T10:00:00.000Z"],
      ["Lisbon DST end 2026-10-25", "Europe/Lisbon", "2026-10-25T23:59:00.000Z", "2026-10-26T00:01:00.000Z", "2026-10-27T10:00:00.000Z"],
      ["Lisbon DST start 2027-03-28", "Europe/Lisbon", "2027-03-28T22:59:00.000Z", "2027-03-28T23:01:00.000Z", "2027-03-30T10:00:00.000Z"],
      ["New York spring-forward 2026-03-08", "America/New_York", "2026-03-09T03:59:00.000Z", "2026-03-09T04:01:00.000Z", "2026-03-10T15:00:00.000Z"],
      ["New York fall-back 2026-11-01", "America/New_York", "2026-11-02T04:59:00.000Z", "2026-11-02T05:01:00.000Z", "2026-11-03T15:00:00.000Z"],
      ["Kolkata UTC+5:30", "Asia/Kolkata", "2026-12-06T18:29:00.000Z", "2026-12-06T18:31:00.000Z", "2026-12-08T10:00:00.000Z"],
      ["Auckland spring-forward 2026-09-27", "Pacific/Auckland", "2026-09-27T10:59:00.000Z", "2026-09-27T11:01:00.000Z", "2026-09-29T00:00:00.000Z"],
    ];

    it.each(pairs)("sunday 23:59 and Monday 00:01 land in consecutive weeks in %s", (_label, timeZone, sunday, monday, laterNow) => {
      const streak = deriveStreak([new Date(sunday), new Date(monday)], new Date(laterNow), timeZone);

      expect(streak.current).toBe(2);
      expect(streak.thisWeekCounted).toBe(true);
      expect(streak.weeks.filter(week => week.counted)).toHaveLength(2);
    });

    it.each(pairs)("sunday 23:59 completion alone does not count for the next week in %s", (_label, timeZone, sunday, _monday, laterNow) => {
      const streak = deriveStreak([new Date(sunday)], new Date(laterNow), timeZone);

      expect(streak.thisWeekCounted).toBe(false);
      expect(streak.current).toBe(1);
    });

    it("evaluates the same UTC instant differently based on the Learner timezone", () => {
      // Monday 2026-12-07 02:00 UTC is Monday morning in Tokyo (+9) and Sunday 21:00 in New York (-5).
      const instant = new Date("2026-12-07T02:00:00.000Z");
      const wednesday = new Date("2026-12-09T12:00:00.000Z");

      const tokyo = deriveStreak([instant], wednesday, "Asia/Tokyo");
      expect(tokyo.thisWeekCounted).toBe(true);
      expect(tokyo.current).toBe(1);
      expect(tokyo.weekClosesAt).toBe("2026-12-13T15:00:00.000Z");

      const newYork = deriveStreak([instant], wednesday, "America/New_York");
      expect(newYork.thisWeekCounted).toBe(false);
      expect(newYork.current).toBe(1);
      expect(newYork.weekClosesAt).toBe("2026-12-14T05:00:00.000Z");
    });

    it("weekClosesAt reflects the Learner timezone including DST transitions", () => {
      expect(deriveStreak([], new Date("2026-07-22T10:00:00.000Z"), "Europe/Lisbon").weekClosesAt).toBe("2026-07-26T23:00:00.000Z");
      expect(deriveStreak([], new Date("2026-10-22T10:00:00.000Z"), "Europe/Lisbon").weekClosesAt).toBe("2026-10-26T00:00:00.000Z");
      expect(deriveStreak([], new Date("2027-03-24T10:00:00.000Z"), "Europe/Lisbon").weekClosesAt).toBe("2027-03-28T23:00:00.000Z");
      expect(deriveStreak([], new Date("2026-03-04T15:00:00.000Z"), "America/New_York").weekClosesAt).toBe("2026-03-09T04:00:00.000Z");
      expect(deriveStreak([], new Date("2026-10-28T15:00:00.000Z"), "America/New_York").weekClosesAt).toBe("2026-11-02T05:00:00.000Z");
    });
  });
});
