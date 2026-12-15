"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Inbox,
  Search,
  Send,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { LogoMark } from "@/components/LogoMark";
import { ListSkeleton } from "@/components/Skeleton";
import { buttonClassName } from "@/components/buttonStyles";
import { friendlyError } from "@/lib/errors";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Browse", exact: true, icon: Search },
  { href: "/dashboard/listings", label: "My listings", exact: false, icon: Wrench },
  { href: "/dashboard/requests", label: "My requests", exact: false, icon: Send },
  { href: "/dashboard/incoming", label: "Incoming", exact: false, icon: Inbox },
] as const;

function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12">
      <ListSkeleton count={3} />
    </div>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const pathname = usePathname();
  const storeUser = useMutation(api.users.store);
  const [synced, setSynced] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const me = useQuery(api.users.getMe, isAuthenticated ? {} : "skip");
  const incoming = useQuery(
    api.loans.listIncoming,
    isAuthenticated && synced ? {} : "skip",
  );
  const pendingIncoming =
    incoming?.filter((loan) => loan.status === "pending").length ?? 0;

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    storeUser()
      .then(() => {
        if (!cancelled) setSynced(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) setSyncError(friendlyError(error));
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, storeUser]);

  if (syncError) {
    return (
      <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <h1 className="text-lg font-semibold tracking-tight text-slate-900">
          We couldn&apos;t load your account
        </h1>
        <p className="mt-2 text-sm text-slate-600" role="alert">
          {syncError}
        </p>
        <button
          type="button"
          className={buttonClassName("primary", "md", "mt-4")}
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
      </div>
    );
  }

  if (isLoading || !isAuthenticated || !synced || me === undefined || me === null) {
    return (
      <div className="flex min-h-screen flex-1 flex-col">
        <DashboardLoading />
      </div>
    );
  }

  const navItems =
    me.role === "admin"
      ? [
          ...NAV_ITEMS,
          { href: "/dashboard/admin", label: "Admin", exact: false, icon: ShieldCheck },
        ]
      : NAV_ITEMS;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-8">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/"
              className="flex items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <LogoMark />
              LendLoop
            </Link>
            <div className="sm:hidden">
              <UserButton />
            </div>
          </div>
          <nav
            aria-label="Dashboard"
            className="-mx-1 flex flex-1 items-center gap-1 overflow-x-auto px-1 pb-1 sm:pb-0"
          >
            {navItems.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);
              const Icon = item.icon;
              const count =
                item.href === "/dashboard/incoming" ? pendingIncoming : 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                    active
                      ? "bg-brand-50 text-brand-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {item.label}
                  {count > 0 ? (
                    <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                      {count}
                      <span className="sr-only"> pending</span>
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div className="hidden sm:block">
            <UserButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">
        {children}
      </main>
    </div>
  );
}
