import { ShieldCheck } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
} from "@/lib/constants";
import { Button } from "./Button";
import { CategoryIcon } from "./CategoryIcon";
import { StatusBadge } from "./StatusBadge";

export type BrowseTool = FunctionReturnType<typeof api.tools.listBrowse>[number];

export function ToolCard({
  tool,
  onRequest,
}: {
  tool: BrowseTool;
  onRequest: (tool: BrowseTool) => void;
}) {
  return (
    <article className="group flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg hover:shadow-brand-600/5">
      <div className="flex items-start gap-3">
        <CategoryIcon category={tool.category} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-slate-900">
            {tool.name}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
          </p>
        </div>
        <StatusBadge status={tool.availability} />
      </div>
      {tool.description ? (
        <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-slate-600">
          {tool.description}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-sm text-slate-700">
        <span
          className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700"
          aria-hidden
        >
          {tool.ownerFirstName.charAt(0).toUpperCase()}
        </span>
        <span>
          <span className="text-slate-500">Lent by </span>
          <span className="font-medium">{tool.ownerFirstName}</span>
        </span>
        {tool.ownerTrustedLender ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700 ring-1 ring-inset ring-violet-600/20">
            <ShieldCheck className="h-3 w-3" aria-hidden />
            Trusted Lender
          </span>
        ) : null}
      </div>
      <div className="mt-auto pt-4">
        {tool.isOwner ? (
          <p className="rounded-lg bg-slate-50 py-2.5 text-center text-xs font-medium text-slate-500">
            This is your listing.
          </p>
        ) : tool.availability === "on_loan" ? (
          <Button variant="secondary" className="w-full" disabled>
            On loan now
          </Button>
        ) : (
          <Button className="w-full" onClick={() => onRequest(tool)}>
            Request to borrow
          </Button>
        )}
      </div>
    </article>
  );
}
