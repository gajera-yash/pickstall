import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthHeading, AuthShell } from "@/components/auth/auth-shell";
import { LoginForm, type LoginNotice } from "@/components/auth/login-form";
import { LoginFormSkeleton } from "@/components/auth/login-form-skeleton";
import { getCurrentUser } from "@/lib/auth/guards";
import { resolvePostLoginPath } from "@/lib/auth/post-login";
import { safeNextPath } from "@/lib/auth/redirect";
import { APP_NAME } from "@/lib/config";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = { title: `Sign in | ${APP_NAME}` };

const NOTICES: Record<string, LoginNotice> = {
  callback: {
    title: "Google sign-in didn't finish",
    description: "Try again, or use your email.",
  },
  google: {
    title: "Couldn't start Google sign-in",
    description: "Use your email instead.",
  },
  expired: {
    title: "Your session expired",
    description: "Sign in again. You'll go back to where you were, so you can finish what you started.",
  },
};

const linkClass = "text-blue underline underline-offset-4 hover:text-blue-hover";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell
      footer={
        <>
          <p className="text-sm font-medium text-ink">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className={linkClass}>
              Sign up
            </Link>
          </p>
          <p className="text-xs font-medium text-mute">
            By continuing you agree to the{" "}
            <Link href="/terms" className={linkClass}>
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className={linkClass}>
              Privacy Policy
            </Link>
            .
          </p>
        </>
      }
    >
      <AuthHeading>Sign in to {APP_NAME}</AuthHeading>
      {/* Query params are request data, so the form renders behind a boundary (Cache Components). */}
      <Suspense fallback={<LoginFormSkeleton />}>
        <LoginFormWithParams searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function LoginFormWithParams({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const error = first(params.error);

  // Already signed in: the same destination as right after signing in (a safe `next`, or home).
  const user = await getCurrentUser();
  if (user) redirect(await resolvePostLoginPath(user.id, first(params.next), user.email));

  return (
    <LoginForm
      next={safeNextPath(first(params.next))}
      notice={error ? (NOTICES[error] ?? null) : null}
      googleEnabled={publicEnv.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true"}
    />
  );
}
