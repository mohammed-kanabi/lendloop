import { describe, expect, test } from "vitest";
import {
  formatSignatureHeader,
  signPayload,
  verifyHmacSignature,
} from "../convex/lib/hmac";

const SECRET = "test-shared-secret-value";

describe("HMAC signing and verification", () => {
  test("valid signature passes", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ hello: "world" });
    const signature = formatSignatureHeader(
      await signPayload(SECRET, timestamp, body),
    );

    await expect(
      verifyHmacSignature({ secret: SECRET, timestamp, body, signature }),
    ).resolves.toBe(true);
  });

  test("tampered body fails", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ hello: "world" });
    const signature = formatSignatureHeader(
      await signPayload(SECRET, timestamp, body),
    );

    await expect(
      verifyHmacSignature({
        secret: SECRET,
        timestamp,
        body: JSON.stringify({ hello: "tampered" }),
        signature,
      }),
    ).resolves.toBe(false);
  });

  test("stale timestamp fails", async () => {
    const now = Math.floor(Date.now() / 1000);
    const staleTimestamp = String(now - 301);
    const body = "{}";
    const signature = formatSignatureHeader(
      await signPayload(SECRET, staleTimestamp, body),
    );

    await expect(
      verifyHmacSignature({
        secret: SECRET,
        timestamp: staleTimestamp,
        body,
        signature,
        nowSeconds: now,
      }),
    ).resolves.toBe(false);
  });

  test("timestamp within the window passes", async () => {
    const now = Math.floor(Date.now() / 1000);
    const timestamp = String(now - 299);
    const body = "{}";
    const signature = formatSignatureHeader(
      await signPayload(SECRET, timestamp, body),
    );

    await expect(
      verifyHmacSignature({
        secret: SECRET,
        timestamp,
        body,
        signature,
        nowSeconds: now,
      }),
    ).resolves.toBe(true);
  });

  test("wrong secret fails", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "{}";
    const signature = formatSignatureHeader(
      await signPayload("a-different-secret", timestamp, body),
    );

    await expect(
      verifyHmacSignature({ secret: SECRET, timestamp, body, signature }),
    ).resolves.toBe(false);
  });

  test("malformed signatures fail without throwing", async () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "{}";

    for (const signature of [
      "",
      "sha256=",
      "sha256=zzzz",
      "not-a-signature",
      "sha256=abcd",
    ]) {
      await expect(
        verifyHmacSignature({ secret: SECRET, timestamp, body, signature }),
      ).resolves.toBe(false);
    }
  });
});
