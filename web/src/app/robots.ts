import type { MetadataRoute } from "next";
import { env, isDev } from "@/lib/env";

const BOTS_SIN_PUBLICO = ["AhrefsBot", "SemrushBot", "MJ12bot", "DotBot", "Bytespider", "PetalBot", "DataForSeoBot", "BLEXBot", "barkrowler", "SeekportBot"];

// Buscadores: en PROD todo lo público; nunca el panel, la cuenta ni la compra. Fuera de PROD, nada.
export default function robots(): MetadataRoute.Robots {
  if (isDev) return { rules: { userAgent: "*", disallow: "/" } };
  const base = env.siteUrl || "https://darfproductions.com";
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/panel", "/cuenta", "/comprar", "/expediente", "/auth", "/entrar", "/vista-previa", "/g/", "/f/"] },
      // Robots de herramientas SEO y de rastreo masivo: no traen público y gastan CPU de Vercel en cada página (2026-12-15).
      { userAgent: BOTS_SIN_PUBLICO, disallow: "/" },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
