/**
 * Helper for manually calling the n8n → Convex HTTP endpoints with a valid
 * HMAC signature.
 *
 * Usage:
 *   node scripts/sign.ts GET  /n8n/overdue-loans
 *   node scripts/sign.ts POST /n8n/reminder-status '{"idempotencyKey":"...","loanId":"...","status":"sent"}'
 *   node scripts/sign.ts POST /n8n/reminder-status @body.json
 *   node scripts/sign.ts GET  /n8n/overdue-loans --send
 *
 * Environment:
 *   N8N_TO_CONVEX_SECRET  shared secret (same value as on the Convex deployment)
 *   CONVEX_SITE_URL       base URL (default: http://127.0.0.1:3211)
 *
 * Prints a ready-to-paste curl command. With --send it also executes the
 * request and prints the HTTP status and response body.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const send = args.includes("--send");
const positional = args.filter((arg) => arg !== "--send");
const [methodArg, pathArg, bodyArg] = positional;
const method = (methodArg ?? "").toUpperCase();

if (
  (method !== "GET" && method !== "POST") ||
  !pathArg ||
  !pathArg.startsWith("/")
) {
  console.error(
    "Usage: node scripts/sign.ts <GET|POST> <path> [jsonBody] [--send]",
  );
  process.exit(1);
}

const secret = process.env.N8N_TO_CONVEX_SECRET;
if (!secret) {
  console.error("N8N_TO_CONVEX_SECRET is not set in your shell environment.");
  process.exit(1);
}

const baseUrl = (process.env.CONVEX_SITE_URL ?? "http://127.0.0.1:3211").replace(
  /\/+$/,
  "",
);
let body = method === "POST" ? (bodyArg ?? "") : "";
if (body.startsWith("@")) {
  // Read the body from a file to avoid shell quoting issues (handy on Windows).
  body = readFileSync(body.slice(1), "utf8").trim();
}
if (method === "POST" && body.length > 0) {
  try {
    JSON.parse(body);
  } catch {
    console.error("Body must be valid JSON.");
    process.exit(1);
  }
}

const timestamp = String(Math.floor(Date.now() / 1000));
const signedContent = method === "GET" ? pathArg : body;
const signature =
  "sha256=" +
  createHmac("sha256", secret).update(`${timestamp}.${signedContent}`).digest("hex");

const url = `${baseUrl}${pathArg}`;
const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

const curlLines = [
  `curl -sS -X ${method} ${shellQuote(url)}`,
  `  -H 'X-LendLoop-Timestamp: ${timestamp}'`,
  `  -H 'X-LendLoop-Signature: ${signature}'`,
];
if (method === "POST") {
  curlLines.push(`  -H 'Content-Type: application/json'`);
  curlLines.push(`  -d ${shellQuote(body)}`);
}
console.log(curlLines.join(" \\\n"));

if (send) {
  const response = await fetch(url, {
    method,
    headers: {
      "X-LendLoop-Timestamp": timestamp,
      "X-LendLoop-Signature": signature,
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    body: method === "POST" ? body : undefined,
  });
  console.log(`\n→ HTTP ${response.status}`);
  console.log(await response.text());
  if (!response.ok) process.exit(1);
}
