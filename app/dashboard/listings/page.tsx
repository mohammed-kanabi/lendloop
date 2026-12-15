"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Pencil, Plus, Trash2, Wrench } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CategoryIcon } from "@/components/CategoryIcon";
import { EmptyState } from "@/components/EmptyState";
import { Modal } from "@/components/Modal";
import { PageHeader } from "@/components/PageHeader";
import { CardGridSkeleton } from "@/components/Skeleton";
import { StatusBadge } from "@/components/StatusBadge";
import { ToolForm } from "@/components/ToolForm";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/constants";
import { formatDateRange } from "@/lib/format";
import type { ToolFormValues } from "@/lib/schemas";

type MyTool = FunctionReturnType<typeof api.tools.listMine>[number];
type FormState = { mode: "create" } | { mode: "edit"; tool: MyTool } | null;

export default function ListingsPage() {
  const tools = useQuery(api.tools.listMine);
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const [formState, setFormState] = useState<FormState>(null);
  const [deleteTarget, setDeleteTarget] = useState<MyTool | null>(null);

  async function handleCreate(values: ToolFormValues) {
    await createTool(values);
    toast.success("Tool listed.");
    setFormState(null);
  }

  async function handleUpdate(toolId: Id<"tools">, values: ToolFormValues) {
    await updateTool({ toolId, ...values });
    toast.success("Listing updated.");
    setFormState(null);
  }

  return (
    <div>
      <PageHeader
        title="My listings"
        description={
          tools === undefined || tools.length === 0
            ? "Share tools you're happy to lend."
            : `${tools.length} ${tools.length === 1 ? "tool" : "tools"} shared with your neighbors.`
        }
        action={
          <Button onClick={() => setFormState({ mode: "create" })}>
            <Plus className="h-4 w-4" aria-hidden />
            List a tool
          </Button>
        }
      />

      <div className="mt-6">
        {tools === undefined ? (
          <CardGridSkeleton />
        ) : tools.length === 0 ? (
          <EmptyState
            icon={<Wrench className="h-8 w-8" aria-hidden />}
            title="You haven't listed any tools yet"
            description="Add a drill, ladder, or tent — anything neighbors might need."
            action={
              <Button onClick={() => setFormState({ mode: "create" })}>
                List your first tool
              </Button>
            }
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool) => (
              <article
                key={tool._id}
                className="flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-slate-300"
              >
                <div className="flex items-start gap-3">
                  <CategoryIcon category={tool.category} />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-semibold text-slate-900">
                      {tool.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {CATEGORY_LABELS[tool.category]} ·{" "}
                      {CONDITION_LABELS[tool.condition]}
                    </p>
                  </div>
                  <StatusBadge status={tool.availability} />
                </div>
                {tool.description ? (
                  <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-slate-600">
                    {tool.description}
                  </p>
                ) : null}
                <dl className="mt-4 space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  <div>
                    <dt className="inline font-medium text-slate-700">
                      Pending requests:{" "}
                    </dt>
                    <dd className="inline">
                      {tool.pendingCount}
                      {tool.pendingCount > 0 ? (
                        <>
                          {" · "}
                          <Link
                            href="/dashboard/incoming"
                            className="font-semibold text-brand-700 underline-offset-2 hover:underline"
                          >
                            Review
                          </Link>
                        </>
                      ) : null}
                    </dd>
                  </div>
                  {tool.activeLoan ? (
                    <div>
                      <dt className="inline font-medium text-slate-700">
                        On loan:{" "}
                      </dt>
                      <dd className="inline">
                        {formatDateRange(
                          tool.activeLoan.startDate,
                          tool.activeLoan.endDate,
                        )}
                      </dd>
                    </div>
                  ) : null}
                  {tool.upcomingCount > 0 ? (
                    <div>
                      <dt className="inline font-medium text-slate-700">
                        Upcoming approved:{" "}
                      </dt>
                      <dd className="inline">{tool.upcomingCount}</dd>
                    </div>
                  ) : null}
                </dl>
                <div className="mt-auto flex gap-2 pt-5">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => setFormState({ mode: "edit", tool })}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-1 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                    onClick={() => setDeleteTarget(tool)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Remove
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {formState ? (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setFormState(null);
          }}
          title={formState.mode === "create" ? "List a tool" : "Edit listing"}
          description={
            formState.mode === "create"
              ? "Neighbors will see this in Browse."
              : "Update the details neighbors see."
          }
        >
          <ToolForm
            key={formState.mode === "edit" ? formState.tool._id : "create"}
            initialValues={
              formState.mode === "edit"
                ? {
                    name: formState.tool.name,
                    category: formState.tool.category,
                    condition: formState.tool.condition,
                    description: formState.tool.description,
                  }
                : undefined
            }
            submitLabel={formState.mode === "create" ? "List tool" : "Save changes"}
            onSubmit={async (values) => {
              if (formState.mode === "create") {
                await handleCreate(values);
              } else {
                await handleUpdate(formState.tool._id, values);
              }
            }}
            onCancel={() => setFormState(null)}
          />
        </Modal>
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title={`Remove ${deleteTarget.name}?`}
          description="This hides the listing from neighbors and declines any pending requests. Approved loans are unchanged."
          confirmLabel="Remove listing"
          tone="danger"
          onClose={() => setDeleteTarget(null)}
          onConfirm={async () => {
            await removeTool({ toolId: deleteTarget._id });
            toast.success("Listing removed.");
          }}
        />
      ) : null}
    </div>
  );
}
