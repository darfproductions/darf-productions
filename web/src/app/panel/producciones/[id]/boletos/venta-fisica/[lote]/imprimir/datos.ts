import QRCode from "qrcode";
import { CONTACT_CHANNELS, whatsappDisplay } from "@/content/contacto";
import { env } from "@/lib/env";
import { horarioDeFuncion } from "@/lib/logistica";
import { getTheme } from "@/lib/productions";
import { createClient } from "@/lib/supabase/server";
import { ESTILO_DARF } from "@/lib/ticket-design";
import type { BoletoFisico, LoteFisico, PorHoja } from "@/lib/venta-fisica-rules";
import type { DatosHojas } from "./hojas-html";

// Lo que necesitan las hojas de un lote: boletos apartados, sus QR, colores y logo de la obra, horario y contacto.
// La base revisa el permiso (lote_fisico_detalle pide ventas.operar).
export async function cargarHojas(pid: string, lote: string, n: PorHoja, bn: boolean):
  Promise<{ ok: false; message: string } | { ok: true; lote: LoteFisico; boletos: BoletoFisico[]; qrs: Map<string, string>; d: DatosHojas }> {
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
  const boletos = l.boletos.filter((b) => b.estado === "apartado");
  const qrs = new Map(await Promise.all(boletos.map(async (b) =>
    [b.id, await QRCode.toDataURL(b.qr, { margin: 0, width: 320, color: { dark: bn ? "#000000" : colores.fondo, light: "#ffffff" } })] as const)));
  void n;
  return {
    ok: true, lote: l, boletos, qrs,
    d: {
      obra: l.obra, inicia: l.inicia, lugar: l.lugar, puertas: h?.puertas ?? null, logoObra: tema?.logo ?? null, colores,
      web: (env.siteUrl || "https://darfproductions.com").replace(/^https?:\/\//, "").replace(/^www\./, ""),
      ig: CONTACT_CHANNELS.find((x) => x.channel === "instagram")?.handle ?? "",
      tt: CONTACT_CHANNELS.find((x) => x.channel === "tiktok")?.handle ?? "",
      wa: whatsappDisplay(env.whatsapp),
    },
  };
}
