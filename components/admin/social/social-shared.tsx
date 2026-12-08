"use client";

import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Result } from "@/lib/result";

// Shared pieces of the Social tabs (D-156): the row menu with a delete confirmation, and the
// form-level error.

export type PersonOption = { id: string; name: string };
export type PostOption = { id: string; code: string; title: string };

/** The result with one field's error removed once that field is edited (null when none are left). */
export function withoutFieldError(result: Result<unknown> | null, field: string): Result<unknown> | null {
  if (!result || result.ok) return result;
  if (!result.fields) return result.field === field ? null : result;
  if (!Object.hasOwn(result.fields, field)) return result;
  const fields = Object.fromEntries(Object.entries(result.fields).filter(([key]) => key !== field));
  const first = Object.entries(fields)[0];
  return first ? { ok: false, error: first[1], field: first[0], fields } : null;
}

export function FormProblem({ result }: { result: Result<unknown> | null }) {
  if (!result || result.ok || result.field) return null;
  return (
    <Alert variant="error" role="alert">
      <AlertDescription>{result.error}</AlertDescription>
    </Alert>
  );
}

/** "⋯" on a row: Edit opens the row's form; Delete asks first. */
export function RowMenu({ label, what, onEdit, onDelete }: { label: string; what: string; onEdit: () => void; onDelete: () => Promise<Result<unknown>> }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const remove = () =>
    start(async () => {
      setProblem(null);
      const result = await onDelete();
      if (!result.ok) {
        setProblem(result.error);
        return;
      }
      setConfirm(false);
      router.refresh();
    });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${label}`}>
            <MoreHorizontal aria-hidden="true" className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil aria-hidden="true" className="size-4" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => (setProblem(null), setConfirm(true))} className="text-danger">
            <Trash2 aria-hidden="true" className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {label}?</DialogTitle>
            <DialogDescription>{what}</DialogDescription>
          </DialogHeader>
          {problem && (
            <Alert variant="error">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirm(false)} disabled={pending}>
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

/** A dialog with a form, a footer with Cancel and the save button. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  formId,
  saveLabel,
  pending,
  onSubmit,
  wide,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  formId: string;
  saveLabel: string;
  pending: boolean;
  onSubmit: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={wide ? "sm:max-w-[720px]" : "sm:max-w-[560px]"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          id={formId}
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {children}
        </form>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {saveLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
