import type { MetadataRoute } from "next";

// Written once at build time, so it also works in the static export.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/player", "/staff", "/api/"],
    },
    sitemap: "https://quantumgalaxy.in/sitemap.xml",
  };
}
