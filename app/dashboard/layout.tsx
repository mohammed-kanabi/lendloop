"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { ListSkeleton } from "@/components/Skeleton";
import { buttonClassName } from "@/components/buttonStyles";
import { friendlyError } from "@/lib/errors";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Browse", exact: true },
  { href: "/dashboard/listings", label: "My listings", exact: false },
  { href: "/dashboard/requests", label: "My requests", exact: false },
  { href: "/dashboard/incoming", label: "Incoming", exact: false },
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
        <h1 className="text-lg font-semibold text-slate-900">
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
          { href: "/dashboard/admin", label: "Admin", exact: false },
        ]
      : NAV_ITEMS;

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
            >
              <Wrench className="h-5 w-5 text-emerald-600" aria-hidden />
              LendLoop
            </Link>
            <div className="sm:hidden">
              <UserButton />
            </div>
          </div>
          <nav
            aria-label="Dashboard"
            className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0"
          >
            {navItems.map((item) => {
              const active = item.exact
                ? pathname === item.href
                : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
                    active
                      ? "bg-emerald-50 text-emerald-800"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="hidden sm:block">
            <UserButton />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        {children}
      </main>
    </div>
  );
}
