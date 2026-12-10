"use client";

import type { ComponentProps } from "react";
import { Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";

/** Submit button for Plan actions so clicking shows immediate feedback while PayPal/Stripe loads. */
export function PlanSubmitButton({
  pendingLabel,
  disabled,
  children,
  ...props
}: ComponentProps<typeof Button> & { pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={Boolean(disabled) || pending} aria-busy={pending} {...props}>
      {pending ? (
        <>
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
