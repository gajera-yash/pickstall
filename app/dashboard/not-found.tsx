import { SearchX } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

// 404 inside the dashboard: the sidebar and top bar stay, with words for the creator.
export default function DashboardNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Page not found"
      action={
        <Button asChild variant="secondary" className="mt-1">
          <Link href="/dashboard">Back to My Store</Link>
        </Button>
      }
    >
      This page or product doesn&apos;t exist, or it was deleted.
    </EmptyState>
  );
}
