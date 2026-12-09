"use client";

import { Check, Copy, UserPlus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type CopyState = "idle" | "copied" | "failed";

/**
 * "Invite a creator" (D-158): the creator's own invite link with a copy button, and how many creators
 * joined through it. Counts only; never who they are. The copy result is announced to screen readers.
 */
export function InviteCard({ link, joined, published }: { link: string; joined: number | null; published: number | null }) {
  const [copy, setCopy] = useState<CopyState>("idle");
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-bg-subtle">
          <UserPlus className="size-4" />
        </span>
        <h2 className="font-display text-h4">Invite a creator</h2>
      </div>
      <p className="text-sm text-mute">Know someone who sells guides, templates or courses? Send them your link.</p>
      <div className="flex items-center gap-2 rounded-md border border-line bg-bg-subtle px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{link}</span>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(`https://${link}`);
              setCopy("copied");
              setTimeout(() => setCopy("idle"), 1500);
            } catch {
              setCopy("failed");
            }
          }}
        >
          {copy === "copied" ? <Check aria-hidden="true" className="size-4 text-mint" /> : <Copy aria-hidden="true" className="size-4" />}
          {copy === "copied" ? "Copied" : "Copy"}
        </Button>
      </div>
      <span role="status" className="sr-only">
        {copy === "copied" ? "Invite link copied" : copy === "failed" ? "Couldn't copy. Select the link and copy it yourself." : ""}
      </span>
      {copy === "failed" && <p className="text-xs text-danger">Couldn&apos;t copy. Select the link and copy it yourself.</p>}
      <p className="text-sm">
        {joined === null ? (
          <span className="text-mute">Your invite numbers can&apos;t load right now.</span>
        ) : joined === 0 ? (
          <span className="text-mute">No one has joined through your link yet.</span>
        ) : (
          <>
            <strong>{joined}</strong> {joined === 1 ? "creator" : "creators"} joined through your link, <strong>{published ?? 0}</strong> {published === 1 ? "has" : "have"} published.
          </>
        )}
      </p>
    </Card>
  );
}
