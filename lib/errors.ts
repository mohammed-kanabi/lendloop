import { ConvexError } from "convex/values";

const ERROR_MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: "Please sign in to continue.",
  FORBIDDEN: "You don't have permission to do that.",
  NOT_FOUND: "That item no longer exists.",
  TOOL_REMOVED: "This listing has been removed.",
  TOOL_UNAVAILABLE: "This tool is no longer available.",
  CANNOT_BORROW_OWN_TOOL: "You can't request to borrow your own tool.",
  INVALID_DATES: "Enter a valid start and end date.",
  INVALID_DATE_RANGE: "End date must be on or after the start date.",
  START_DATE_IN_PAST: "Start date can't be in the past.",
  LOAN_TOO_LONG: "Loans can be at most 30 days long.",
  DATES_UNAVAILABLE: "Those dates overlap an already approved loan.",
  DUPLICATE_REQUEST: "You already have a pending request for these dates.",
  INVALID_TOOL_NAME: "Tool name must be between 1 and 80 characters.",
  DESCRIPTION_TOO_LONG: "Description must be 500 characters or fewer.",
  OVERLAPPING_LOAN: "Another approved loan already covers those dates.",
  INVALID_STATE: "That loan has already been updated. Refresh and try again.",
};

export function friendlyError(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as { code?: unknown } | undefined;
    if (data && typeof data.code === "string" && ERROR_MESSAGES[data.code]) {
      return ERROR_MESSAGES[data.code];
    }
  }
  if (
    error instanceof Error &&
    error.message === "Not authenticated"
  ) {
    return ERROR_MESSAGES.UNAUTHENTICATED;
  }
  return "Something went wrong. Please try again.";
}
