// Fails if any exported n8n workflow contains a secret value or hardcoded URL.
// Usage: node scripts/check-workflow-secrets.mjs
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const WORKFLOW_DIR = "n8n/workflows";
const ENV_FILES = [".env.n8n", ".env.local", ".env"];
const SECRET_KEY_PATTERN = /(SECRET|KEY|TOKEN|PASSWORD|WEBHOOK_URL)/i;

const findings = [];

const secretValues = new Set();
for (const file of ENV_FILES) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const [, name, value] = match;
    if (value.length >= 8 && SECRET_KEY_PATTERN.test(name)) secretValues.add(value);
  }
}

const patterns = [
  { name: "Clerk key", regex: /\b(sk|pk)_(test|live)_[A-Za-z0-9]+/ },
  { name: "Hardcoded URL", regex: /https?:\/\/(?!localhost\b)[a-z0-9.-]+\.[a-z]{2,}/i },
  { name: "Discord webhook URL", regex: /discord(?:app)?\.com\/api\/webhooks/i },
  { name: "Secret-like assignment", regex: /(SECRET|ENCRYPTION_KEY|API_KEY)\s*[:=]\s*["'][^"']{8,}/ },
];

for (const file of readdirSync(WORKFLOW_DIR).filter((f) => f.endsWith(".json"))) {
  const content = readFileSync(join(WORKFLOW_DIR, file), "utf8");
  for (const { name, regex } of patterns) {
    if (regex.test(content)) findings.push(`${file}: ${name}`);
  }
  for (const value of secretValues) {
    if (content.includes(value)) findings.push(`${file}: contains a value from local env files`);
  }
}

if (findings.length > 0) {
  console.error("Workflow secret scan failed:");
  for (const finding of findings) console.error(` - ${finding}`);
  process.exit(1);
}
console.log("Workflow secret scan passed: no secrets or hardcoded URLs found.");
