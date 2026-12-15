"use client";

import { useQuery } from "convex/react";
import { PackageOpen, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api } from "@/convex/_generated/api";
import { CategoryFilter } from "@/components/CategoryFilter";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { RequestDialog } from "@/components/RequestDialog";
import { CardGridSkeleton } from "@/components/Skeleton";
import { ToolCard, type BrowseTool } from "@/components/ToolCard";
import { buttonClassName } from "@/components/buttonStyles";
import { CATEGORIES, type Category } from "@/lib/constants";

function parseCategory(value: string | null): Category | undefined {
  return (CATEGORIES as readonly string[]).includes(value ?? "")
    ? (value as Category)
    : undefined;
}

function BrowseContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const category = parseCategory(searchParams.get("category"));
  const tools = useQuery(api.tools.listBrowse, { category });
  const [requestTool, setRequestTool] = useState<BrowseTool | null>(null);

  function setCategory(next: Category | "all") {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "all") {
      params.delete("category");
    } else {
      params.set("category", next);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <div>
      <PageHeader
        title="Browse tools"
        description={
          tools === undefined
            ? "Borrow what you need from neighbors. Dates are inclusive."
            : `${tools.length} ${tools.length === 1 ? "tool" : "tools"} · ${
                tools.filter((tool) => tool.availability === "available").length
              } available now. Dates are inclusive.`
        }
        action={
          <Link href="/dashboard/listings" className={buttonClassName()}>
            <Plus className="h-4 w-4" aria-hidden />
            List a tool
          </Link>
        }
      />

      <div className="mt-6">
        <CategoryFilter selected={category ?? "all"} onSelect={setCategory} />
      </div>

      <div className="mt-6">
        {tools === undefined ? (
          <CardGridSkeleton />
        ) : tools.length === 0 ? (
          category ? (
            <EmptyState
              icon={<SearchX className="h-8 w-8" aria-hidden />}
              title="No tools in this category"
              description="Try another category or clear the filter."
              action={
                <button
                  type="button"
                  className={buttonClassName("secondary")}
                  onClick={() => setCategory("all")}
                >
                  Clear filter
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={<PackageOpen className="h-8 w-8" aria-hidden />}
              title="No tools listed yet"
              description="Be the first to share a tool with your neighbors."
              action={
                <Link href="/dashboard/listings" className={buttonClassName()}>
                  List a tool
                </Link>
              }
            />
          )
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool) => (
              <ToolCard key={tool._id} tool={tool} onRequest={setRequestTool} />
            ))}
          </div>
        )}
      </div>

      {requestTool ? (
        <RequestDialog
          tool={requestTool}
          onClose={() => setRequestTool(null)}
        />
      ) : null}
    </div>
  );
}

export default function BrowsePage() {
  return (
    <Suspense
      fallback={
        <div className="mt-6">
          <CardGridSkeleton />
        </div>
      }
    >
      <BrowseContent />
    </Suspense>
  );
}
