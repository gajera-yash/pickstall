import { z } from "zod";

import { cleanText } from "@/lib/products/text";

// The creator's postal address (D-139), shown in the footer of every marketing email a store sends:
// broadcasts, the welcome email, the abandoned cart reminder and the review request. Without one,
// those emails are not sent. Order, call and sign-in emails do not use it. Pure and client-safe.

export const POSTAL_ADDRESS_LIMITS = { line1: 120, line2: 120, city: 80, region: 80, postalCode: 20, country: 60 } as const;

/** Region and postal code are optional: not every country has them. */
export type PostalAddress = { line1: string; line2: string | null; city: string; region: string | null; postalCode: string | null; country: string };

export const POSTAL_ADDRESS_MISSING = "Add your postal address in Email design first. Marketing emails must show it.";
/** What an editor's preview shows while there is no address. Never sent. */
export const POSTAL_ADDRESS_PLACEHOLDER = "(your postal address)";

/** Links and email addresses do not belong in an address, and mail apps would make them clickable. */
const LINK = /https?:|www\.|@/i;

function part(max: number, label: string, required: boolean) {
  return z
    .string()
    .max(1000, { error: `${label}: use ${max} characters or fewer.` })
    .transform((value) => cleanText(value.replace(/\s+/g, " ")))
    .pipe(
      z
        .string()
        .max(max, { error: `${label}: use ${max} characters or fewer.` })
        .refine((value) => !LINK.test(value), { error: `${label}: links and email addresses can't be used here.` })
        .refine((value) => (required ? /[\p{L}\p{N}]/u.test(value) : true), { error: `${label}: fill this in.` }),
    );
}

const optionalPart = (max: number, label: string) =>
  part(max, label, false)
    .nullish()
    .transform((value) => value || null);

const addressShape = {
  line1: part(POSTAL_ADDRESS_LIMITS.line1, "Address line 1", true),
  line2: optionalPart(POSTAL_ADDRESS_LIMITS.line2, "Address line 2"),
  city: part(POSTAL_ADDRESS_LIMITS.city, "City", true),
  region: optionalPart(POSTAL_ADDRESS_LIMITS.region, "State or region"),
  postalCode: optionalPart(POSTAL_ADDRESS_LIMITS.postalCode, "Postal code"),
  country: part(POSTAL_ADDRESS_LIMITS.country, "Country", true),
};

const savedAddress = z.object(addressShape);

/** The form: the address, and the creator's confirmation that it is theirs. */
export const postalAddressInput = z
  .object({ ...addressShape, confirmed: z.literal(true, { error: "Confirm that this is your address." }) })
  .transform(({ line1, line2, city, region, postalCode, country }): PostalAddress => ({ line1, line2, city, region, postalCode, country }));

/** A saved address, or null when it is missing or not complete (the email is then not sent). */
export function postalAddressOf(value: unknown): PostalAddress | null {
  const parsed = savedAddress.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The address on one line, as plain text: escape it before putting it in HTML. */
export function formatPostalAddress(address: PostalAddress): string {
  const region = [address.region, address.postalCode].filter(Boolean).join(" ");
  return [address.line1, address.line2, address.city, region, address.country].filter(Boolean).join(", ");
}
