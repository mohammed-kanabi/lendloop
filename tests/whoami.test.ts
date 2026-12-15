import { describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import { ALICE, createTest, signIn } from "./helpers";

describe("whoami query", () => {
  test("returns null when signed out", async () => {
    const t = createTest();
    await expect(t.query(api.whoami.whoami, {})).resolves.toBeNull();
  });

  test("returns identity and Convex role when signed in", async () => {
    const t = createTest();
    const alice = await signIn(t, ALICE);
    const result = await alice.query(api.whoami.whoami, {});
    expect(result).toEqual({
      subject: ALICE.subject,
      name: ALICE.name,
      email: ALICE.email,
      role: "user",
      trustedLender: false,
    });
  });
});
