const LISBON_TIME_ZONE = "Europe/Lisbon";
const MS_PER_HOUR = 60 * 60 * 1000;

const lisbonDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: LISBON_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const lisbonHourFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: LISBON_TIME_ZONE,
  hour: "2-digit",
  hourCycle: "h23",
});

function parseCalendarDate(date: string): [number, number, number] {
  const [year, month, day] = date.split("-").map(Number);
  return [year, month, day];
}

export function lisbonWeekStart(instant: Date): string {
  const [year, month, day] = parseCalendarDate(lisbonDateFormat.format(instant));
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const daysSinceMonday = (utcDate.getUTCDay() + 6) % 7;
  utcDate.setUTCDate(day - daysSinceMonday);
  return utcDate.toISOString().slice(0, 10);
}

export function addWeeks(weekStart: string, weeks: number): string {
  const [year, month, day] = parseCalendarDate(weekStart);
  return new Date(Date.UTC(year, month - 1, day + weeks * 7)).toISOString().slice(0, 10);
}

export function weekClosesAt(weekStart: string): string {
  const [year, month, day] = parseCalendarDate(addWeeks(weekStart, 1));
  const utcMidnightMs = Date.UTC(year, month - 1, day);
  const hourPart = lisbonHourFormat
    .formatToParts(new Date(utcMidnightMs))
    .find(part => part.type === "hour");
  const lisbonHour = Number(hourPart?.value ?? "0");
  return new Date(utcMidnightMs - lisbonHour * MS_PER_HOUR).toISOString();
}
