"use client";

import { useState, type FormEvent } from "react";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITIONS,
  CONDITION_LABELS,
  MAX_DESCRIPTION_LENGTH,
  MAX_TOOL_NAME_LENGTH,
} from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { toolFormSchema, type ToolFormValues } from "@/lib/schemas";
import { Button } from "./Button";
import { inputClassName } from "./buttonStyles";

type FieldErrors = Partial<Record<keyof ToolFormValues, string>>;

export function ToolForm({
  initialValues,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initialValues?: ToolFormValues;
  submitLabel: string;
  onSubmit: (values: ToolFormValues) => Promise<void>;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState<ToolFormValues>({
    name: initialValues?.name ?? "",
    category: initialValues?.category ?? "hand_tools",
    condition: initialValues?.condition ?? "good",
    description: initialValues?.description ?? "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const parsed = toolFormSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (typeof field === "string" && !nextErrors[field as keyof ToolFormValues]) {
          nextErrors[field as keyof ToolFormValues] = issue.message;
        }
      }
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
    } catch (error) {
      setFormError(friendlyError(error));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {formError ? (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
        >
          {formError}
        </p>
      ) : null}

      <div>
        <label htmlFor="tool-name" className="block text-sm font-medium text-slate-700">
          Tool name
        </label>
        <input
          id="tool-name"
          name="name"
          type="text"
          autoComplete="off"
          maxLength={MAX_TOOL_NAME_LENGTH}
          value={values.name}
          onChange={(event) => setValues({ ...values, name: event.target.value })}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "tool-name-error" : undefined}
          className={`mt-1 ${inputClassName}`}
          placeholder="e.g. Cordless drill"
        />
        {errors.name ? (
          <p id="tool-name-error" className="mt-1 text-xs text-rose-700">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="tool-category" className="block text-sm font-medium text-slate-700">
            Category
          </label>
          <select
            id="tool-category"
            name="category"
            value={values.category}
            onChange={(event) =>
              setValues({ ...values, category: event.target.value as ToolFormValues["category"] })
            }
            className={`mt-1 ${inputClassName}`}
          >
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="tool-condition" className="block text-sm font-medium text-slate-700">
            Condition
          </label>
          <select
            id="tool-condition"
            name="condition"
            value={values.condition}
            onChange={(event) =>
              setValues({ ...values, condition: event.target.value as ToolFormValues["condition"] })
            }
            className={`mt-1 ${inputClassName}`}
          >
            {CONDITIONS.map((condition) => (
              <option key={condition} value={condition}>
                {CONDITION_LABELS[condition]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <label htmlFor="tool-description" className="block text-sm font-medium text-slate-700">
            Description
          </label>
          <span className="text-xs text-slate-500" aria-live="polite">
            {values.description.length}/{MAX_DESCRIPTION_LENGTH}
          </span>
        </div>
        <textarea
          id="tool-description"
          name="description"
          rows={4}
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={values.description}
          onChange={(event) => setValues({ ...values, description: event.target.value })}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={errors.description ? "tool-description-error" : undefined}
          className={`mt-1 ${inputClassName}`}
          placeholder="Condition notes, what's included, pickup details…"
        />
        {errors.description ? (
          <p id="tool-description-error" className="mt-1 text-xs text-rose-700">
            {errors.description}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        {onCancel ? (
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
