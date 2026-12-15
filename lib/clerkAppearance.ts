// Clerk theme matching the app's "Crisp indigo" brand.
// Both the older and newer Clerk variable names are set; Clerk ignores the ones it doesn't use.
export const clerkAppearance = {
  variables: {
    colorPrimary: "#4f46e5",
    colorText: "#0f172a",
    colorForeground: "#0f172a",
    colorTextSecondary: "#64748b",
    colorMutedForeground: "#64748b",
    colorBackground: "#ffffff",
    colorInputBackground: "#ffffff",
    colorInput: "#ffffff",
    colorInputText: "#0f172a",
    colorInputForeground: "#0f172a",
    colorDanger: "#e11d48",
    colorSuccess: "#059669",
    borderRadius: "0.625rem",
    fontFamily: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
  elements: {
    formButtonPrimary:
      "bg-linear-to-r from-brand-600 to-accent-600 shadow-sm shadow-brand-600/25 hover:from-brand-700 hover:to-accent-700",
    footerActionLink: "font-semibold text-brand-600 hover:text-brand-700",
  },
};

/** For the dedicated pages: our page provides the title, so hide Clerk's own header. */
export const clerkFormAppearance = {
  elements: {
    header: "hidden!",
    cardBox: "w-full shadow-xl shadow-slate-900/5 border border-slate-200/80 rounded-2xl",
    rootBox: "w-full",
  },
};
