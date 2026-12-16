import type { BadgeView } from "@/shared/api/generated/models/badgeView";

const ONE_MINUTE_MS = 60_000;
export const DEFAULT_TIME_ZONE = "UTC";

interface Formatters {
  doneDate: Intl.DateTimeFormat;
  badgeDate: Intl.DateTimeFormat;
  activityTimestamp: Intl.DateTimeFormat;
  weekCloseWeekday: Intl.DateTimeFormat;
  weekCloseTime: Intl.DateTimeFormat;
}

const formatterCache = new Map<string, Formatters>();

function getFormatters(timeZone: string): Formatters {
  const safeZone = timeZone || DEFAULT_TIME_ZONE;
  const cached = formatterCache.get(safeZone);
  if (cached) {
    return cached;
  }

  let resolvedZone = safeZone;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: resolvedZone });
  } catch {
    resolvedZone = DEFAULT_TIME_ZONE;
  }

  const created: Formatters = {
    doneDate: new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: resolvedZone,
    }),
    badgeDate: new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: resolvedZone,
    }),
    activityTimestamp: new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: resolvedZone,
    }),
    weekCloseWeekday: new Intl.DateTimeFormat("en-GB", {
      weekday: "long",
      timeZone: resolvedZone,
    }),
    weekCloseTime: new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: resolvedZone,
    }),
  };

  formatterCache.set(safeZone, created);
  return created;
}

export function formatShortDate(iso: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  return getFormatters(timeZone).doneDate.format(new Date(iso));
}

export function formatDoneDate(iso: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  return `Done ${formatShortDate(iso, timeZone)}`;
}

export function formatBadgeDate(iso: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  return getFormatters(timeZone).badgeDate.format(new Date(iso));
}

export function formatActivityTimestamp(iso: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  return getFormatters(timeZone).activityTimestamp.format(new Date(iso));
}

export function formatBadgeCount(badges: readonly Pick<BadgeView, "earnedAt">[]): string {
  const earned = badges.filter((badge) => badge.earnedAt !== null).length;
  return `${earned}/${badges.length}`;
}

export function formatWeekClose(
  iso: string,
  timeZone: string = DEFAULT_TIME_ZONE,
): { weekday: string; time: string } {
  const closeInstant = new Date(Date.parse(iso) - ONE_MINUTE_MS);
  const formatters = getFormatters(timeZone);
  return {
    weekday: formatters.weekCloseWeekday.format(closeInstant),
    time: formatters.weekCloseTime.format(closeInstant),
  };
}

export function formatWeekUnit(count: number): "week" | "weeks" {
  return count === 1 ? "week" : "weeks";
}
