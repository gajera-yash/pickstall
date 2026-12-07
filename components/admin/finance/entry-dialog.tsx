"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField, describedBy } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FINANCE_FOREIGN_CURRENCIES } from "@/lib/config";
import { saveFinanceEntryAction } from "@/lib/finance/actions";
import { FINANCE_TEXT_LIMITS, type FinanceEntryForm } from "@/lib/finance/entry";
import {
  categoriesFor,
  FINANCE_CATEGORY_LABELS,
  FINANCE_KIND_LABELS,
  FINANCE_KINDS,
  FINANCE_PARTIES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  PARTNER_IDS,
  partyLabel,
  type FinanceKind,
} from "@/lib/finance/options";
import { errorFor, type Result } from "@/lib/result";

export type EntryFormState = Required<FinanceEntryForm>;

/** The form of a new entry, dated today (India). */
export function blankEntry(today: string): EntryFormState {
  return {
    kind: "expense",
    day: today,
    amount: "",
    originalAmount: "",
    originalCurrency: "usd",
    category: "",
    party: PARTNER_IDS[0] ?? "company",
    toParty: "",
    counterparty: "",
    description: "",
    method: "upi",
    reference: "",
  };
}

const PARTY_LABEL: Record<FinanceKind, string> = { expense: "Paid by", income: "Received by", transfer: "From" };
const COUNTERPARTY: Record<Exclude<FinanceKind, "transfer">, { label: string; placeholder: string }> = {
  expense: { label: "Vendor (optional)", placeholder: "Vercel, Google Ads, a freelancer..." },
  income: { label: "Source (optional)", placeholder: "Who paid the business" },
};
const partyOptions = FINANCE_PARTIES.map((party) => ({ value: party, label: partyLabel(party) }));

/** The result with one field's error removed, once that field is edited (null when none are left). */
function withoutFieldError(result: Result<unknown> | null, field: string): Result<unknown> | null {
  if (!result || result.ok) return result;
  if (!result.fields) return result.field === field ? null : result;
  if (!Object.hasOwn(result.fields, field)) return result;
  const fields = Object.fromEntries(Object.entries(result.fields).filter(([key]) => key !== field));
  const first = Object.entries(fields)[0];
  return first ? { ok: false, error: first[1], field: first[0], fields } : null;
}

/**
 * Adds or changes one money entry (D-154). With `entryId` it edits that entry; without, it saves a
 * new one (also used by "Duplicate"). The server checks everything again.
 */
export function FinanceEntryDialog({
  open,
  onOpenChange,
  initial,
  entryId,
  title,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: EntryFormState;
  entryId?: string;
  title: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState<EntryFormState>(initial);
  const [result, setResult] = useState<Result<unknown> | null>(null);
  const [pending, start] = useTransition();
  const [lastInitial, setLastInitial] = useState(initial);
  if (lastInitial !== initial) {
    // A new entry to edit or duplicate: start from its values.
    setLastInitial(initial);
    setForm(initial);
    setResult(null);
  }

  const set = <K extends keyof EntryFormState>(key: K, value: EntryFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setResult((current) => withoutFieldError(current, key));
  };
  const changeKind = (kind: FinanceKind) =>
    setForm((current) => ({
      ...current,
      kind,
      category: (categoriesFor(kind) as readonly string[]).includes(current.category) ? current.category : "",
      toParty: kind === "transfer" && !current.toParty ? (FINANCE_PARTIES.find((party) => party !== current.party) ?? "") : current.toParty,
    }));

  const failed = result && !result.ok ? result : null;
  const fieldError = (field: string) => errorFor(failed, field);
  const formError = failed && !failed.field ? failed.error : null;

  const save = () =>
    start(async () => {
      setResult(null);
      const saved = await saveFinanceEntryAction({ id: entryId, entry: form });
      setResult(saved);
      if (!saved.ok) return;
      onOpenChange(false);
      if (!entryId) setForm({ ...initial, day: form.day, party: form.party, method: form.method });
      router.refresh();
    });

  const kind = form.kind;
  const field = (id: keyof EntryFormState) => ({ id: `finance-${id}`, error: fieldError(id) });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Amounts are in rupees. Every change is kept in the audit log.</DialogDescription>
        </DialogHeader>

        <form
          id="finance-entry-form"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          noValidate
        >
          <div className="flex flex-col gap-2">
            <span id="finance-kind-label" className="text-sm font-semibold">
              Type
            </span>
            <ToggleGroup type="single" variant="segment" aria-labelledby="finance-kind-label" value={kind} onValueChange={(value) => value && changeKind(value as FinanceKind)} className="w-full">
              {FINANCE_KINDS.map((option) => (
                <ToggleGroupItem key={option} value={option} className="flex-1">
                  {FINANCE_KIND_LABELS[option]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {kind === "transfer" && <p className="text-xs text-mute">Money moved between partners or the company account, like settling up. It is not an expense or income.</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField {...field("day")} label="Date">
              <Input id="finance-day" type="date" value={form.day} onChange={(event) => set("day", event.target.value)} aria-invalid={fieldError("day") ? true : undefined} aria-describedby={describedBy("finance-day", fieldError("day"))} required />
            </FormField>
            <FormField {...field("amount")} label="Amount (₹)">
              <Input
                id="finance-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="1499"
                value={form.amount}
                onChange={(event) => set("amount", event.target.value)}
                aria-invalid={fieldError("amount") ? true : undefined}
                aria-describedby={describedBy("finance-amount", fieldError("amount"))}
                required
              />
            </FormField>

            {kind !== "transfer" && (
              <FormField {...field("category")} label="Category">
                <ChoiceSelect
                  id="finance-category"
                  value={form.category}
                  onValueChange={(value) => set("category", value)}
                  placeholder="Pick a category"
                  options={categoriesFor(kind).map((category) => ({ value: category, label: FINANCE_CATEGORY_LABELS[category] }))}
                  invalid={Boolean(fieldError("category"))}
                  aria-describedby={describedBy("finance-category", fieldError("category"))}
                />
              </FormField>
            )}

            <FormField {...field("party")} label={PARTY_LABEL[kind]}>
              <ChoiceSelect id="finance-party" value={form.party} onValueChange={(value) => set("party", value)} options={partyOptions} invalid={Boolean(fieldError("party"))} aria-describedby={describedBy("finance-party", fieldError("party"))} />
            </FormField>

            {kind === "transfer" && (
              <FormField {...field("toParty")} label="To">
                <ChoiceSelect
                  id="finance-toParty"
                  value={form.toParty}
                  onValueChange={(value) => set("toParty", value)}
                  placeholder="Who received it"
                  options={partyOptions.filter((option) => option.value !== form.party)}
                  invalid={Boolean(fieldError("toParty"))}
                  aria-describedby={describedBy("finance-toParty", fieldError("toParty"))}
                />
              </FormField>
            )}

            {kind !== "transfer" && (
              <FormField {...field("counterparty")} label={COUNTERPARTY[kind].label}>
                <Input id="finance-counterparty" maxLength={FINANCE_TEXT_LIMITS.counterparty} placeholder={COUNTERPARTY[kind].placeholder} value={form.counterparty} onChange={(event) => set("counterparty", event.target.value)} />
              </FormField>
            )}

            <FormField {...field("method")} label="Paid with">
              <ChoiceSelect id="finance-method" value={form.method} onValueChange={(value) => set("method", value as EntryFormState["method"])} options={PAYMENT_METHODS.map((method) => ({ value: method, label: PAYMENT_METHOD_LABELS[method] }))} />
            </FormField>

            <FormField {...field("reference")} label="Invoice or UTR no. (optional)">
              <Input id="finance-reference" maxLength={FINANCE_TEXT_LIMITS.reference} autoComplete="off" value={form.reference} onChange={(event) => set("reference", event.target.value)} />
            </FormField>
          </div>

          {kind === "expense" && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">Bill in another currency (optional)</legend>
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <Input
                  id="finance-originalAmount"
                  aria-label="Bill amount in the other currency"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="20.00"
                  value={form.originalAmount}
                  onChange={(event) => set("originalAmount", event.target.value)}
                  aria-invalid={fieldError("originalAmount") ? true : undefined}
                  aria-describedby={fieldError("originalAmount") ? "finance-originalAmount-error" : "finance-originalAmount-hint"}
                />
                <ChoiceSelect
                  aria-label="Bill currency"
                  value={form.originalCurrency}
                  onValueChange={(value) => set("originalCurrency", value as EntryFormState["originalCurrency"])}
                  options={FINANCE_FOREIGN_CURRENCIES.map((currency) => ({ value: currency, label: currency.toUpperCase() }))}
                  className="w-24"
                />
              </div>
              {fieldError("originalAmount") ? (
                <p id="finance-originalAmount-error" className="text-sm text-danger">
                  {fieldError("originalAmount")}
                </p>
              ) : (
                <p id="finance-originalAmount-hint" className="text-xs text-mute">
                  For tools billed in dollars: the amount above stays what was actually paid in rupees.
                </p>
              )}
            </fieldset>
          )}

          <FormField {...field("description")} label="Note (optional)">
            <Textarea id="finance-description" rows={2} maxLength={FINANCE_TEXT_LIMITS.description} value={form.description} onChange={(event) => set("description", event.target.value)} placeholder="What it was for" />
          </FormField>

          {formError && (
            <Alert variant="error">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
        </form>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="finance-entry-form" loading={pending}>
            {entryId ? "Save changes" : "Add entry"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
