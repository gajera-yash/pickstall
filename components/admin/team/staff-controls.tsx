"use client";

import { KeyRound, MoreHorizontal, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FormField, describedBy } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ADMIN_SECTION_LABELS, ADMIN_SECTIONS, type AdminSection } from "@/lib/admin/permissions";
import { createStaffAction, updateStaffAction } from "@/lib/admin/staff-actions";
import { STAFF_PASSWORD_MAX, STAFF_PASSWORD_MIN } from "@/lib/admin/staff-rules";
import { errorFor, type Result } from "@/lib/result";

// Team page controls (D-155): add a staff user, change what they may open, set a new password,
// turn them off or on, delete them. The server checks everything again (owner only).

const PASSWORD_HINT = `At least ${STAFF_PASSWORD_MIN} characters. Share it with them yourself; it is never shown again.`;

/** Ticks for the admin sections, in menu order. */
function SectionPicker({ value, onChange, error }: { value: AdminSection[]; onChange: (next: AdminSection[]) => void; error: string | null }) {
  const toggle = (section: AdminSection, on: boolean) => onChange(ADMIN_SECTIONS.filter((item) => (item === section ? on : value.includes(item))));
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? "staff-sections-error" : undefined}>
      <legend className="mb-1 text-sm font-semibold">Sections they can open</legend>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        {ADMIN_SECTIONS.map((section) => (
          <label key={section} className="flex min-h-8 cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox checked={value.includes(section)} onCheckedChange={(checked) => toggle(section, checked === true)} aria-invalid={error ? true : undefined} />
            {ADMIN_SECTION_LABELS[section]}
          </label>
        ))}
      </div>
      <div className="flex gap-3 text-sm">
        <Button type="button" variant="link" size="sm" onClick={() => onChange([...ADMIN_SECTIONS])}>
          Tick all
        </Button>
        <Button type="button" variant="link" size="sm" onClick={() => onChange([])}>
          Clear
        </Button>
      </div>
      {error && (
        <p id="staff-sections-error" className="text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function FormProblem({ result }: { result: Result<unknown> | null }) {
  if (!result || result.ok || result.field) return null;
  return (
    <Alert variant="error" role="alert">
      <AlertDescription>{result.error}</AlertDescription>
    </Alert>
  );
}

/** "Add staff user": username, password and sections. */
export function AddStaffButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sections, setSections] = useState<AdminSection[]>([]);
  const [result, setResult] = useState<Result<unknown> | null>(null);
  const [pending, start] = useTransition();
  const failed = result && !result.ok ? result : null;

  const reset = () => {
    setUsername("");
    setPassword("");
    setSections([]);
    setResult(null);
  };
  const save = () =>
    start(async () => {
      const saved = await createStaffAction({ username, password, sections });
      setResult(saved);
      if (!saved.ok) return;
      setOpen(false);
      reset();
      router.refresh();
    });

  const userError = errorFor(failed, "username");
  const passwordError = errorFor(failed, "password");
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" className="size-5" />
        Add staff user
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Add a staff user</DialogTitle>
            <DialogDescription>They sign in at /admin/login and see only the sections you tick.</DialogDescription>
          </DialogHeader>
          <form
            id="add-staff-form"
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <FormField id="staff-username" label="Username" error={userError} hint="3 to 32 letters, numbers, dots, dashes or underscores.">
              <Input
                id="staff-username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={32}
                required
                aria-invalid={userError ? true : undefined}
                aria-describedby={describedBy("staff-username", userError, "hint")}
              />
            </FormField>
            <FormField id="staff-password" label="Password" error={passwordError} hint={PASSWORD_HINT}>
              <Input
                id="staff-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={STAFF_PASSWORD_MIN}
                maxLength={STAFF_PASSWORD_MAX}
                required
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={describedBy("staff-password", passwordError, PASSWORD_HINT)}
              />
            </FormField>
            <SectionPicker value={sections} onChange={setSections} error={errorFor(failed, "sections")} />
            <FormProblem result={result} />
          </form>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="add-staff-form" loading={pending}>
              Add staff user
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

type Dialogs = "access" | "password" | "toggle" | "delete" | null;

/** The menu on one staff row. */
export function StaffMenu({ id, username, sections, active }: { id: string; username: string; sections: AdminSection[]; active: boolean }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [picked, setPicked] = useState<AdminSection[]>(sections);
  const [password, setPassword] = useState("");
  const [result, setResult] = useState<Result<unknown> | null>(null);
  const [pending, start] = useTransition();
  const failed = result && !result.ok ? result : null;

  const openDialog = (next: Exclude<Dialogs, null>) => {
    setResult(null);
    setPicked(sections);
    setPassword("");
    setDialog(next);
  };
  const run = (input: Record<string, unknown>) =>
    start(async () => {
      const saved = await updateStaffAction({ id, ...input });
      setResult(saved);
      if (!saved.ok) return;
      setDialog(null);
      setPassword("");
      router.refresh();
    });
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  const passwordError = errorFor(failed, "password");

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${username}`}>
            <MoreHorizontal aria-hidden="true" className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => openDialog("access")}>
            <Pencil aria-hidden="true" className="size-4" />
            Change access
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openDialog("password")}>
            <KeyRound aria-hidden="true" className="size-4" />
            Set new password
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openDialog("toggle")}>
            <Power aria-hidden="true" className="size-4" />
            {active ? "Turn off" : "Turn on"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openDialog("delete")} className="text-danger">
            <Trash2 aria-hidden="true" className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialog === "access"} onOpenChange={close}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Access for {username}</DialogTitle>
            <DialogDescription>Changes apply on their next page load.</DialogDescription>
          </DialogHeader>
          <SectionPicker value={picked} onChange={setPicked} error={errorFor(failed, "sections")} />
          <FormProblem result={result} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDialog(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" onClick={() => run({ action: "sections", sections: picked })} loading={pending}>
              Save access
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "password"} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New password for {username}</DialogTitle>
            <DialogDescription>They are signed out everywhere and sign in again with the new password.</DialogDescription>
          </DialogHeader>
          <form
            id="staff-password-form"
            onSubmit={(event) => {
              event.preventDefault();
              run({ action: "password", password });
            }}
          >
            <FormField id={`staff-new-password-${id}`} label="New password" error={passwordError} hint={PASSWORD_HINT}>
              <Input
                id={`staff-new-password-${id}`}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={STAFF_PASSWORD_MIN}
                maxLength={STAFF_PASSWORD_MAX}
                required
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={describedBy(`staff-new-password-${id}`, passwordError, PASSWORD_HINT)}
              />
            </FormField>
          </form>
          <FormProblem result={result} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDialog(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form="staff-password-form" loading={pending}>
              Set password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "toggle"} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{active ? `Turn off ${username}?` : `Turn on ${username}?`}</DialogTitle>
            <DialogDescription>
              {active ? "They are signed out now and can't sign in until you turn them on again." : "They can sign in again with their current password."}
            </DialogDescription>
          </DialogHeader>
          <FormProblem result={result} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDialog(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant={active ? "destructive" : "default"} onClick={() => run({ action: active ? "disable" : "enable" })} loading={pending}>
              {active ? "Turn off" : "Turn on"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "delete"} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {username}?</DialogTitle>
            <DialogDescription>They are signed out and the user is removed for good. Their past actions stay in the audit log.</DialogDescription>
          </DialogHeader>
          <FormProblem result={result} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDialog(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => run({ action: "delete" })} loading={pending}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
