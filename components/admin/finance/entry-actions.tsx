"use client";

import { Copy, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { blankEntry, FinanceEntryDialog, type EntryFormState } from "@/components/admin/finance/entry-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteFinanceEntryAction, restoreFinanceEntryAction } from "@/lib/finance/actions";

/** "Add entry": opens the form for a new entry dated today (India). */
export function AddFinanceEntryButton({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const initial = useMemo(() => blankEntry(today), [today]);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" className="size-5" />
        Add entry
      </Button>
      <FinanceEntryDialog open={open} onOpenChange={setOpen} initial={initial} title="Add an entry" />
    </>
  );
}

/** "Record this payment": a transfer between partners, filled in with the amount that squares them up. */
export function RecordSettlementButton({ from, to, cents, today }: { from: string; to: string; cents: number; today: string }) {
  const [open, setOpen] = useState(false);
  const initial = useMemo<EntryFormState>(
    () => ({ ...blankEntry(today), kind: "transfer", party: from, toParty: to, amount: cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2), description: "Settling up" }),
    [from, to, cents, today],
  );
  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Record this payment
      </Button>
      <FinanceEntryDialog open={open} onOpenChange={setOpen} initial={initial} title="Record a settlement" />
    </>
  );
}

/** The menu on one entry row: edit, duplicate (a new entry dated today) and delete (with a confirmation). */
export function FinanceEntryMenu({ id, form, summary, today }: { id: string; form: EntryFormState; summary: string; today: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"edit" | "duplicate" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const duplicate = useMemo(() => ({ ...form, day: today, reference: "" }), [form, today]);

  const remove = () =>
    start(async () => {
      setProblem(null);
      const result = await deleteFinanceEntryAction({ id });
      if (!result.ok) {
        setProblem(result.error);
        return;
      }
      setDialog(null);
      router.refresh();
    });

  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${summary}`}>
            <MoreHorizontal aria-hidden="true" className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            <Pencil aria-hidden="true" className="size-4" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("duplicate")}>
            <Copy aria-hidden="true" className="size-4" />
            Duplicate for today
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => (setProblem(null), setDialog("delete"))} className="text-danger">
            <Trash2 aria-hidden="true" className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <FinanceEntryDialog open={dialog === "edit"} onOpenChange={close} initial={form} entryId={id} title="Edit entry" />
      <FinanceEntryDialog open={dialog === "duplicate"} onOpenChange={close} initial={duplicate} title="Duplicate entry" />

      <Dialog open={dialog === "delete"} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this entry?</DialogTitle>
            <DialogDescription>{summary}. It leaves the totals; you can restore it from &quot;Deleted entries&quot;.</DialogDescription>
          </DialogHeader>
          {problem && (
            <Alert variant="error">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDialog(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={remove} loading={pending}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Brings a deleted entry back into the books. */
export function RestoreFinanceEntryButton({ id, summary }: { id: string; summary: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const restore = () =>
    start(async () => {
      setProblem(null);
      const result = await restoreFinanceEntryAction({ id });
      if (!result.ok) setProblem(result.error);
      else router.refresh();
    });
  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" variant="secondary" size="sm" onClick={restore} loading={pending} aria-label={`Restore ${summary}`}>
        {!pending && <RotateCcw aria-hidden="true" className="size-4" />}
        Restore
      </Button>
      {problem && (
        <span role="alert" className="text-xs text-danger">
          {problem}
        </span>
      )}
    </div>
  );
}
