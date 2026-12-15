import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const REPO_ROOT = resolve(import.meta.dirname, "..");

/** Minimal .env parser (KEY=VALUE lines; ignores comments and blanks). */
export function loadEnvFile(fileName: string): Record<string, string> {
  const path = resolve(REPO_ROOT, fileName);
  if (!existsSync(path)) return {};
  const values: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** `sha256=<hex HMAC-SHA256(secret, timestamp + "." + content)>` */
export function signContent(
  secret: string,
  timestamp: string | number,
  content: string,
): string {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${content}`)
    .digest("hex");
  return `sha256=${digest}`;
}

export interface HttpResult {
  status: number;
  text: string;
  json: unknown;
}

export async function sendSigned(options: {
  url: string;
  method: "GET" | "POST";
  secret: string;
  signedContent: string;
  body?: string;
  timestamp?: number;
  omitSignature?: boolean;
}): Promise<HttpResult> {
  const timestamp = options.timestamp ?? nowSeconds();
  const signature = signContent(options.secret, timestamp, options.signedContent);
  const headers: Record<string, string> = {
    "X-LendLoop-Timestamp": String(timestamp),
  };
  if (!options.omitSignature) headers["X-LendLoop-Signature"] = signature;
  if (options.method === "POST") headers["Content-Type"] = "application/json";

  const response = await fetch(options.url, {
    method: options.method,
    headers,
    body: options.method === "POST" ? options.body : undefined,
  });
  const text = await response.text();
  let json: unknown = undefined;
  try {
    json = text.length > 0 ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  return { status: response.status, text, json };
}

export interface CheckRow {
  name: string;
  pass: boolean;
  detail: string;
}

export class CheckTable {
  private rows: CheckRow[] = [];

  check(name: string, pass: boolean, detail: string): void {
    this.rows.push({ name, pass, detail });
  }

  print(title: string): boolean {
    const width = (label: string, selector: (row: CheckRow) => string) =>
      Math.max(label.length, ...this.rows.map((row) => selector(row).length));
    const nameWidth = width("CHECK", (row) => row.name);
    const statusWidth = 6;
    const line = "-".repeat(nameWidth + statusWidth + 50);
    console.log(`\n${title}`);
    console.log(line);
    console.log(
      `${"CHECK".padEnd(nameWidth)}  ${"RESULT".padEnd(statusWidth)}  DETAIL`,
    );
    console.log(line);
    for (const row of this.rows) {
      console.log(
        `${row.name.padEnd(nameWidth)}  ${(row.pass ? "PASS" : "FAIL").padEnd(
          statusWidth,
        )}  ${row.detail}`,
      );
    }
    console.log(line);
    const failed = this.rows.filter((row) => !row.pass);
    console.log(
      `${this.rows.length - failed.length}/${this.rows.length} checks passed`,
    );
    return failed.length === 0;
  }
}

export function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = "true";
    }
  }
  return args;
}
