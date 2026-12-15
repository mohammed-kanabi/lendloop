"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import {
  ArrowRight,
  BellRing,
  CalendarCheck,
  PackageOpen,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { CategoryIcon } from "@/components/CategoryIcon";
import { EmptyState } from "@/components/EmptyState";
import { LogoMark } from "@/components/LogoMark";
import { Skeleton } from "@/components/Skeleton";
import { buttonClassName } from "@/components/buttonStyles";
import { CATEGORY_LABELS } from "@/lib/constants";

const STEPS = [
  {
    icon: Wrench,
    title: "List a tool",
    text: "Share the drill, ladder or tent sitting in your garage.",
  },
  {
    icon: CalendarCheck,
    title: "Request dates",
    text: "Neighbors ask for the days they need. You approve or decline.",
  },
  {
    icon: BellRing,
    title: "Return & get reminded",
    text: "Automatic notifications and overdue reminders keep loans on track.",
  },
] as const;

export default function Home() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <LogoMark />
            LendLoop
          </Link>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button type="button" className={buttonClassName("secondary", "sm")}>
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

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div
            className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-[28rem] max-w-4xl rounded-full bg-linear-to-r from-brand-200/60 via-violet-200/50 to-sky-200/40 blur-3xl"
            aria-hidden
          />
          <div className="relative mx-auto max-w-3xl px-4 pb-16 pt-20 text-center sm:pt-28">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-white/80 px-3 py-1 text-xs font-semibold text-brand-700 shadow-sm">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Neighborhood tool library
            </span>
            <h1 className="mt-6 text-5xl font-extrabold tracking-tight text-slate-900 sm:text-6xl">
              Lend<span className="bg-linear-to-r from-brand-600 to-accent-600 bg-clip-text text-transparent">Loop</span>
            </h1>
            <p className="mt-5 text-xl text-slate-600 sm:text-2xl">
              Borrow what you need. Lend what you don&apos;t.
            </p>
            <div className="mt-9 flex justify-center">
              <Show when="signed-out">
                <SignInButton mode="modal">
                  <button
                    type="button"
                    className={buttonClassName("primary", "md", "h-12 px-6 text-base")}
                  >
                    Sign in to lend or borrow
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </button>
                </SignInButton>
              </Show>
              <Show when="signed-in">
                <Link
                  href="/dashboard"
                  className={buttonClassName("primary", "md", "h-12 px-6 text-base")}
                >
                  Go to dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </Show>
            </div>
          </div>

          <ol className="relative mx-auto grid max-w-5xl gap-4 px-4 pb-6 sm:grid-cols-3">
            {STEPS.map((step, index) => (
              <li
                key={step.title}
                className="rounded-xl border border-slate-200/80 bg-white/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                    <step.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Step {index + 1}
                  </span>
                </div>
                <h2 className="mt-4 font-semibold text-slate-900">{step.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">
                  {step.text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section
          className="mx-auto w-full max-w-6xl px-4 py-16"
          aria-labelledby="public-tools-heading"
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="public-tools-heading"
                className="text-2xl font-bold tracking-tight text-slate-900"
              >
                Available now
              </h2>
              <p className="mt-1.5 text-sm text-slate-500">
                Sign in to see details, meet your neighbors, and request a tool.
              </p>
            </div>
            {tools && tools.length > 0 ? (
              <span className="text-sm font-medium text-slate-500">
                {tools.length} {tools.length === 1 ? "tool" : "tools"}
              </span>
            ) : null}
          </div>

          <div className="mt-6">
            {tools === undefined ? (
              <div
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                role="status"
                aria-label="Loading tools"
              >
                {Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton key={index} className="h-[4.5rem] w-full rounded-xl" />
                ))}
              </div>
            ) : tools.length === 0 ? (
              <EmptyState
                icon={<PackageOpen className="h-7 w-7" aria-hidden />}
                title="No tools available right now"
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
                    className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-brand-200 hover:shadow-md hover:shadow-brand-600/5"
                  >
                    <CategoryIcon category={tool.category} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {tool.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {CATEGORY_LABELS[tool.category]}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-slate-500 sm:flex-row">
          <span className="flex items-center gap-2 font-medium text-slate-700">
            <LogoMark />
            LendLoop · Borrow what you need. Lend what you don&apos;t.
          </span>
          <span>Notifications and overdue reminders powered by n8n.</span>
        </div>
      </footer>
    </div>
  );
}
