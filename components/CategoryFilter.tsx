"use client";

import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/constants";

function chipClassName(active: boolean): string {
  return [
    "rounded-full border px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600",
    active
      ? "border-emerald-600 bg-emerald-600 text-white"
      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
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
      {CATEGORIES.map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={selected === category}
          onClick={() => onSelect(category)}
          className={chipClassName(selected === category)}
        >
          {CATEGORY_LABELS[category]}
        </button>
      ))}
    </div>
  );
}
