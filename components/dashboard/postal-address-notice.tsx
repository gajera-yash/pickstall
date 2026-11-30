import Link from "next/link";

import { Alert, AlertDescription } from "@/components/ui/alert";

/** Shown while the store has no postal address (D-139): its marketing emails are not sent. */
export function PostalAddressNotice() {
  return (
    <Alert variant="info">
      <AlertDescription>
        Broadcasts, welcome emails, cart reminders and review requests are not sent until you add a postal address. Emails missed before then are not sent later. Order emails still go out.{" "}
        <Link href="/dashboard/marketing/emails#postal-address" className="font-semibold text-blue underline underline-offset-4">
          Add your postal address
        </Link>
      </AlertDescription>
    </Alert>
  );
}
