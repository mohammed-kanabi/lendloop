/**
 * E2E test: Convex HTTP endpoints (n8n → Convex direction).
 *
 * Reads N8N_TO_CONVEX_SECRET and CONVEX_SITE_URL from the gitignored .env.n8n
 * (never printed). Requires an existing loan id (from dev:seedE2E) for the
 * reminder-status test.
 *
 * Usage:
 *   node scripts/e2e-convex-http.ts --loan-id <loanId> [--overdue-loan-id <id>] [--no-state]
 *
 * Test records are marked with idempotency keys prefixed "e2e-http-<runId>" and
 * can be removed with `npx convex run dev:cleanupE2E` (needs ALLOW_DEV_SEED=true).
 */
import { execSync } from "node:child_process";
import {
  CheckTable,
  loadEnvFile,
  nowSeconds,
  parseArgs,
  REPO_ROOT,
  sendSigned,
} from "./e2e-utils.ts";

interface E2EState {
  events: Array<{ idempotencyKey: string; kind: string; status: string }>;
}

const args = parseArgs(process.argv.slice(2));
const env = loadEnvFile(".env.n8n");
const secret = process.env.N8N_TO_CONVEX_SECRET ?? env.N8N_TO_CONVEX_SECRET;
const siteUrl = (
  process.env.CONVEX_SITE_URL ??
  env.CONVEX_SITE_URL ??
  ""
).replace(/\/+$/, "");
const loanId = args["loan-id"];
const overdueLoanId = args["overdue-loan-id"];

if (!secret || !siteUrl) {
  console.error("N8N_TO_CONVEX_SECRET / CONVEX_SITE_URL missing (.env.n8n or shell).");
  process.exit(1);
}
if (!loanId) {
  console.error("Usage: node scripts/e2e-convex-http.ts --loan-id <loanId> [--overdue-loan-id <id>]");
  process.exit(1);
}

const runId = `e2e-http-${Date.now()}`;
const table = new CheckTable();
console.log(`Target: ${siteUrl}`);

const overduePath = "/n8n/overdue-loans";
const reminderPath = "/n8n/reminder-status";
const errorPath = "/n8n/workflow-error";

// 1. Unsigned GET → 401
{
  const response = await fetch(`${siteUrl}${overduePath}`);
  table.check("GET overdue-loans unsigned", response.status === 401, `HTTP ${response.status}`);
}

// 2. Signed GET → 200 + array (and includes the seeded overdue loan if given)
{
  const result = await sendSigned({
    url: `${siteUrl}${overduePath}`,
    method: "GET",
    secret,
    signedContent: overduePath,
  });
  let detail = `HTTP ${result.status}`;
  let pass = result.status === 200 && Array.isArray(result.json);
  if (pass) {
    const list = result.json as Array<Record<string, unknown>>;
    detail = `HTTP ${result.status} count=${list.length}`;
    if (overdueLoanId) {
      const match = list.find((row) => row.loanId === overdueLoanId);
      const expectedKey = `${overdueLoanId}:${new Date().toISOString().slice(0, 10)}`;
      pass = match?.idempotencyKey === expectedKey;
      detail += match
        ? ` overdueLoan present (${Object.keys(match).length} fields)`
        : " overdueLoan NOT present";
    }
  }
  table.check("GET overdue-loans signed", pass, detail);
}

// 3. Signed reminder-status, first call → ok:true, duplicate:false
{
  const reminderKey = `${runId}:reminder`;
  const body = JSON.stringify({
    idempotencyKey: reminderKey,
    loanId,
    status: "sent",
    detail: `E2E test reminder ${runId}`,
  });
  const result = await sendSigned({
    url: `${siteUrl}${reminderPath}`,
    method: "POST",
    secret,
    signedContent: body,
    body,
  });
  const json = result.json as { ok?: boolean; duplicate?: boolean } | undefined;
  table.check(
    "POST reminder-status first call",
    result.status === 200 && json?.ok === true && json?.duplicate === false,
    `HTTP ${result.status} body=${result.text.slice(0, 80)}`,
  );

  // 4. Same idempotencyKey again → duplicate:true (one record only)
  const second = await sendSigned({
    url: `${siteUrl}${reminderPath}`,
    method: "POST",
    secret,
    signedContent: body,
    body,
  });
  const secondJson = second.json as { ok?: boolean; duplicate?: boolean } | undefined;
  table.check(
    "POST reminder-status duplicate",
    second.status === 200 && secondJson?.ok === true && secondJson?.duplicate === true,
    `HTTP ${second.status} body=${second.text.slice(0, 80)}`,
  );
}

// 5. Signed workflow-error → 200, duplicate:false; repeat → duplicate:true
{
  const body = JSON.stringify({
    workflowName: `E2E workflow ${runId}`,
    executionId: runId,
    nodeName: "E2E node",
    message: "E2E synthetic workflow error (contains an email: e2e-person@lendloop.test)",
  });
  const first = await sendSigned({
    url: `${siteUrl}${errorPath}`,
    method: "POST",
    secret,
    signedContent: body,
    body,
  });
  const firstJson = first.json as { ok?: boolean; duplicate?: boolean } | undefined;
  table.check(
    "POST workflow-error first call",
    first.status === 200 && firstJson?.ok === true && firstJson?.duplicate === false,
    `HTTP ${first.status} body=${first.text.slice(0, 80)}`,
  );

  const second = await sendSigned({
    url: `${siteUrl}${errorPath}`,
    method: "POST",
    secret,
    signedContent: body,
    body,
  });
  const secondJson = second.json as { ok?: boolean; duplicate?: boolean } | undefined;
  table.check(
    "POST workflow-error duplicate",
    second.status === 200 && secondJson?.ok === true && secondJson?.duplicate === true,
    `HTTP ${second.status} body=${second.text.slice(0, 80)}`,
  );
}

// 6. Unknown field rejected (strict zod) → 400
{
  const body = JSON.stringify({
    idempotencyKey: `${runId}:strict`,
    loanId,
    status: "sent",
    unexpectedField: true,
  });
  const result = await sendSigned({
    url: `${siteUrl}${reminderPath}`,
    method: "POST",
    secret,
    signedContent: body,
    body,
  });
  table.check("unknown field rejected", result.status === 400, `HTTP ${result.status}`);
}

// 7. Stale timestamp on POST → 401
{
  const body = JSON.stringify({ idempotencyKey: `${runId}:stale`, loanId, status: "sent" });
  const result = await sendSigned({
    url: `${siteUrl}${reminderPath}`,
    method: "POST",
    secret,
    signedContent: body,
    body,
    timestamp: nowSeconds() - 600,
  });
  table.check("stale timestamp rejected", result.status === 401, `HTTP ${result.status}`);
}

// 8. Verify persisted records via dev:e2eState (needs ALLOW_DEV_SEED=true on the deployment)
if (args["no-state"] !== "true") {
  try {
    const raw = execSync(
      "npx convex run dev:e2eState",
      { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    const state = JSON.parse(raw.slice(start, end + 1)) as E2EState;

    const reminderEvents = state.events.filter(
      (event) => event.idempotencyKey === `${runId}:reminder`,
    );
    table.check(
      "reminder event stored once (kind=overdue_reminder, status=sent)",
      reminderEvents.length === 1 &&
        reminderEvents[0].kind === "overdue_reminder" &&
        reminderEvents[0].status === "sent",
      `matching rows=${reminderEvents.length}`,
    );

    const errorEvents = state.events.filter(
      (event) => event.idempotencyKey === `workflow-error:${runId}:E2E node`,
    );
    table.check(
      "workflow-error event visible (kind=workflow_error, status=failed)",
      errorEvents.length === 1 &&
        errorEvents[0].kind === "workflow_error" &&
        errorEvents[0].status === "failed",
      `matching rows=${errorEvents.length}`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    table.check(
      "persisted records verified via dev:e2eState",
      false,
      `could not read dev:e2eState (is ALLOW_DEV_SEED=true set?): ${message.slice(0, 120)}`,
    );
  }
}

const passed = table.print("Convex HTTP endpoint checks (n8n → Convex)");
console.log(
  `\nTest records are marked with keys prefixed "${runId}". Clean up with: npx convex run dev:cleanupE2E (requires ALLOW_DEV_SEED=true).`,
);
process.exit(passed ? 0 : 1);
