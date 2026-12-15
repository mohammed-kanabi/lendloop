import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction, type ActionCtx } from "./_generated/server";
import { verifyHmacSignature } from "./lib/hmac";
import {
  describeZodError,
  MAX_HTTP_BODY_BYTES,
  reminderStatusSchema,
  workflowErrorSchema,
} from "./lib/httpSchemas";
import { truncate } from "./lib/sanitize";

const http = httpRouter();

const TIMESTAMP_HEADER = "x-lendloop-timestamp";
const SIGNATURE_HEADER = "x-lendloop-signature";

function unauthorized(): Response {
  return new Response("Unauthorized", { status: 401 });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function getSecret(): string | null {
  const secret = process.env.N8N_TO_CONVEX_SECRET;
  return secret && secret.length > 0 ? secret : null;
}

async function verifyRequest(
  request: Request,
  signedContent: string,
): Promise<boolean> {
  const secret = getSecret();
  if (!secret) return false;
  const timestamp = request.headers.get(TIMESTAMP_HEADER);
  const signature = request.headers.get(SIGNATURE_HEADER);
  if (!timestamp || !signature) return false;
  return await verifyHmacSignature({
    secret,
    timestamp,
    body: signedContent,
    signature,
  });
}

async function readBoundedBody(request: Request): Promise<string | null> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (!Number.isFinite(declared) || declared > MAX_HTTP_BODY_BYTES) {
      return null;
    }
  }
  const text = await request.text();
  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > MAX_HTTP_BODY_BYTES) return null;
  return text;
}

/** GET /n8n/overdue-loans — n8n signs `timestamp + "." + pathAndQuery`. */
http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx: ActionCtx, request: Request) => {
    const url = new URL(request.url);
    const pathAndQuery = `${url.pathname}${url.search}`;
    if (!(await verifyRequest(request, pathAndQuery))) {
      return unauthorized();
    }
    const loans = await ctx.runQuery(internal.automation.getOverdueLoans, {});
    return jsonResponse(loans);
  }),
});

/** POST /n8n/reminder-status — n8n signs the raw JSON body. */
http.route({
  path: "/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx: ActionCtx, request: Request) => {
    const rawBody = await readBoundedBody(request);
    if (rawBody === null) {
      return new Response("Payload Too Large", { status: 413 });
    }
    if (!(await verifyRequest(request, rawBody))) {
      return unauthorized();
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
    const parsed = reminderStatusSchema.safeParse(parsedBody);
    if (!parsed.success) {
      return jsonResponse({ error: describeZodError(parsed.error) }, 400);
    }

    try {
      const result = await ctx.runMutation(
        internal.automation.upsertReminderStatus,
        {
          idempotencyKey: parsed.data.idempotencyKey,
          loanId: parsed.data.loanId as Id<"loans">,
          status: parsed.data.status,
          detail: parsed.data.detail
            ? truncate(parsed.data.detail, 500)
            : undefined,
        },
      );
      if (!result.ok) {
        return jsonResponse({ error: "Unknown loan" }, 404);
      }
      return jsonResponse({ ok: true, duplicate: result.duplicate });
    } catch {
      return jsonResponse({ error: "Invalid loan reference" }, 400);
    }
  }),
});

/** POST /n8n/workflow-error — n8n error workflow reports failures here. */
http.route({
  path: "/n8n/workflow-error",
  method: "POST",
  handler: httpAction(async (ctx: ActionCtx, request: Request) => {
    const rawBody = await readBoundedBody(request);
    if (rawBody === null) {
      return new Response("Payload Too Large", { status: 413 });
    }
    if (!(await verifyRequest(request, rawBody))) {
      return unauthorized();
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
    const parsed = workflowErrorSchema.safeParse(parsedBody);
    if (!parsed.success) {
      return jsonResponse({ error: describeZodError(parsed.error) }, 400);
    }

    const idempotencyKey = truncate(
      `workflow-error:${parsed.data.executionId}:${parsed.data.nodeName}`,
      200,
    );
    const result = await ctx.runMutation(
      internal.automation.recordWorkflowError,
      {
        idempotencyKey,
        workflowName: truncate(parsed.data.workflowName, 200),
        executionId: truncate(parsed.data.executionId, 200),
        nodeName: truncate(parsed.data.nodeName, 200),
        message: truncate(parsed.data.message, 1000),
      },
    );
    return jsonResponse({ ok: true, duplicate: result.duplicate });
  }),
});

export default http;
