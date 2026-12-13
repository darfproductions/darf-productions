import { NextResponse } from "next/server";
import { getObraDifusion } from "@/lib/difusion-datos";
import { sitioCorto } from "@/lib/difusion-preventa-rules";
import { env } from "@/lib/env";
import { canAny } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { formatPerformanceDate } from "@/lib/productions";
import { planVenta } from "@/lib/ventas-plan";
import { ventaPng } from "@/lib/ventas-imagen";

// Tarjeta de regalo (paquete "Regala", 0173): ?para=&de=&lugares=&funcion=<id>. Se descarga para mandarla.
export async function GET(req: Request, ctx: RouteContext<"/panel/producciones/[id]/boletos/configuracion/regalo">) {
  const { id } = await ctx.params;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/configuracion/paquetes`);
  if (!canAny(access, id, ["ventas.ver", "ventas.operar", "ventas.configurar"])) return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const para = (sp.get("para") ?? "").trim().slice(0, 40);
  if (!para) return NextResponse.json({ error: "Falta para quién es." }, { status: 400 });
  const [plan, obra] = await Promise.all([planVenta(id), getObraDifusion(id)]);
  if (!obra) return NextResponse.json({ error: "No se encontró la obra." }, { status: 404 });
  const f = obra.funciones.find((x) => x.id === sp.get("funcion"));
  const png = await ventaPng({
    tipo: "regalo", obra: obra.nombre, fondoUrl: obra.poster.p3x4 ?? obra.fondo.post, logoUrl: obra.logoUrl,
    colores: { fondo: obra.colores.fondo, acento: obra.colores.acento }, cuando: obra.venue ?? "",
    whatsapp: plan.config?.whatsapp ?? null, sitio: sitioCorto(env.siteUrl),
    para, de: (sp.get("de") ?? "").trim().slice(0, 40), lugares: Math.min(20, Math.max(1, Number(sp.get("lugares")) || 1)),
    funcion: f ? `${formatPerformanceDate(f.starts_at)}${obra.venue ? ` · ${obra.venue}` : ""}` : "",
  });
  const archivo = `regalo-${para}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9-]+/g, "-");
  return new NextResponse(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "Content-Disposition": `inline; filename="${archivo}.png"` },
  });
}
