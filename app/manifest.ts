import type { MetadataRoute } from "next";

import { APP_NAME } from "@/lib/config";
import { ONE_LINER } from "@/lib/seo/site-facts";
import { THEME_PRESETS } from "@/lib/themes";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: ONE_LINER,
    start_url: "/",
    display: "standalone",
    background_color: THEME_PRESETS.clean.background,
    theme_color: THEME_PRESETS.clean.accent,
    icons: [
      { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
      { src: "/brand/pickstall.jpg", sizes: "512x512", type: "image/jpeg" },
    ],
  };
}
