import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

/**
 * A GET search box for admin lists (works without JavaScript). With `asFields` it renders only the
 * box and button, for a form of the page's own that also carries the other filters (D-153).
 */
export function AdminSearch({ action, q, placeholder, label, asFields = false }: { action?: string; q?: string; placeholder: string; label: string; asFields?: boolean }) {
  const fields = (
    <>
      <InputGroup className="h-10 sm:w-96">
        <InputGroupInput type="search" name="q" aria-label={label} defaultValue={q ?? ""} maxLength={200} placeholder={placeholder} className="text-sm" />
        <InputGroupAddon>
          <Search aria-hidden="true" className="size-4" />
        </InputGroupAddon>
      </InputGroup>
      <Button type="submit" className="sr-only">
        Search
      </Button>
    </>
  );
  if (asFields) return <div className="flex flex-col gap-2 sm:flex-row sm:items-center">{fields}</div>;
  return (
    <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-center">
      {fields}
    </form>
  );
}
