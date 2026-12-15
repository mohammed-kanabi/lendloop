const encoder = new TextEncoder();
const SIGNATURE_PREFIX = "sha256=";
const TIMESTAMP_PATTERN = /^\d{1,12}$/;
const HEX_PATTERN = /^[0-9a-f]+$/i;

export const DEFAULT_TIMESTAMP_TOLERANCE_SECONDS = 300;

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !HEX_PATTERN.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function importHmacKey(
  secret: string,
  usage: "sign" | "verify",
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

/** HMAC-SHA256 over `message`, returned as lowercase hex. */
export async function hmacSha256Hex(
  secret: string,
  message: string,
): Promise<string> {
  const key = await importHmacKey(secret, "sign");
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message),
  );
  return bytesToHex(new Uint8Array(signature));
}

/** Signs `timestamp + "." + body` (the protocol used in both directions). */
export async function signPayload(
  secret: string,
  timestamp: string | number,
  body: string,
): Promise<string> {
  return hmacSha256Hex(secret, `${timestamp}.${body}`);
}

export function formatSignatureHeader(hexSignature: string): string {
  return `${SIGNATURE_PREFIX}${hexSignature}`;
}

export interface VerifySignatureOptions {
  secret: string;
  timestamp: string;
  body: string;
  signature: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}

/**
 * Verifies `sha256=<hex HMAC-SHA256(secret, timestamp + "." + body)>` using
 * Web Crypto's constant-time `verify`, and rejects stale/future timestamps.
 */
export async function verifyHmacSignature({
  secret,
  timestamp,
  body,
  signature,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = DEFAULT_TIMESTAMP_TOLERANCE_SECONDS,
}: VerifySignatureOptions): Promise<boolean> {
  if (!secret || !TIMESTAMP_PATTERN.test(timestamp)) return false;
  const timestampNumber = Number(timestamp);
  if (
    !Number.isFinite(timestampNumber) ||
    Math.abs(nowSeconds - timestampNumber) > toleranceSeconds
  ) {
    return false;
  }
  if (!signature.startsWith(SIGNATURE_PREFIX)) return false;
  const provided = hexToBytes(signature.slice(SIGNATURE_PREFIX.length));
  if (!provided || provided.length !== 32) return false;

  try {
    const key = await importHmacKey(secret, "verify");
    return await crypto.subtle.verify(
      "HMAC",
      key,
      provided,
      encoder.encode(`${timestamp}.${body}`),
    );
  } catch {
    return false;
  }
}
