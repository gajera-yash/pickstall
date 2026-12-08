import { z } from "zod";

import { ADMIN_SECTIONS, cleanSections } from "@/lib/admin/permissions";

// Staff form rules (D-155). Pure, shared by the Team form and the server actions.

export const STAFF_USERNAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/;
export const STAFF_PASSWORD_MIN = 10;
export const STAFF_PASSWORD_MAX = 200;

export const staffUsername = z
  .string()
  .trim()
  .regex(STAFF_USERNAME_PATTERN, { error: "Use 3 to 32 letters, numbers, dots, dashes or underscores, starting with a letter or number." });

export const staffPassword = z
  .string()
  .min(STAFF_PASSWORD_MIN, { error: `Use at least ${STAFF_PASSWORD_MIN} characters.` })
  .max(STAFF_PASSWORD_MAX, { error: `Use at most ${STAFF_PASSWORD_MAX} characters.` });

export const staffSections = z
  .array(z.string())
  .max(20)
  .transform((values) => cleanSections(values))
  .pipe(z.array(z.enum(ADMIN_SECTIONS)).min(1, { error: "Tick at least one section." }));

export const createStaffInput = z.object({ username: staffUsername, password: staffPassword, sections: staffSections });

export const staffId = z.uuid();

export const updateStaffInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sections"), id: staffId, sections: staffSections }),
  z.object({ action: z.literal("password"), id: staffId, password: staffPassword }),
  z.object({ action: z.literal("disable"), id: staffId }),
  z.object({ action: z.literal("enable"), id: staffId }),
  z.object({ action: z.literal("delete"), id: staffId }),
]);

export const changeOwnPasswordInput = z
  .object({ current: z.string().min(1, { error: "Enter your current password." }).max(STAFF_PASSWORD_MAX), next: staffPassword, confirm: z.string() })
  .refine((value) => value.next === value.confirm, { path: ["confirm"], error: "The two new passwords don't match." })
  .refine((value) => value.next !== value.current, { path: ["next"], error: "Pick a password you haven't used here." });
