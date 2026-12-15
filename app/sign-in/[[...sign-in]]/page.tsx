import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { AuthShell } from "@/components/AuthShell";
import { clerkFormAppearance } from "@/lib/clerkAppearance";

export const metadata: Metadata = { title: "Sign in · LendLoop" };

export default function SignInPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to borrow, lend and manage your requests."
    >
      <SignIn appearance={clerkFormAppearance} />
    </AuthShell>
  );
}
