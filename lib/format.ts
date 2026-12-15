export function formatRelativeTime(
  timestamp: number,
  now: number = Date.now(),
): string {
  const diffSeconds = Math.round((now - timestamp) / 1000);
  const isFuture = diffSeconds < 0;
  const absSeconds = Math.abs(diffSeconds);

  const format = (value: number, unit: string): string => {
    const label = `${value} ${unit}${value === 1 ? "" : "s"}`;
    return isFuture ? `in ${label}` : `${label} ago`;
  };

  if (absSeconds < 45) return isFuture ? "in a moment" : "just now";
  const minutes = Math.max(1, Math.round(absSeconds / 60));
  if (minutes < 60) return format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return format(hours, "hour");
  const days = Math.round(hours / 24);
  if (days < 30) return format(days, "day");
  const months = Math.round(days / 30);
  if (months < 12) return format(months, "month");
  return format(Math.round(months / 12), "year");
}

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDate(dateString: string): string {
  return dateFormatter.format(new Date(`${dateString}T00:00:00Z`));
}

export function formatDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatDate(startDate);
  return `${formatDate(startDate)} → ${formatDate(endDate)}`;
}
