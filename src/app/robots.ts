import type { MetadataRoute } from "next";

// Sin Disallow: las páginas de cobro y de comprobante llevan "noindex" en la cabecera (next.config.ts),
// y Google solo lo ve si puede rastrearlas.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/" }], sitemap: "https://cobra-usdc.vercel.app/sitemap.xml" };
}
