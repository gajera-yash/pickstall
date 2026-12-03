import Image from "next/image";
import Link from "next/link";

import { APP_NAME } from "@/lib/config";
import { cn } from "@/lib/utils";

import logo from "@/public/brand/pickstall-logo.webp";

/**
 * The Pickstall logo (D-026) as a link to the home page. The file has a near-white background,
 * so `mix-blend-multiply` lets it sit on white and on the subtle auth background without a box.
 * Size it with a height class, for example `h-8` in the app and `h-12` on auth pages.
 * `href` defaults to "/"; store pages pass a tagged home link (D-119). On a dark background, `onDark`
 * puts it on a small white tile, because the blend would make it disappear there (D-151).
 */
export function Wordmark({ className, priority = false, href = "/", onDark = false }: { className?: string; priority?: boolean; href?: string; onDark?: boolean }) {
  return (
    <Link href={href} aria-label={`${APP_NAME} home`} className={cn("inline-flex shrink-0", onDark && "box-content rounded-sm bg-surface px-1.5 py-0.5", className)}>
      <Image src={logo} alt={APP_NAME} priority={priority} sizes="240px" className="h-full w-auto mix-blend-multiply" />
    </Link>
  );
}
