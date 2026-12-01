"use client";

import { MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { Field } from "@/components/dashboard/editor-fields";
import { showField } from "@/components/dashboard/show-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { savePostalAddressAction } from "@/lib/postal-address/actions";
import { formatPostalAddress, POSTAL_ADDRESS_LIMITS, type PostalAddress } from "@/lib/postal-address/rules";
import { errorFor } from "@/lib/result";

type Key = keyof PostalAddress;

const FIELDS: { key: Key; label: string; autoComplete: string; wide?: boolean }[] = [
  { key: "line1", label: "Address line 1", autoComplete: "address-line1", wide: true },
  { key: "line2", label: "Address line 2 (optional)", autoComplete: "address-line2", wide: true },
  { key: "city", label: "City", autoComplete: "address-level2" },
  { key: "region", label: "State or region (optional)", autoComplete: "address-level1" },
  { key: "postalCode", label: "Postal code (optional)", autoComplete: "postal-code" },
  { key: "country", label: "Country", autoComplete: "country-name" },
];

function valuesOf(address: PostalAddress | null): Record<Key, string> {
  return { line1: address?.line1 ?? "", line2: address?.line2 ?? "", city: address?.city ?? "", region: address?.region ?? "", postalCode: address?.postalCode ?? "", country: address?.country ?? "" };
}

/**
 * The creator's postal address (D-139), required in the footer of their marketing emails. The
 * creator confirms it on every save; we cannot check that mail reaches it.
 */
export function PostalAddressForm({ initial }: { initial: PostalAddress | null }) {
  const router = useRouter();
  const [values, setValues] = useState(() => valuesOf(initial));
  const [saved, setSaved] = useState(initial);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<Extract<Awaited<ReturnType<typeof savePostalAddressAction>>, { ok: false }> | null>(null);
  const [done, setDone] = useState(false);
  const [saving, startSave] = useTransition();
  const isFieldError = [...FIELDS.map(({ key }) => key), "confirmed"].some((field) => errorFor(error, field));
  const confirmError = errorFor(error, "confirmed");

  // Show the first problem; it may be above what is on screen.
  useEffect(() => {
    if (error?.field) showField(`address-${error.field}`);
  }, [error]);

  const save = () =>
    startSave(async () => {
      setError(null);
      setDone(false);
      const result = await savePostalAddressAction({ ...values, confirmed });
      if (!result.ok) {
        setError(result);
        return;
      }
      setSaved(result.data.address);
      setValues(valuesOf(result.data.address));
      setConfirmed(false);
      setDone(true);
      router.refresh();
    });

  return (
    <section id="postal-address" aria-labelledby="postal-address-title" className="flex scroll-mt-24 flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-blue-soft text-blue">
          <MapPin className="size-5" />
        </span>
        <div className="flex flex-col gap-0.5">
          <h2 id="postal-address-title" className="font-display text-h3">
            Postal address
          </h2>
          <p className="text-sm text-mute">
            Shown at the bottom of your broadcasts, welcome emails, cart reminders and review requests. Without it, these emails are not sent.{" "}
            <strong className="text-ink">Everyone who gets one can see this address.</strong> The rules on which addresses you can use depend on the country.
          </p>
        </div>
      </div>

      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(({ key, label, autoComplete, wide }) => {
            const problem = errorFor(error, key);
            return (
              <div key={key} className={wide ? "sm:col-span-2" : undefined}>
                <Field id={`address-${key}`} label={label} error={problem}>
                  <Input
                    id={`address-${key}`}
                    value={values[key]}
                    maxLength={POSTAL_ADDRESS_LIMITS[key]}
                    autoComplete={autoComplete}
                    aria-invalid={problem ? true : undefined}
                    aria-describedby={problem ? `address-${key}-error` : undefined}
                    onChange={(event) => {
                      setValues((current) => ({ ...current, [key]: event.target.value }));
                      setDone(false);
                    }}
                  />
                </Field>
              </div>
            );
          })}
        </div>

        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <Checkbox
            id="address-confirmed"
            checked={confirmed}
            onCheckedChange={(checked) => setConfirmed(checked === true)}
            aria-invalid={confirmError ? true : undefined}
            aria-describedby={confirmError ? "address-confirmed-error" : undefined}
          />
          This is my current address, and I can get mail there.
        </label>
        {confirmError && (
          <p id="address-confirmed-error" role="alert" className="text-sm text-danger">
            {confirmError}
          </p>
        )}

        {saved && (
          <p className="text-sm break-words text-mute">
            Your emails show: <span className="text-ink">{formatPostalAddress(saved)}</span>
          </p>
        )}
        {error && !isFieldError && (
          <Alert variant="error" role="alert">
            <AlertDescription>{error.error}</AlertDescription>
          </Alert>
        )}
        {done && (
          <Alert variant="success" role="status">
            <AlertDescription>Saved. New marketing emails show this address.</AlertDescription>
          </Alert>
        )}
        <Button type="submit" className="self-end" loading={saving}>
          Save address
        </Button>
      </form>
    </section>
  );
}
