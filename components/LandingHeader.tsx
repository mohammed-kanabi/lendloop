"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { ArrowRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LogoMark } from "./LogoMark";
import { buttonClassName } from "./buttonStyles";

const SECTIONS = [
  { id: "how-it-works", label: "How it works" },
  { id: "features", label: "Why LendLoop" },
  { id: "tools", label: "Available tools" },
] as const;

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

export function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Highlight the section currently in the middle of the screen.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const { id } of SECTIONS) {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
      <div
        className={`mx-auto max-w-6xl rounded-2xl border transition-all duration-300 ${
          scrolled || menuOpen
            ? "border-slate-200/80 bg-white/80 shadow-lg shadow-slate-900/5 backdrop-blur-xl"
            : "border-transparent bg-white/40 backdrop-blur-md"
        }`}
      >
        <div className="flex items-center justify-between gap-4 py-2.5 pl-3 pr-2.5 sm:pl-4">
          <Link
            href="/"
            className={`group flex items-center gap-2.5 rounded-lg text-lg font-bold tracking-tight text-slate-900 ${focusRing}`}
          >
            <span className="transition-transform duration-300 group-hover:rotate-180">
              <LogoMark />
            </span>
            LendLoop
          </Link>

          <nav
            aria-label="Page sections"
            className="hidden items-center gap-1 rounded-full border border-slate-200/70 bg-slate-100/60 p-1 md:flex"
          >
            {SECTIONS.map(({ id, label }) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={active === id ? "true" : undefined}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${focusRing} ${
                  active === id
                    ? "bg-white text-brand-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className={`hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 transition hover:text-brand-700 sm:inline-flex ${focusRing}`}
                >
                  Sign in
                </button>
              </SignInButton>
              <SignInButton mode="modal">
                <button type="button" className={buttonClassName("primary", "sm", "h-9 px-4 text-sm")}>
                  Get started
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <Link
                href="/dashboard"
                className={buttonClassName("primary", "sm", "h-9 px-4 text-sm")}
              >
                Dashboard
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
              <UserButton />
            </Show>
            <button
              type="button"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="landing-menu"
              onClick={() => setMenuOpen((open) => !open)}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 md:hidden ${focusRing}`}
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden />
              ) : (
                <Menu className="h-5 w-5" aria-hidden />
              )}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            id="landing-menu"
            aria-label="Page sections"
            className="border-t border-slate-200/70 p-2 md:hidden"
          >
            {SECTIONS.map(({ id, label }) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={() => setMenuOpen(false)}
                className={`block rounded-lg px-3 py-2.5 text-sm font-medium transition hover:bg-slate-100 ${focusRing} ${
                  active === id ? "text-brand-700" : "text-slate-700"
                }`}
              >
                {label}
              </a>
            ))}
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className={`block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-100 sm:hidden ${focusRing}`}
                >
                  Sign in
                </button>
              </SignInButton>
            </Show>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
