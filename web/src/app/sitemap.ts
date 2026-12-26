import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/data";

// Written once at build time, so it also works in the static export.
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/arena`, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/rules`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];
}
