import { v, type Infer } from "convex/values";

export const ROLES = ["user", "admin"] as const;
export const CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export const CONDITIONS = ["new", "good", "fair", "worn"] as const;
export const LOAN_STATUSES = [
  "pending",
  "approved",
  "declined",
  "cancelled",
  "returned",
] as const;
export const EVENT_TYPES = [
  "loan.requested",
  "loan.approved",
  "loan.declined",
  "loan.cancelled",
  "loan.returned",
] as const;
export const AUTOMATION_KINDS = [
  "request_notification",
  "overdue_reminder",
  "workflow_error",
] as const;
export const AUTOMATION_STATUSES = ["queued", "sent", "failed"] as const;
export const OUTBOX_STATUSES = ["pending", "delivered", "failed"] as const;

export const MAX_LOAN_DAYS = 30;
export const MAX_TOOL_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MAX_WEBHOOK_ATTEMPTS = 5;

export const roleValidator = v.union(
  v.literal("user"),
  v.literal("admin"),
);
export const categoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("hand_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("cleaning"),
  v.literal("other"),
);
export const conditionValidator = v.union(
  v.literal("new"),
  v.literal("good"),
  v.literal("fair"),
  v.literal("worn"),
);
export const loanStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);
export const eventTypeValidator = v.union(
  v.literal("loan.requested"),
  v.literal("loan.approved"),
  v.literal("loan.declined"),
  v.literal("loan.cancelled"),
  v.literal("loan.returned"),
);
export const automationKindValidator = v.union(
  v.literal("request_notification"),
  v.literal("overdue_reminder"),
  v.literal("workflow_error"),
);
export const automationStatusValidator = v.union(
  v.literal("queued"),
  v.literal("sent"),
  v.literal("failed"),
);
export const outboxStatusValidator = v.union(
  v.literal("pending"),
  v.literal("delivered"),
  v.literal("failed"),
);

export const webhookPayloadValidator = v.object({
  eventId: v.string(),
  type: eventTypeValidator,
  occurredAt: v.number(),
  loan: v.object({
    id: v.id("loans"),
    status: loanStatusValidator,
    startDate: v.string(),
    endDate: v.string(),
  }),
  tool: v.object({ name: v.string() }),
  recipient: v.object({ firstName: v.string(), email: v.string() }),
});

export type Role = (typeof ROLES)[number];
export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];
export type LoanStatus = (typeof LOAN_STATUSES)[number];
export type EventType = (typeof EVENT_TYPES)[number];
export type AutomationKind = (typeof AUTOMATION_KINDS)[number];
export type AutomationStatus = (typeof AUTOMATION_STATUSES)[number];
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];
export type WebhookPayload = Infer<typeof webhookPayloadValidator>;
