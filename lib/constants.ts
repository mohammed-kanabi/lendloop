import { CATEGORIES, CONDITIONS } from "@/convex/lib/validators";

export { CATEGORIES, CONDITIONS };

export {
  MAX_DESCRIPTION_LENGTH,
  MAX_LOAN_DAYS,
  MAX_TOOL_NAME_LENGTH,
} from "@/convex/lib/validators";

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const CONDITION_LABELS: Record<Condition, string> = {
  new: "New",
  good: "Good",
  fair: "Fair",
  worn: "Worn",
};
