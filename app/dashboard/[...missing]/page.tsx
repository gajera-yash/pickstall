import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Page not found" };

// Any unknown address under /dashboard, so its 404 keeps the dashboard layout (not-found.tsx here).
// Real pages always win over this catch-all.
export default function MissingDashboardPage() {
  return (
    <Suspense fallback={null}>
      <Missing />
    </Suspense>
  );
}

async function Missing(): Promise<never> {
  await connection(); // at request time, never while prerendering
  notFound();
}
