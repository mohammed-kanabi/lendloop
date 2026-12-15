const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function stripEmails(text: string): string {
  return text.replace(EMAIL_PATTERN, "[redacted-email]");
}

export function truncate(text: string, maxLength: number): string {
  if (maxLength <= 0) return "";
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1)}…`;
}

/** Single-line, PII-free, length-capped detail for automation events. */
export function sanitizeDetail(text: string, maxLength = 300): string {
  return truncate(stripEmails(text).replace(/\s+/g, " ").trim(), maxLength);
}
