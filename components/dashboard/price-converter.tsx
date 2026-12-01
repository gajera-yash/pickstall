"use client";

import { ArrowRightLeft } from "lucide-react";
import { useRef, useState, useTransition } from "react";

import { CurrencyPicker } from "@/components/dashboard/currency-picker";
import { Field, MoneyInput } from "@/components/dashboard/editor-fields";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CURRENCIES, type Currency } from "@/lib/config";
import { convertPriceAction, type ConvertedPrice } from "@/lib/exchange/actions";

/** "Dec 1, 2026" for a YYYY-MM-DD date, the same in every time zone. */
const formatRateDate = (date: string) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date));

/**
 * "Convert price" under a price field (D-146): the creator types an amount in another currency and
 * gets a price in the store's currency at today's reference rate. Only "Use this price" changes the
 * field, and only saving the editor changes the product.
 */
export function PriceConverter({ fieldId, currency, onUse }: { fieldId: string; currency: string; onUse: (price: string) => void }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<Currency>(currency === "usd" ? "eur" : "usd");
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<ConvertedPrice | null>(null);
  const [problem, setProblem] = useState<{ text: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  // A result for an amount or currency that has changed since must never be shown.
  const request = useRef(0);
  const code = currency.toUpperCase();
  const id = `${fieldId}-convert`;

  const changed = () => {
    request.current += 1;
    setResult(null);
    setProblem(null);
  };

  const convert = () => {
    if (pending) return;
    changed();
    const current = request.current;
    startTransition(async () => {
      const answer = await convertPriceAction({ amount, from }).catch(() => ({ ok: false as const, error: "Couldn't convert. Check your connection and try again.", field: undefined }));
      if (current !== request.current) return;
      if (answer.ok) setResult(answer.data);
      else setProblem({ text: answer.error, field: answer.field });
    });
  };

  const use = (converted: ConvertedPrice) => {
    onUse(converted.price);
    changed();
    setAmount("");
    setOpen(false);
    document.getElementById(fieldId)?.focus();
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <Button type="button" variant="secondary" size="sm" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        <ArrowRightLeft aria-hidden="true" className="size-4" />
        Convert price
      </Button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={`Convert a price to ${code}`}
          className="flex w-full flex-col gap-4 rounded-md border border-line p-4"
          // Enter in the amount converts; it must not save the whole editor.
          onKeyDown={(event) => {
            if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement) || event.target.id !== `${id}-amount`) return;
            event.preventDefault();
            convert();
          }}
        >
          <CurrencyPicker
            id={`${id}-from`}
            label="Convert from"
            hint={`Your price stays in ${code}.`}
            submit={false}
            value={from}
            onChange={(next) => {
              setFrom(next);
              changed();
            }}
            locked={false}
            allowed={CURRENCIES.filter((option) => option !== currency)}
            error={problem?.field === "from" ? problem.text : null}
          />
          <Field id={`${id}-amount`} label={`Amount in ${from.toUpperCase()}`} error={problem?.field === "amount" ? problem.text : null}>
            <MoneyInput
              id={`${id}-amount`}
              currency={from}
              value={amount}
              onChange={(value) => {
                setAmount(value.slice(0, 20));
                changed();
              }}
              invalid={problem?.field === "amount"}
            />
          </Field>
          <Button type="button" variant="secondary" size="sm" className="self-start" onClick={convert} loading={pending}>
            Convert
          </Button>
          {problem && !problem.field && (
            <Alert variant="error">
              <AlertDescription>{problem.text}</AlertDescription>
            </Alert>
          )}
          <div role="status">
            {result && (
              <div className="flex flex-col items-start gap-3 rounded-md bg-bg-subtle p-3">
                <div className="flex flex-col gap-1">
                  <p className="font-semibold break-words tabular-nums">
                    {result.original} ≈ {result.converted}
                  </p>
                  <p className="text-sm text-mute">
                    {result.rate}. Reference rate from {formatRateDate(result.date)}. The price you use stays fixed and does not follow the rate.
                  </p>
                </div>
                <Button type="button" size="sm" onClick={() => use(result)}>
                  Use this price
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
