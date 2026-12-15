import { ShieldCheck, UserRound } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
} from "@/lib/constants";
import { Button } from "./Button";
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
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">{tool.name}</h2>
        <StatusBadge status={tool.availability} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          {CATEGORY_LABELS[tool.category]}
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          {CONDITION_LABELS[tool.condition]}
        </span>
      </div>
      {tool.description ? (
        <p className="mt-3 line-clamp-3 text-sm text-slate-600">{tool.description}</p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
        <UserRound className="h-4 w-4 text-slate-400" aria-hidden />
        <span>Lent by {tool.ownerFirstName}</span>
        {tool.ownerTrustedLender ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
            <ShieldCheck className="h-3 w-3" aria-hidden />
            Trusted Lender
          </span>
        ) : null}
      </div>
      <div className="mt-auto pt-4">
        {tool.isOwner ? (
          <p className="text-center text-xs text-slate-500">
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
