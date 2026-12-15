/**
 * E2E test: n8n request-notification webhook security.
 *
 * Reads CONVEX_TO_N8N_SECRET from the gitignored .env.n8n (never printed) and
 * POSTs to the production webhook URL (default http://localhost:5678 — override
 * with N8N_WEBHOOK_BASE_URL to test through the tunnel).
 *
 * Usage: node scripts/e2e-webhook.ts
 */
import {
  CheckTable,
  loadEnvFile,
  nowSeconds,
  sendSigned,
} from "./e2e-utils.ts";

const env = loadEnvFile(".env.n8n");
const secret = process.env.CONVEX_TO_N8N_SECRET ?? env.CONVEX_TO_N8N_SECRET;
const baseUrl = (
  process.env.N8N_WEBHOOK_BASE_URL ??
  env.N8N_WEBHOOK_BASE_URL ??
  "http://localhost:5678"
).replace(/\/+$/, "");
const webhookUrl = `${baseUrl}/webhook/lendloop-request-notification`;

if (!secret) {
  console.error("CONVEX_TO_N8N_SECRET not found (set it in .env.n8n or the shell).");
  process.exit(1);
}

const runId = `e2e-webhook-${Date.now()}`;
const eventId = `${runId}-1`;

const payload = {
  eventId,
  type: "loan.requested",
  occurredAt: Date.now(),
  loan: {
    id: "e2e-loan",
    status: "pending",
    startDate: "2026-12-16",
    endDate: "2026-12-18",
  },
  tool: { name: "E2E Cordless Drill" },
  recipient: { firstName: "E2E", email: "e2e-recipient@lendloop.test" },
};
const body = JSON.stringify(payload);

function isOk(json: unknown, duplicate: boolean): boolean {
  if (typeof json !== "object" || json === null) return false;
  const value = json as { ok?: unknown; duplicate?: unknown };
  return value.ok === true && value.duplicate === duplicate;
}

const table = new CheckTable();
console.log(`Target: ${webhookUrl}`);
console.log(`Test eventId: ${eventId}`);

// 1. Valid signature → 200, duplicate:false
{
  const result = await sendSigned({
    url: webhookUrl,
    method: "POST",
    secret,
    signedContent: body,
    body,
  });
  table.check(
    "valid signature",
    result.status === 200 && isOk(result.json, false),
    `HTTP ${result.status} body=${result.text.slice(0, 80)}`,
  );
}

// 2. Tampered body → 401 (signature computed for the original body)
{
  const tampered = JSON.stringify({ ...payload, tool: { name: "Tampered" } });
  const result = await sendSigned({
    url: webhookUrl,
    method: "POST",
    secret,
    signedContent: body,
    body: tampered,
  });
  table.check("tampered body", result.status === 401, `HTTP ${result.status}`);
}

// 3. Timestamp 10 minutes old (correctly signed) → 401
{
  const result = await sendSigned({
    url: webhookUrl,
    method: "POST",
    secret,
    signedContent: body,
    body,
    timestamp: nowSeconds() - 600,
  });
  table.check(
    "stale timestamp (10 min old)",
    result.status === 401,
    `HTTP ${result.status}`,
  );
}

// 4. Same eventId again → 200 with duplicate:true (deduped, no second notify)
{
  const result = await sendSigned({
    url: webhookUrl,
    method: "POST",
    secret,
    signedContent: body,
    body,
  });
  table.check(
    "duplicate eventId deduped",
    result.status === 200 && isOk(result.json, true),
    `HTTP ${result.status} body=${result.text.slice(0, 80)}`,
  );
}

// 5. Wrong secret → 401
{
  const result = await sendSigned({
    url: webhookUrl,
    method: "POST",
    secret: `${secret}-wrong`,
    signedContent: body,
    body,
  });
  table.check("wrong secret", result.status === 401, `HTTP ${result.status}`);
}

// 6. No signature header → 401
{
  const result = await sendSigned({
    url: webhookUrl,
    method: "POST",
    secret,
    signedContent: body,
    body,
    omitSignature: true,
  });
  table.check("missing signature", result.status === 401, `HTTP ${result.status}`);
}

const passed = table.print("Webhook security checks (n8n side)");
console.log(
  `\nNote: ${eventId} was added to the workflow's static-data dedupe list (no Convex records created).`,
);
process.exit(passed ? 0 : 1);
