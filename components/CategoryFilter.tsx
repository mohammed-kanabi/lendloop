"use client";

import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/constants";
import { CATEGORY_ICONS } from "./CategoryIcon";

function chipClassName(active: boolean): string {
  return [
    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
    active
      ? "border-brand-600 bg-brand-600 text-white shadow-sm shadow-brand-600/25"
      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900",
  ].join(" ");
}

export function CategoryFilter({
  selected,
  onSelect,
}: {
  selected: Category | "all";
  onSelect: (category: Category | "all") => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filter tools by category"
      className="flex flex-wrap gap-2"
    >
      <button
        type="button"
        aria-pressed={selected === "all"}
        onClick={() => onSelect("all")}
        className={chipClassName(selected === "all")}
      >
        All
      </button>
      {CATEGORIES.map((category) => {
        const Icon = CATEGORY_ICONS[category].icon;
        return (
          <button
            key={category}
            type="button"
            aria-pressed={selected === category}
            onClick={() => onSelect(category)}
            className={chipClassName(selected === category)}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {CATEGORY_LABELS[category]}
          </button>
        );
      })}
    </div>
  );
}
