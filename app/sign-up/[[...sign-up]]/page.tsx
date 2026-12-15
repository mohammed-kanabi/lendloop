import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";
import { AuthShell } from "@/components/AuthShell";
import { clerkFormAppearance } from "@/lib/clerkAppearance";

export const metadata: Metadata = { title: "Create your account · LendLoop" };

export default function SignUpPage() {
  return (
    <AuthShell
      title="Join your neighbors"
      subtitle="Create a free account to start lending and borrowing tools."
    >
      <SignUp appearance={clerkFormAppearance} />
    </AuthShell>
  );
}
