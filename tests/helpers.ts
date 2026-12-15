import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { expect } from "vitest";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

export function createTest() {
  return convexTest(schema, modules);
}

export type TestBackend = ReturnType<typeof createTest>;

export interface TestPerson {
  subject: string;
  name: string;
  email: string;
}

export const ALICE: TestPerson = {
  subject: "user_alice",
  name: "Alice Anderson",
  email: "alice@example.com",
};
export const BOB: TestPerson = {
  subject: "user_bob",
  name: "Bob Brown",
  email: "bob@example.com",
};
export const CAROL: TestPerson = {
  subject: "user_carol",
  name: "Carol Clark",
  email: "carol@example.com",
};
export const DANA: TestPerson = {
  subject: "user_dana",
  name: "Dana Diaz",
  email: "dana@example.com",
};

/** Creates an authenticated test client and stores the user in Convex. */
export async function signIn(t: TestBackend, person: TestPerson) {
  const as = t.withIdentity({
    subject: person.subject,
    name: person.name,
    email: person.email,
    issuer: "https://clerk.test",
  });
  await as.mutation(api.users.store, {});
  return as;
}

export async function expectConvexErrorCode(
  promise: Promise<unknown>,
  code: string,
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ConvexError);
    const data = (error as ConvexError<{ code?: string }>).data;
    expect(data?.code).toBe(code);
    return;
  }
  throw new Error(`Expected ConvexError with code ${code}`);
}

export const TOOL_INPUT = {
  name: "Cordless Drill",
  category: "power_tools" as const,
  condition: "good" as const,
  description: "18V drill with two batteries.",
};

export async function seedTool(
  t: TestBackend,
  owner: TestPerson = ALICE,
): Promise<Id<"tools">> {
  const as = await signIn(t, owner);
  return await as.mutation(api.tools.create, TOOL_INPUT);
}

export async function userIdFor(
  t: TestBackend,
  email: string,
): Promise<Id<"users">> {
  const user = await t.run(async (ctx) =>
    ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique(),
  );
  if (!user) throw new Error(`No user for ${email}`);
  return user._id;
}
