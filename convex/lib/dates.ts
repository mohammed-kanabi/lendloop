const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}

export function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function dateToUtcMs(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function todayUtc(now: number = Date.now()): string {
  const date = new Date(now);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )}`;
}

export function addDays(dateString: string, days: number): string {
  const date = new Date(dateToUtcMs(dateString) + days * DAY_MS);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )}`;
}

/** Inclusive length: 2026-01-01 → 2026-01-01 is 1 day. */
export function daysBetweenInclusive(startDate: string, endDate: string): number {
  return Math.round((dateToUtcMs(endDate) - dateToUtcMs(startDate)) / DAY_MS) + 1;
}

/** Whole days past the end date; 0 when not overdue. */
export function daysOverdue(endDate: string, today: string): number {
  return Math.max(0, Math.round((dateToUtcMs(today) - dateToUtcMs(endDate)) / DAY_MS));
}

/** ISO YYYY-MM-DD strings compare correctly with lexicographic ordering. */
export function compareDateStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}
