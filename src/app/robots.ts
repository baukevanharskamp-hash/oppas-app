import type { MetadataRoute } from "next";

// Besloten app: niet indexeren.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
