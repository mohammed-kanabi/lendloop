import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Lock,
  ShieldCheck,
  ThumbsUp,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CategoryIcon } from "./CategoryIcon";
import { LogoMark } from "./LogoMark";

const POINTS = [
  { icon: ThumbsUp, text: "You approve every request and the dates." },
  { icon: BellRing, text: "Automatic notifications and overdue reminders." },
  { icon: Lock, text: "Neighbors only ever see your first name." },
] as const;

/** Split-screen frame for the Clerk sign-in and sign-up pages. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-1">
      {/* Brand panel (large screens) */}
      <aside className="relative hidden w-[46%] max-w-2xl overflow-hidden bg-linear-to-br from-brand-700 via-brand-600 to-accent-700 p-12 text-white lg:flex lg:flex-col">
        <div
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl motion-safe:animate-blob"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-violet-300/20 blur-3xl motion-safe:animate-blob [animation-delay:-8s]"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.06)_1px,transparent_1px)] bg-size-[44px_44px] mask-[radial-gradient(ellipse_at_center,black_20%,transparent_75%)]"
          aria-hidden
        />

        <Link
          href="/"
          className="relative flex w-fit items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span className="rounded-lg ring-1 ring-white/30">
            <LogoMark />
          </span>
          LendLoop
        </Link>

        <div className="relative my-auto py-12">
          <h2 className="max-w-md text-4xl font-extrabold leading-tight tracking-tight">
            Borrow what you need.
            <br />
            <span className="text-brand-100">Lend what you don&apos;t.</span>
          </h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map((point) => (
              <li key={point.text} className="flex items-center gap-3 text-brand-50">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20 backdrop-blur">
                  <point.icon className="h-4.5 w-4.5" aria-hidden />
                </span>
                {point.text}
              </li>
            ))}
          </ul>

          {/* Decorative preview, not real data */}
          <div className="relative mt-12 h-44" aria-hidden>
            <div className="absolute left-0 top-0 w-72 rounded-2xl bg-white p-4 text-slate-900 shadow-2xl shadow-brand-900/30 motion-safe:animate-float">
              <div className="flex items-center gap-3">
                <CategoryIcon category="garden" size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Hedge Trimmer</p>
                  <p className="text-xs text-slate-500">Garden · Like new</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700 ring-1 ring-inset ring-violet-600/20">
                  <ShieldCheck className="h-3 w-3" />
                  Trusted
                </span>
              </div>
            </div>
            <div className="absolute left-40 top-24 flex items-center gap-3 rounded-xl bg-white/95 px-4 py-3 text-slate-900 shadow-xl shadow-brand-900/30 motion-safe:animate-float-slow [animation-delay:-3s]">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-sm font-semibold">Request approved</p>
                <p className="text-xs text-slate-500">Pick up on Saturday</p>
              </div>
            </div>
          </div>
        </div>

        <p className="relative text-sm text-brand-100">
          A neighborhood tool library. Free for neighbors.
        </p>
      </aside>

      {/* Form side */}
      <main className="relative flex flex-1 flex-col overflow-hidden px-4 py-6 sm:px-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,var(--color-brand-100),transparent_70%)] opacity-70"
          aria-hidden
        />
        <div className="relative flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 lg:invisible"
          >
            <LogoMark />
            LendLoop
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to home
          </Link>
        </div>

        <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <div className="mb-6 text-center motion-safe:animate-fade-up">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-2 text-slate-500">{subtitle}</p>
          </div>
          <div className="flex justify-center motion-safe:animate-fade-up motion-safe:[animation-delay:120ms]">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
