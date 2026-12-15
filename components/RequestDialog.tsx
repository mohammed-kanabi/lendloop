"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { addDays, todayUtc } from "@/convex/lib/dates";
import { MAX_LOAN_DAYS } from "@/lib/constants";
import { friendlyError } from "@/lib/errors";
import { validateRequestDates } from "@/lib/schemas";
import { Button } from "./Button";
import { inputClassName } from "./buttonStyles";
import { Modal } from "./Modal";

export interface RequestableTool {
  _id: Id<"tools">;
  name: string;
  ownerFirstName: string;
}

export function RequestDialog({
  tool,
  onClose,
}: {
  tool: RequestableTool;
  onClose: () => void;
}) {
  const requestLoan = useMutation(api.loans.request);
  const [startDate, setStartDate] = useState(() => todayUtc());
  const [endDate, setEndDate] = useState(() => addDays(todayUtc(), 1));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateRequestDates({ startDate, endDate });
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await requestLoan({ toolId: tool._id, startDate, endDate });
      toast.success(`Request sent to ${tool.ownerFirstName}.`);
      onClose();
    } catch (err) {
      setError(friendlyError(err));
      setSubmitting(false);
    }
  }

  const today = todayUtc();

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
      title={`Request ${tool.name}`}
      description={`Ask ${tool.ownerFirstName} to lend you this tool. They'll approve or decline your request.`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {error ? (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {error}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="request-start" className="block text-sm font-medium text-slate-700">
              Start date
            </label>
            <input
              id="request-start"
              type="date"
              required
              min={today}
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className={`mt-1 ${inputClassName}`}
            />
          </div>
          <div>
            <label htmlFor="request-end" className="block text-sm font-medium text-slate-700">
              End date
            </label>
            <input
              id="request-end"
              type="date"
              required
              min={startDate || today}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className={`mt-1 ${inputClassName}`}
            />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Date ranges are inclusive and can be at most {MAX_LOAN_DAYS} days long.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Sending…" : "Send request"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
