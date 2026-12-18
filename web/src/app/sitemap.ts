import type { MetadataRoute } from "next";

const BASE = "https://quantumgalaxy.in";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${BASE}/arena`, changeFrequency: "daily", priority: 0.8 },
  ];
}
