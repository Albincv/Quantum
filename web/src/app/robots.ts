import type { MetadataRoute } from "next";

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
