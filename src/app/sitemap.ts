import type { MetadataRoute } from "next";

// Solo la portada: los enlaces de cobro y los comprobantes son privados de cada negocio.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: "https://cobra-usdc.vercel.app/", changeFrequency: "monthly", priority: 1 }];
}
