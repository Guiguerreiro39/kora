import { DEFAULT_TIME_ZONE, normalizeTimeZone } from "@/core/timezone";

interface TimeZoneFormatters {
  date: Intl.DateTimeFormat;
  dateTimeParts: Intl.DateTimeFormat;
}

const MAX_CACHED_TIME_ZONES = 128;
const formatterCache = new Map<string, TimeZoneFormatters>();

function getFormatters(timeZone: string): TimeZoneFormatters {
  const cached = formatterCache.get(timeZone);
  if (cached) {
    return cached;
  }

  const safeTimeZone = normalizeTimeZone(timeZone);
  if (safeTimeZone !== timeZone) {
    return getFormatters(safeTimeZone);
  }

  const created: TimeZoneFormatters = {
    date: new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }),
    dateTimeParts: new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
  };

  if (formatterCache.size >= MAX_CACHED_TIME_ZONES) {
    const oldestKey = formatterCache.keys().next().value;
    if (oldestKey !== undefined) {
      formatterCache.delete(oldestKey);
    }
  }
  formatterCache.set(timeZone, created);
  return created;
}

function parseCalendarDate(date: string): [number, number, number] {
  const [year, month, day] = date.split("-").map(Number);
  return [year, month, day];
}

function getTimeZoneOffsetMs(utcInstantMs: number, timeZone: string): number {
  const truncatedMs = Math.floor(utcInstantMs / 1000) * 1000;
  const parts = getFormatters(timeZone).dateTimeParts.formatToParts(new Date(truncatedMs));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;

  for (const part of parts) {
    switch (part.type) {
      case "year":
        year = Number(part.value);
        break;
      case "month":
        month = Number(part.value);
        break;
      case "day":
        day = Number(part.value);
        break;
      case "hour":
        hour = Number(part.value) % 24;
        break;
      case "minute":
        minute = Number(part.value);
        break;
      case "second":
        second = Number(part.value);
        break;
      default:
        break;
    }
  }

  const localAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  return localAsUtcMs - truncatedMs;
}

export function weekStartInTimeZone(instant: Date, timeZone: string = DEFAULT_TIME_ZONE): string {
  const [year, month, day] = parseCalendarDate(getFormatters(timeZone).date.format(instant));
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const daysSinceMonday = (utcDate.getUTCDay() + 6) % 7;
  utcDate.setUTCDate(day - daysSinceMonday);
  return utcDate.toISOString().slice(0, 10);
}

export function addWeeks(weekStart: string, weeks: number): string {
  const [year, month, day] = parseCalendarDate(weekStart);
  return new Date(Date.UTC(year, month - 1, day + weeks * 7)).toISOString().slice(0, 10);
}

export function weekClosesAt(weekStart: string, timeZone: string = DEFAULT_TIME_ZONE): string {
  const nextWeekStart = addWeeks(weekStart, 1);
  const [year, month, day] = parseCalendarDate(nextWeekStart);
  const targetLocalAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);

  let candidate = targetLocalAsUtc - getTimeZoneOffsetMs(targetLocalAsUtc, timeZone);
  for (let i = 0; i < 2; i += 1) {
    const adjusted = targetLocalAsUtc - getTimeZoneOffsetMs(candidate, timeZone);
    if (adjusted === candidate) {
      break;
    }
    candidate = adjusted;
  }

  // Guard against midnight spring-forward DST gaps where local 00:00 does not exist:
  // binary-search to the exact millisecond where local date transitions to nextWeekStart.
  const dateFormatter = getFormatters(timeZone).date;
  if (dateFormatter.format(new Date(candidate)) < nextWeekStart) {
    let low = candidate;
    let high = candidate + 3 * 60 * 60 * 1000;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (dateFormatter.format(new Date(mid)) < nextWeekStart) {
        low = mid + 1;
      }
      else {
        high = mid;
      }
    }
    candidate = low;
  }

  return new Date(candidate).toISOString();
}
