import { CONTACT_CHANNELS, whatsappDisplay } from "@/content/contacto";
import { env } from "@/lib/env";
import { horarioDeFuncion } from "@/lib/logistica";
import type { DatosPdf, LogosPdf } from "@/lib/pdf-hojas";
import { prepararLogos } from "@/lib/pdf-logos";
import { getTheme } from "@/lib/productions";
import { createClient } from "@/lib/supabase/server";
import { ESTILO_DARF } from "@/lib/ticket-design";
import type { BoletoFisico, LoteFisico } from "@/lib/venta-fisica-rules";

// Lo que necesitan las hojas de un lote: boletos apartados, colores y logo de la obra, horario y contacto.
// La base revisa el permiso (lote_fisico_detalle pide ventas.operar).
export async function cargarHojas(pid: string, lote: string):
  Promise<{ ok: false; message: string } | { ok: true; lote: LoteFisico; boletos: BoletoFisico[]; d: DatosPdf; logoObra: string | null }> {
  const supabase = await createClient();
  const [{ data, error }, { data: kit }] = await Promise.all([
    supabase.rpc("lote_fisico_detalle", { p_lote: lote }),
    supabase.from("productions").select("color_fondo, color_superficie, color_texto, color_acento, logo_path, ambiente_path, frase").eq("id", pid).maybeSingle(),
  ]);
  if (error || !data) return { ok: false, message: error?.message ?? "No se encontró el lote." };
  const l = data as LoteFisico;
  const tema = kit ? getTheme(kit) : null;
  const colores = tema ? { fondo: tema.fondo, sup: tema.superficie, texto: tema.texto, acento: tema.acento }
    : { fondo: ESTILO_DARF.fondo, sup: ESTILO_DARF.superficie, texto: ESTILO_DARF.texto, acento: ESTILO_DARF.acento };
  const { h } = await horarioDeFuncion(l.funcion_id, pid);
  return {
    ok: true, lote: l, boletos: l.boletos.filter((b) => b.estado === "apartado"), logoObra: tema?.logo ?? null,
    d: {
      obra: l.obra, inicia: l.inicia, lugar: l.lugar, puertas: h?.puertas ?? null, colores,
      web: (env.siteUrl || "https://darfproductions.com").replace(/^https?:\/\//, "").replace(/^www\./, ""),
      ig: CONTACT_CHANNELS.find((x) => x.channel === "instagram")?.handle ?? "",
      tt: CONTACT_CHANNELS.find((x) => x.channel === "tiktok")?.handle ?? "",
      wa: whatsappDisplay(env.whatsapp),
    },
  };
}

async function bajar(url: string): Promise<Buffer | null> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Logos del PDF: baja el SVG de DARF (de /public) y el de la obra, y los convierte a JPEG (lib/pdf-logos).
 *  `origen` es el dominio del sitio. */
export async function logosPdf(origen: string, logoObra: string | null, bn: boolean, fondo: string): Promise<LogosPdf> {
  const [darf, obra] = await Promise.all([
    bajar(new URL("/marca/darf-horizontal-blanco.svg", origen).toString()),
    logoObra ? bajar(logoObra.startsWith("http") ? logoObra : new URL(logoObra, origen).toString()) : Promise.resolve(null),
  ]);
  return prepararLogos(darf, obra, bn, fondo);
}
