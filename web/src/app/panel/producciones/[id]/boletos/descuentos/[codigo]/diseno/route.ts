import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { ligaDescuento, textoDescuento } from "@/lib/descuento-liga-rules";
import { getObraDifusion } from "@/lib/difusion-datos";
import { preventaPng } from "@/lib/difusion-preventa";
import { esFormatoPreventa, sitioCorto, type FormatoPreventa } from "@/lib/difusion-preventa-rules";
import { env } from "@/lib/env";
import { can } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

// Código de descuento: su QR (?f=qr) o el diseño para mandar (?f=cuadrado|post|historia) con el póster, el %,
// el código, la liga y el QR. &descargar=1 lo baja como archivo. Mismo permiso que la página de Descuentos.
export async function GET(req: Request, ctx: RouteContext<"/panel/producciones/[id]/boletos/descuentos/[codigo]/diseno">) {
  const { id, codigo } = await ctx.params;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/descuentos`);
  if (!can(access, id, "descuentos.gestionar")) return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  const supabase = await createClient();
  const [{ data: lista }, obra] = await Promise.all([
    supabase.rpc("admin_list_discount_codes", { target_production_id: id }),
    getObraDifusion(id),
  ]);
  const c = ((lista ?? []) as { codigo: string; percent: number; valid_until: string | null }[]).find((x) => x.codigo === decodeURIComponent(codigo).toUpperCase());
  if (!c || !obra) return NextResponse.json({ error: "No se encontró el código." }, { status: 404 });
  const base = (env.siteUrl || "https://darfproductions.com").replace(/\/$/, "");
  const url = `${base}${ligaDescuento(id, c.codigo)}`;
  const sp = new URL(req.url).searchParams;
  const f = sp.get("f");
  const limpio = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9-]+/g, "-");
  const descarga = (nombre: string): Record<string, string> => (sp.get("descargar") ? { "Content-Disposition": `attachment; filename="${limpio(nombre)}.png"` } : {});

  if (f === "qr") {
    const png = await QRCode.toBuffer(url, { margin: 2, width: 1200, color: { dark: "#0b0910", light: "#ffffff" } });
    return new NextResponse(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", ...descarga(`${obra.nombre}-QR-${c.codigo}`) } });
  }
  const formato: FormatoPreventa = esFormatoPreventa(f) ? f : "post";
  const t = textoDescuento({ codigo: c.codigo, percent: c.percent, hasta: c.valid_until, obra: obra.nombre, pid: id, sitio: sitioCorto(base) });
  const png = await preventaPng({
    formato, obra: obra.nombre, logoUrl: obra.logoUrl, colores: obra.colores, fan: false,
    fondoUrl: formato === "historia" ? obra.poster.p9x16 : obra.poster.p3x4,
    texto: t, codigo: { codigo: t.codigo, liga: t.liga, url },
  });
  return new NextResponse(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", ...descarga(`${obra.nombre}-descuento-${c.codigo}-${formato}`) } });
}
