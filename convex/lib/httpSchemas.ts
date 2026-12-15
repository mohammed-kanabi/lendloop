import { z } from "zod";

export const MAX_HTTP_BODY_BYTES = 8 * 1024;

const shortString = (max: number) => z.string().trim().min(1).max(max);

/** POST /n8n/reminder-status — `.strict()` rejects unknown fields. */
export const reminderStatusSchema = z
  .object({
    idempotencyKey: shortString(200),
    loanId: shortString(64),
    status: z.enum(["sent", "failed"]),
    detail: z.string().max(1000).optional(),
  })
  .strict();

export const workflowErrorSchema = z
  .object({
    workflowName: shortString(200),
    executionId: shortString(200),
    nodeName: shortString(200),
    message: z.string().max(4000),
  })
  .strict();

export type ReminderStatusInput = z.infer<typeof reminderStatusSchema>;
export type WorkflowErrorInput = z.infer<typeof workflowErrorSchema>;

/** Collapses a zod error into a short, detail-free message. */
export function describeZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const path = issue.path.join(".");
  return path ? `Invalid field: ${path}` : "Invalid request body";
}
