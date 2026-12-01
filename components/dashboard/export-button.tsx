"use client";

import { Download } from "lucide-react";
import { useState, type MouseEvent } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const FAILED = "Couldn't download. Check your connection and try again.";

/** The file name the server chose, or null. */
export function fileNameFrom(disposition: string | null): string | null {
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? null;
}

/**
 * Downloads an export. A plain download link saved the server's error (too many exports, for
 * example) as a broken file (QA #62); here it shows next to the button. Still a real link, so
 * opening it in a new tab works.
 */
export function ExportButton({ href, label = "Export CSV", className }: { href: string; label?: string; className?: string }) {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const download = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setProblem(null);
    try {
      const response = await fetch(href, { cache: "no-store" });
      const name = fileNameFrom(response.headers.get("content-disposition"));
      // Every export is sent with a file name. Anything else is a message, or the sign-in page.
      if (!response.ok || !name) {
        const isText = response.headers.get("content-type")?.startsWith("text/plain");
        setProblem(isText ? (await response.text()).slice(0, 200) || FAILED : response.redirected ? "Your session ended. Sign in again to download." : FAILED);
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      // Later: some browsers only start reading the file after this click has finished.
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setProblem(FAILED);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={cn("flex flex-col items-start gap-2", className)}>
      <Button asChild variant="secondary">
        <a href={href} download onClick={download} aria-busy={pending || undefined}>
          <Download aria-hidden="true" className="size-4" />
          {pending ? "Preparing..." : label}
        </a>
      </Button>
      {problem && (
        <p role="alert" className="max-w-xs text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
