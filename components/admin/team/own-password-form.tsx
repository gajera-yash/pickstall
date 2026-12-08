"use client";

import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField, describedBy } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { changeOwnPasswordAction } from "@/lib/admin/staff-actions";
import { STAFF_PASSWORD_MAX, STAFF_PASSWORD_MIN } from "@/lib/admin/staff-rules";
import { errorFor, type Result } from "@/lib/result";

const HINT = `At least ${STAFF_PASSWORD_MIN} characters.`;

/** A staff user changes their own password (D-155). Their other sessions end; this one stays. */
export function OwnPasswordForm() {
  const [values, setValues] = useState({ current: "", next: "", confirm: "" });
  const [result, setResult] = useState<Result<null> | null>(null);
  const [pending, start] = useTransition();
  const failed = result && !result.ok ? result : null;
  const set = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement>) => setValues((current) => ({ ...current, [key]: event.target.value }));

  const save = () =>
    start(async () => {
      const saved = await changeOwnPasswordAction(values);
      setResult(saved);
      if (saved.ok) setValues({ current: "", next: "", confirm: "" });
    });

  const field = (key: keyof typeof values, label: string, autoComplete: string, hint?: string) => {
    const id = `own-password-${key}`;
    const error = errorFor(failed, key);
    return (
      <FormField id={id} label={label} error={error} hint={hint}>
        <Input
          id={id}
          type="password"
          value={values[key]}
          onChange={set(key)}
          autoComplete={autoComplete}
          maxLength={STAFF_PASSWORD_MAX}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
        />
      </FormField>
    );
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {field("current", "Current password", "current-password")}
      {field("next", "New password", "new-password", HINT)}
      {field("confirm", "New password again", "new-password")}
      {result?.ok && (
        <Alert variant="success" role="status">
          <AlertDescription>Password changed. Your other sessions were signed out.</AlertDescription>
        </Alert>
      )}
      {failed && !failed.field && (
        <Alert variant="error" role="alert">
          <AlertDescription>{failed.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" loading={pending} className="self-start">
        Change password
      </Button>
    </form>
  );
}
