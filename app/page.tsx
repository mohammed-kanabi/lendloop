"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { ArrowRight, PackageOpen, ShieldCheck, Wrench } from "lucide-react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/Skeleton";
import { buttonClassName } from "@/components/buttonStyles";
import { CATEGORY_LABELS } from "@/lib/constants";

export default function Home() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-3">
          <Link
            href="/"
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
          >
            <Wrench className="h-5 w-5 text-emerald-600" aria-hidden />
            LendLoop
          </Link>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button type="button" className={buttonClassName("primary", "sm")}>
                Sign in
              </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <div className="flex items-center gap-3">
              <Link
                href="/dashboard"
                className={buttonClassName("primary", "sm")}
              >
                Go to dashboard
              </Link>
              <UserButton />
            </div>
          </Show>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-14">
        <section className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Neighborhood tool library
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            LendLoop
          </h1>
          <p className="mt-3 text-lg text-slate-600">
            Borrow what you need. Lend what you don&apos;t.
          </p>
          <div className="mt-6">
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button type="button" className={buttonClassName("primary")}>
                  Sign in to lend or borrow
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <Link href="/dashboard" className={buttonClassName("primary")}>
                Go to dashboard
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </Show>
          </div>
        </section>

        <section className="mt-16" aria-labelledby="public-tools-heading">
          <div>
            <h2
              id="public-tools-heading"
              className="text-xl font-semibold text-slate-900"
            >
              Tools in the neighborhood
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Sign in to see availability, meet your neighbors, and request a
              tool.
            </p>
          </div>

          <div className="mt-5">
            {tools === undefined ? (
              <div
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                role="status"
                aria-label="Loading tools"
              >
                {Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton key={index} className="h-14 w-full rounded-xl" />
                ))}
              </div>
            ) : tools.length === 0 ? (
              <EmptyState
                icon={<PackageOpen className="h-8 w-8" aria-hidden />}
                title="No tools listed yet"
                description="Be the first to share a tool with your neighbors."
                action={
                  <Show when="signed-out">
                    <SignInButton mode="modal">
                      <button type="button" className={buttonClassName("primary")}>
                        Sign in to lend a tool
                      </button>
                    </SignInButton>
                  </Show>
                }
              />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {tools.map((tool) => (
                  <li
                    key={tool._id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
                  >
                    <span className="truncate text-sm font-medium text-slate-900">
                      {tool.name}
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {CATEGORY_LABELS[tool.category]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row">
          <span>LendLoop · Borrow what you need. Lend what you don&apos;t.</span>
          <span>Notifications and overdue reminders powered by n8n.</span>
        </div>
      </footer>
    </div>
  );
}
