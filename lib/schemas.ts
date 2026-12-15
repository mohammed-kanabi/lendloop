import { z } from "zod";
import {
  compareDateStrings,
  daysBetweenInclusive,
  isValidDateString,
  todayUtc,
} from "@/convex/lib/dates";
import {
  CATEGORIES,
  CONDITIONS,
  MAX_DESCRIPTION_LENGTH,
  MAX_LOAN_DAYS,
  MAX_TOOL_NAME_LENGTH,
} from "@/convex/lib/validators";

export const toolFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(
      MAX_TOOL_NAME_LENGTH,
      `Name must be ${MAX_TOOL_NAME_LENGTH} characters or fewer.`,
    ),
  category: z.enum(CATEGORIES),
  condition: z.enum(CONDITIONS),
  description: z
    .string()
    .max(
      MAX_DESCRIPTION_LENGTH,
      `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`,
    ),
});

export type ToolFormValues = z.infer<typeof toolFormSchema>;

/** Mirrors the server-side loan date rules for immediate client feedback. */
export function validateRequestDates(
  values: { startDate: string; endDate: string },
  now: number = Date.now(),
): string | null {
  if (
    !isValidDateString(values.startDate) ||
    !isValidDateString(values.endDate)
  ) {
    return "Enter a valid start and end date.";
  }
  if (compareDateStrings(values.endDate, values.startDate) < 0) {
    return "End date must be on or after the start date.";
  }
  if (compareDateStrings(values.startDate, todayUtc(now)) < 0) {
    return "Start date can't be in the past.";
  }
  if (daysBetweenInclusive(values.startDate, values.endDate) > MAX_LOAN_DAYS) {
    return `Loans can be at most ${MAX_LOAN_DAYS} days long.`;
  }
  return null;
}
