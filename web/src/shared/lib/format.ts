import type { BadgeView } from "@/shared/api/generated/models/badgeView";

const ONE_MINUTE_MS = 60_000;

const doneDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Lisbon",
});

const badgeDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Lisbon",
});

const weekCloseWeekdayFormatter = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  timeZone: "Europe/Lisbon",
});

const weekCloseTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Lisbon",
});

export function formatDoneDate(iso: string): string {
  return `Done ${doneDateFormatter.format(new Date(iso))}`;
}

export function formatBadgeDate(iso: string): string {
  return badgeDateFormatter.format(new Date(iso));
}

export function formatBadgeCount(badges: readonly Pick<BadgeView, "earnedAt">[]): string {
  const earned = badges.filter((badge) => badge.earnedAt !== null).length;
  return `${earned}/${badges.length}`;
}

export function formatWeekClose(iso: string): { weekday: string; time: string } {
  const closeInstant = new Date(Date.parse(iso) - ONE_MINUTE_MS);
  return {
    weekday: weekCloseWeekdayFormatter.format(closeInstant),
    time: weekCloseTimeFormatter.format(closeInstant),
  };
}

export function formatWeekUnit(count: number): "week" | "weeks" {
  return count === 1 ? "week" : "weeks";
}
