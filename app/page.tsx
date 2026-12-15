"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import {
  ArrowRight,
  BellRing,
  CalendarCheck,
  CheckCircle2,
  Check,
  Lock,
  PackageOpen,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { CategoryIcon } from "@/components/CategoryIcon";
import { EmptyState } from "@/components/EmptyState";
import { LogoMark } from "@/components/LogoMark";
import { Reveal } from "@/components/Reveal";
import { Skeleton } from "@/components/Skeleton";
import { buttonClassName } from "@/components/buttonStyles";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/constants";

const STEPS = [
  {
    icon: Wrench,
    title: "List a tool",
    text: "Add the drill, ladder or tent sitting in your garage in under a minute.",
  },
  {
    icon: CalendarCheck,
    title: "Request dates",
    text: "Neighbors ask for the days they need. You approve or decline each request.",
  },
  {
    icon: BellRing,
    title: "Return & get reminded",
    text: "Status updates and overdue reminders are sent automatically.",
  },
] as const;

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Trusted Lenders",
    text: "Reliable neighbors earn a Trusted Lender badge, so you know who you're borrowing from.",
  },
  {
    icon: ThumbsUp,
    title: "You stay in control",
    text: "Nothing leaves your shed until you approve the request and the dates.",
  },
  {
    icon: BellRing,
    title: "Never chase a return",
    text: "A daily check finds overdue loans and reminds the borrower for you.",
  },
  {
    icon: Lock,
    title: "Private by design",
    text: "Neighbors only see first names. Emails and addresses are never shown.",
  },
] as const;

const PERKS = ["Free for neighbors", "Approve every request", "Automatic reminders"];

const ctaClass = buttonClassName("primary", "md", "h-12 px-6 text-base");

function PrimaryCta({ label }: { label: string }) {
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button type="button" className={ctaClass}>
            {label}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <Link href="/dashboard" className={ctaClass}>
          Go to dashboard
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </Show>
    </>
  );
}

function SectionHeading({
  eyebrow,
  title,
  text,
  id,
}: {
  eyebrow: string;
  title: string;
  text?: string;
  id?: string;
}) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-600">
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl"
      >
        {title}
      </h2>
      {text ? <p className="mt-3 text-slate-500">{text}</p> : null}
    </div>
  );
}

/** Decorative product preview in the hero. Not real data, hidden from screen readers. */
function HeroPreview() {
  return (
    <div className="relative mx-auto h-[26rem] w-full max-w-md" aria-hidden>
      <div className="absolute -right-6 top-6 h-64 w-64 rounded-full bg-violet-300/40 blur-3xl motion-safe:animate-blob" />
      <div className="absolute -left-4 bottom-4 h-56 w-56 rounded-full bg-brand-300/40 blur-3xl motion-safe:animate-blob [animation-delay:-6s]" />

      <div className="absolute left-0 right-8 top-10 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xl shadow-brand-900/10 motion-safe:animate-float">
        <div className="flex items-start gap-3">
          <CategoryIcon category="power_tools" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-slate-900">Cordless Drill</p>
            <p className="text-xs text-slate-500">Power tools · Good</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Available
          </span>
        </div>
        <p className="mt-4 text-sm text-slate-600">
          18V with two batteries and a full bit set.
        </p>
        <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4 text-sm">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-brand-600">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span className="text-slate-600">Trusted Lender nearby</span>
        </div>
        <div className="mt-4 rounded-lg bg-linear-to-r from-brand-600 to-accent-600 py-2.5 text-center text-sm font-semibold text-white">
          Request to borrow
        </div>
      </div>

      <div className="absolute -left-2 bottom-24 flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-4 py-3 shadow-lg shadow-brand-900/10 backdrop-blur motion-safe:animate-float-slow [animation-delay:-2s] sm:-left-10">
        <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <span className="absolute inset-0 rounded-full bg-emerald-400/30 motion-safe:animate-ping-slow" />
          <CheckCircle2 className="relative h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold text-slate-900">Request approved</p>
          <p className="text-xs text-slate-500">Dec 18 → Dec 20</p>
        </div>
      </div>

      <div className="absolute -right-2 bottom-6 flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white/95 px-4 py-3 shadow-lg shadow-brand-900/10 backdrop-blur motion-safe:animate-float [animation-delay:-4s] sm:-right-6">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand-600">
          <BellRing className="h-5 w-5" />
        </span>
        <div>
          <p className="text-sm font-semibold text-slate-900">Reminder sent</p>
          <p className="text-xs text-slate-500">Return due tomorrow</p>
        </div>
      </div>
    </div>
  );
}

function StatCard({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-5 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="text-3xl font-extrabold tracking-tight text-slate-900">{value}</div>
      <p className="mt-1 text-sm text-slate-500">{label}</p>
    </div>
  );
}

export default function Home() {
  const tools = useQuery(api.tools.listPublic);
  const countsByCategory = new Map<string, number>();
  for (const tool of tools ?? []) {
    countsByCategory.set(tool.category, (countsByCategory.get(tool.category) ?? 0) + 1);
  }
  const countSkeleton = <Skeleton className="mx-auto h-9 w-12" />;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <LogoMark />
            LendLoop
          </Link>
          <nav
            aria-label="Page sections"
            className="hidden items-center gap-1 text-sm font-medium text-slate-600 md:flex"
          >
            {[
              ["#how-it-works", "How it works"],
              ["#features", "Why LendLoop"],
              ["#tools", "Available tools"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="rounded-lg px-3 py-2 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                {label}
              </a>
            ))}
          </nav>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button type="button" className={buttonClassName("secondary", "sm")}>
                Sign in
              </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <div className="flex items-center gap-3">
              <Link href="/dashboard" className={buttonClassName("primary", "sm")}>
                Dashboard
              </Link>
              <UserButton />
            </div>
          </Show>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-brand-100),transparent_60%)]"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(15_23_42/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(15_23_42/0.04)_1px,transparent_1px)] bg-size-[48px_48px] mask-[radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
            aria-hidden
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-20 pt-16 sm:pt-24 lg:grid-cols-2 lg:gap-8">
            <div className="text-center lg:text-left">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-white/80 px-3 py-1 text-xs font-semibold text-brand-700 shadow-sm motion-safe:animate-fade-up">
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                LendLoop · Neighborhood tool library
              </span>
              <h1 className="mt-6 text-5xl font-extrabold leading-[1.05] tracking-tight text-slate-900 motion-safe:animate-fade-up motion-safe:[animation-delay:80ms] sm:text-6xl">
                Borrow what you need.{" "}
                <span className="bg-linear-to-r from-brand-600 to-accent-600 bg-clip-text text-transparent">
                  Lend what you don&apos;t.
                </span>
              </h1>
              <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-slate-600 motion-safe:animate-fade-up motion-safe:[animation-delay:160ms] lg:mx-0">
                LendLoop is the friendly way to share tools with the people on
                your street. Fewer purchases, less clutter, more neighbors you
                actually know.
              </p>
              <div className="mt-9 flex flex-col items-center gap-3 motion-safe:animate-fade-up motion-safe:[animation-delay:240ms] sm:flex-row sm:justify-center lg:justify-start">
                <PrimaryCta label="Sign in to lend or borrow" />
                <a
                  href="#tools"
                  className={buttonClassName("secondary", "md", "h-12 px-6 text-base")}
                >
                  See available tools
                </a>
              </div>
              <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-slate-600 motion-safe:animate-fade-up motion-safe:[animation-delay:320ms] lg:justify-start">
                {PERKS.map((perk) => (
                  <li key={perk} className="flex items-center gap-1.5">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                      <Check className="h-3 w-3" aria-hidden />
                    </span>
                    {perk}
                  </li>
                ))}
              </ul>
            </div>
            <div className="motion-safe:animate-fade-up motion-safe:[animation-delay:200ms]">
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* Live numbers */}
        <section aria-label="LendLoop at a glance" className="mx-auto max-w-5xl px-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Reveal>
              <StatCard
                value={tools === undefined ? countSkeleton : tools.length}
                label="Tools available right now"
              />
            </Reveal>
            <Reveal delay={100}>
              <StatCard
                value={tools === undefined ? countSkeleton : countsByCategory.size}
                label="Categories to borrow from"
              />
            </Reveal>
            <Reveal delay={200}>
              <StatCard value="Daily" label="Automatic overdue checks" />
            </Reveal>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24"
          aria-labelledby="how-heading"
        >
          <Reveal>
            <SectionHeading
              id="how-heading"
              eyebrow="How it works"
              title="Three steps, zero hassle"
              text="From the garage shelf to your neighbor's project and back again."
            />
          </Reveal>
          <div className="relative mt-14">
            <div
              className="absolute left-[16%] right-[16%] top-9 hidden border-t-2 border-dashed border-brand-200 md:block"
              aria-hidden
            />
          <ol className="relative grid gap-6 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <Reveal delay={index * 120} className="h-full">
                  <div className="relative h-full rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:-translate-y-1 hover:shadow-xl hover:shadow-brand-600/10">
                    <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-linear-to-br from-brand-600 to-accent-600 text-white shadow-lg shadow-brand-600/30">
                      <step.icon className="h-6 w-6" aria-hidden />
                      <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-[11px] font-bold">
                        {index + 1}
                      </span>
                    </span>
                    <h3 className="mt-5 text-lg font-semibold text-slate-900">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-500">
                      {step.text}
                    </p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
          </div>
        </section>

        {/* Features */}
        <section
          id="features"
          className="scroll-mt-20 border-y border-slate-200/80 bg-white py-24"
          aria-labelledby="features-heading"
        >
          <div className="mx-auto max-w-6xl px-4">
            <Reveal>
              <SectionHeading
                id="features-heading"
                eyebrow="Why LendLoop"
                title="Built for trust between neighbors"
              />
            </Reveal>
            <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((feature, index) => (
                <Reveal key={feature.title} delay={index * 100} className="h-full">
                  <div className="group h-full rounded-2xl border border-slate-200/80 bg-slate-50/60 p-6 transition hover:border-brand-200 hover:bg-white hover:shadow-xl hover:shadow-brand-600/10">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm ring-1 ring-slate-200 transition group-hover:bg-brand-600 group-hover:text-white group-hover:ring-brand-600">
                      <feature.icon className="h-5 w-5" aria-hidden />
                    </span>
                    <h3 className="mt-5 font-semibold text-slate-900">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-500">
                      {feature.text}
                    </p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Categories + available tools */}
        <section
          id="tools"
          className="mx-auto max-w-6xl scroll-mt-20 px-4 py-24"
          aria-labelledby="public-tools-heading"
        >
          <Reveal>
            <SectionHeading
              id="public-tools-heading"
              eyebrow="Available now"
              title="What's on the shelf"
              text="Sign in to see details, meet your neighbors, and request a tool."
            />
          </Reveal>

          <Reveal delay={100}>
            <ul className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {CATEGORIES.map((category) => (
                <li
                  key={category}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-3 py-4 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:border-brand-200"
                >
                  <CategoryIcon category={category} />
                  <span className="text-sm font-medium text-slate-800">
                    {CATEGORY_LABELS[category]}
                  </span>
                  <span className="text-xs text-slate-500">
                    {tools === undefined
                      ? "…"
                      : `${countsByCategory.get(category) ?? 0} available`}
                  </span>
                </li>
              ))}
            </ul>
          </Reveal>

          <div className="mt-10">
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
                action={<PrimaryCta label="Sign in to lend a tool" />}
              />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {tools.map((tool, index) => (
                  <li key={tool._id}>
                    <Reveal delay={Math.min(index, 8) * 60}>
                      <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg hover:shadow-brand-600/10">
                        <CategoryIcon category={tool.category} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {tool.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {CATEGORY_LABELS[tool.category]}
                          </p>
                        </div>
                      </div>
                    </Reveal>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Call to action */}
        <section className="mx-auto max-w-6xl px-4 pb-24">
          <Reveal>
            <div className="relative overflow-hidden rounded-3xl bg-linear-to-br from-brand-600 via-brand-700 to-accent-700 px-6 py-14 text-center shadow-2xl shadow-brand-600/25 sm:px-12">
              <div
                className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl motion-safe:animate-blob"
                aria-hidden
              />
              <div
                className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-violet-300/20 blur-2xl motion-safe:animate-blob [animation-delay:-8s]"
                aria-hidden
              />
              <h2 className="relative text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Got a drill gathering dust?
              </h2>
              <p className="relative mx-auto mt-3 max-w-xl text-brand-100">
                List it in a minute and help a neighbor finish their weekend
                project.
              </p>
              <div className="relative mt-8 flex justify-center">
                <Show when="signed-out">
                  <SignInButton mode="modal">
                    <button
                      type="button"
                      className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-base font-semibold text-brand-700 shadow-lg transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      Sign in to lend or borrow
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </button>
                  </SignInButton>
                </Show>
                <Show when="signed-in">
                  <Link
                    href="/dashboard/listings"
                    className="inline-flex h-12 items-center gap-2 rounded-lg bg-white px-6 text-base font-semibold text-brand-700 shadow-lg transition hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    List a tool
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </Show>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 text-sm text-slate-500 sm:flex-row">
          <span className="flex items-center gap-2.5 font-semibold text-slate-800">
            <LogoMark />
            LendLoop
            <span className="font-normal text-slate-500">
              · Borrow what you need. Lend what you don&apos;t.
            </span>
          </span>
          <span className="text-xs">Notifications and overdue reminders powered by n8n.</span>
        </div>
      </footer>
    </div>
  );
}
