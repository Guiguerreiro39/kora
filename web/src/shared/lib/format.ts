const doneDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Lisbon",
});

export function formatDoneDate(iso: string): string {
  return `Done ${doneDateFormatter.format(new Date(iso))}`;
}
