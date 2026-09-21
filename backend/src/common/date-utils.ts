/**
 * Formats a Date's LOCAL calendar day as "YYYY-MM-DD". Never use
 * `date.toISOString().slice(0, 10)` for this — it converts to UTC first and
 * silently shifts the day backward in positive-UTC-offset timezones (e.g.
 * local midnight IST becomes the previous day in UTC).
 */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a "YYYY-MM-DD" (or full ISO) string into local midnight directly
 * from its Y/M/D components — routing through `new Date(dateStr)` first
 * would interpret a date-only string as UTC and can roll it back a calendar
 * day in timezones behind UTC once .setHours(0,0,0,0) re-normalizes it.
 */
export function parseLocalDate(dateStr?: string): Date {
  if (!dateStr) {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return now;
  }
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * The working day immediately before `from` (local midnight), skipping
 * weekends — so a Monday's "previous working day" is the prior Friday. Used
 * by the standup, which discusses the last working day's activity.
 */
export function previousWorkingDay(from: Date): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - 1);
  const day = d.getDay(); // 0 = Sunday, 6 = Saturday
  if (day === 0) {
    d.setDate(d.getDate() - 2); // Sunday -> Friday
  } else if (day === 6) {
    d.setDate(d.getDate() - 1); // Saturday -> Friday
  }
  return d;
}

/** Start of the (Monday 00:00, server-local) week containing `date`. */
export function getWeekStart(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 = Sunday .. 6 = Saturday
  const diffToMonday = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diffToMonday);
  return d;
}

/** The last `count` week-start boundaries (Monday 00:00), oldest first, including the current week. */
export function getRecentWeekStarts(count: number): Date[] {
  const currentWeekStart = getWeekStart(new Date());
  const weeks: Date[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() - i * 7);
    weeks.push(d);
  }
  return weeks;
}

export function diffDays(later: Date, earlier: Date): number {
  return (later.getTime() - earlier.getTime()) / (1000 * 60 * 60 * 24);
}
