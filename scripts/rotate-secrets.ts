/**
 * Rotates the two HMAC secrets shared between Convex and n8n.
 *
 *  - generates two new 32-byte hex secrets with node:crypto
 *  - updates CONVEX_TO_N8N_SECRET and N8N_TO_CONVEX_SECRET in .env.n8n
 *    (all other lines in the file are left untouched)
 *  - sets the same values on the Convex deployment via `npx convex env set`
 *    (child_process with an args array — never a shell string, output captured)
 *  - prints only "rotated ✅" and the first 8 hex chars of each value's SHA-256
 *
 * Usage:
 *   node scripts/rotate-secrets.ts            # rotate both secrets
 *   node scripts/rotate-secrets.ts --verify   # compare hashes (.env.n8n vs Convex)
 *
 * After rotating, recreate n8n so it picks up the new env values:
 *   docker compose up -d --force-recreate
 *
 * Secrets are never printed, echoed, or logged.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const ENV_PATH = resolve(REPO_ROOT, ".env.n8n");
const CONVEX_CLI = resolve(REPO_ROOT, "node_modules", "convex", "bin", "main.js");
const SECRET_NAMES = ["CONVEX_TO_N8N_SECRET", "N8N_TO_CONVEX_SECRET"] as const;

type SecretName = (typeof SECRET_NAMES)[number];

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function readEnvValue(name: SecretName): string | null {
  if (!existsSync(ENV_PATH)) return null;
  const match = new RegExp(`^\\s*${name}\\s*=\\s*(.*?)\\s*$`, "m").exec(
    readFileSync(ENV_PATH, "utf8"),
  );
  return match && match[1].length > 0 ? match[1] : null;
}

function setEnvValue(content: string, name: SecretName, value: string): string {
  const pattern = new RegExp(`^\\s*${name}\\s*=.*$`, "m");
  if (pattern.test(content)) {
    return content.replace(pattern, `${name}=${value}`);
  }
  const separator = content.length === 0 || content.endsWith("\n") ? "" : "\n";
  return `${content}${separator}${name}=${value}\n`;
}

/** Removes any accidental echo of a secret from captured error text. */
function scrub(text: string, secrets: string[]): string {
  let safe = text;
  for (const secret of secrets) safe = safe.replaceAll(secret, "[redacted]");
  return safe.slice(0, 300).trim();
}

function convexEnvSet(name: SecretName, value: string): void {
  const result = spawnSync(
    process.execPath,
    [CONVEX_CLI, "env", "set", name, value],
    { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  if (result.status !== 0) {
    const detail = scrub(`${result.stderr ?? ""} ${result.stdout ?? ""}`, [value]);
    throw new Error(`convex env set failed for ${name}: ${detail}`);
  }
}

function convexEnvGet(name: SecretName): string | null {
  const result = spawnSync(process.execPath, [CONVEX_CLI, "env", "get", name], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) return null;
  const output = `${result.stdout ?? ""}`;
  // Secrets are 32-byte hex strings; extract without ever printing the output.
  const match = /[0-9a-f]{64}/.exec(output);
  return match ? match[0] : null;
}

function rotate(): void {
  if (!existsSync(ENV_PATH)) {
    throw new Error(".env.n8n not found — copy .env.n8n.example and fill it in first.");
  }

  const generated = new Map<SecretName, string>();
  for (const name of SECRET_NAMES) {
    generated.set(name, randomBytes(32).toString("hex"));
  }

  // Push to Convex first; only write the local file once Convex accepted both.
  for (const name of SECRET_NAMES) {
    convexEnvSet(name, generated.get(name)!);
  }

  let content = readFileSync(ENV_PATH, "utf8");
  for (const name of SECRET_NAMES) {
    content = setEnvValue(content, name, generated.get(name)!);
  }
  writeFileSync(ENV_PATH, content, "utf8");

  console.log("rotated ✅");
  for (const name of SECRET_NAMES) {
    console.log(`${name} sha256:${sha256Hex(generated.get(name)!).slice(0, 8)}`);
  }
  console.log(
    "Next: restart n8n so it loads the new values → docker compose up -d --force-recreate",
  );
}

function verify(): boolean {
  let ok = true;
  for (const name of SECRET_NAMES) {
    const local = readEnvValue(name);
    const remote = convexEnvGet(name);
    if (!local || !remote) {
      console.log(
        `${name}: MISSING (env.n8n=${local ? "set" : "unset"}, convex=${remote ? "set" : "unset"})`,
      );
      ok = false;
      continue;
    }
    const localHash = sha256Hex(local);
    const remoteHash = sha256Hex(remote);
    const match = localHash === remoteHash;
    if (!match) ok = false;
    console.log(
      `${name}: env.n8n sha256:${localHash.slice(0, 8)} convex sha256:${remoteHash.slice(0, 8)} match=${match}`,
    );
  }
  return ok;
}

try {
  if (process.argv.includes("--verify")) {
    process.exit(verify() ? 0 : 1);
  }
  rotate();
} catch (error) {
  console.error(
    `rotation failed: ${error instanceof Error ? error.message : "unknown error"}`,
  );
  process.exit(1);
}
