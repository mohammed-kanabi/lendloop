import {
  CookingPot,
  Drill,
  Hammer,
  Package,
  SprayCan,
  Sprout,
  Tent,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "@/lib/constants";

export const CATEGORY_ICONS: Record<Category, { icon: LucideIcon; tint: string }> = {
  power_tools: { icon: Drill, tint: "bg-orange-50 text-orange-600 ring-orange-100" },
  hand_tools: { icon: Hammer, tint: "bg-sky-50 text-sky-600 ring-sky-100" },
  garden: { icon: Sprout, tint: "bg-emerald-50 text-emerald-600 ring-emerald-100" },
  kitchen: { icon: CookingPot, tint: "bg-rose-50 text-rose-600 ring-rose-100" },
  camping: { icon: Tent, tint: "bg-amber-50 text-amber-600 ring-amber-100" },
  cleaning: { icon: SprayCan, tint: "bg-cyan-50 text-cyan-600 ring-cyan-100" },
  other: { icon: Package, tint: "bg-violet-50 text-violet-600 ring-violet-100" },
};

export function CategoryIcon({
  category,
  size = "md",
}: {
  category: Category;
  size?: "sm" | "md";
}) {
  const { icon: Icon, tint } = CATEGORY_ICONS[category];
  const box = size === "sm" ? "h-8 w-8 rounded-lg" : "h-11 w-11 rounded-xl";
  const glyph = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ring-1 ring-inset ${box} ${tint}`}
      aria-hidden
    >
      <Icon className={glyph} />
    </span>
  );
}
