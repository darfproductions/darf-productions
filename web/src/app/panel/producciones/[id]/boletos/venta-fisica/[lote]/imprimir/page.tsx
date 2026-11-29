import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { Card } from "@/components/panel/ui";
import { Icono } from "@/components/Icono";
import { PrintButton } from "@/components/PrintButton";
import { CONTACT_CHANNELS, whatsappDisplay } from "@/content/contacto";
import { env } from "@/lib/env";
import { horarioDeFuncion } from "@/lib/logistica";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { getTheme } from "@/lib/productions";
import { createClient } from "@/lib/supabase/server";
import { ESTILO_DARF } from "@/lib/ticket-design";
import { enHojas, type LoteFisico, type PorHoja } from "@/lib/venta-fisica-rules";
import { HojasBoletos } from "./HojasBoletos";

export const metadata: Metadata = { title: "Imprimir boletos" };

// Boletos impresos de un lote (0169), a doble cara: por cada hoja, una página de frentes (logos, asiento y QR) y una de
// reversos (función, lugar, zona y precio, contacto) en espejo para voltear por el lado largo. 6 u 8 por hoja carta,
// a color (colores y logo de la obra) o en blanco y negro (sin fondos, todo con línea).
export default async function Imprimir({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/venta-fisica/[lote]/imprimir">) {
  const { id, lote } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/venta-fisica`);
  if (!can(access, id, "ventas.operar")) redirect(salidaBoletos(access, id, "boletos/venta-fisica"));
  const n: PorHoja = sp.n === "6" ? 6 : 8;
  const bn = sp.modo === "bn";
  const supabase = await createClient();
  const [{ data, error }, { data: kit }] = await Promise.all([
    supabase.rpc("lote_fisico_detalle", { p_lote: lote }),
    supabase.from("productions").select("color_fondo, color_superficie, color_texto, color_acento, logo_path, ambiente_path, frase").eq("id", id).maybeSingle(),
  ]);
  if (error) return <Card>{error.message}</Card>;
  const l = data as LoteFisico;
  const tema = kit ? getTheme(kit) : null;
  const c = tema ? { fondo: tema.fondo, sup: tema.superficie, texto: tema.texto, acento: tema.acento } : { fondo: ESTILO_DARF.fondo, sup: ESTILO_DARF.superficie, texto: ESTILO_DARF.texto, acento: ESTILO_DARF.acento };
  const logoObra = tema?.logo ?? null;
  const { h } = await horarioDeFuncion(l.funcion_id, id);
  const web = (env.siteUrl || "https://darfproductions.com").replace(/^https?:\/\//, "").replace(/^www\./, "");
  const ig = CONTACT_CHANNELS.find((x) => x.channel === "instagram")?.handle ?? "";
  const tt = CONTACT_CHANNELS.find((x) => x.channel === "tiktok")?.handle ?? "";
  const wa = whatsappDisplay(env.whatsapp);
  const boletos = l.boletos.filter((b) => b.estado === "apartado");
  const qrs = new Map(await Promise.all(boletos.map(async (b) => [b.id, await QRCode.toDataURL(b.qr, { margin: 0, width: 320, color: { dark: bn ? "#000000" : c.fondo, light: "#ffffff" } })] as const)));
  const hojas = enHojas(boletos, n);

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-2 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`/panel/producciones/${id}/boletos/venta-fisica/${lote}`} className="text-sm font-bold text-violeta-claro"><Icono nombre="flecha-izq" /> {l.nombre}</Link>
          <PrintButton label="Imprimir" />
        </div>
        <p className="text-sm text-texto-2">{boletos.length} boletos en {hojas.length} {hojas.length === 1 ? "hoja" : "hojas"} ({n} por hoja, {bn ? "blanco y negro" : "color"}). En la impresora: tamaño carta, <b>doble cara volteando por el lado largo</b>, sin márgenes ni «ajustar a la página»{bn ? "" : ", y con «gráficos de fondo» activado"}. Haz primero una hoja de prueba.</p>
      </Card>
      {boletos.length === 0 ? <Card>No hay boletos apartados para imprimir.</Card> : (
        <div className="overflow-x-auto print:overflow-visible">
          <HojasBoletos boletos={boletos} qrs={qrs} n={n} bn={bn} d={{
            obra: l.obra, inicia: l.inicia, lugar: l.lugar, puertas: h?.puertas ?? null, logoObra,
            colores: c, web, ig, tt, wa,
          }} />
        </div>
      )}
    </div>
  );
}
