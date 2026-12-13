import { NextResponse } from "next/server";
import { getObraDifusion } from "@/lib/difusion-datos";
import { sitioCorto } from "@/lib/difusion-preventa-rules";
import { env } from "@/lib/env";
import { canAny } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { formatPerformanceDate } from "@/lib/productions";
import { planVenta, tableroVentas } from "@/lib/ventas-plan";
import { nombresCortos } from "@/lib/ventas-plan-rules";
import { ventaPng } from "@/lib/ventas-imagen";

// Imagen "Aparta tu lugar" con los lugares que quedan en cada función próxima (0173), para estados y grupos.
export async function GET(_req: Request, ctx: RouteContext<"/panel/producciones/[id]/boletos/resumen/imagen">) {
  const { id } = await ctx.params;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/resumen`);
  if (!canAny(access, id, ["ventas.ver", "ventas.operar", "reportes.ver", "ventas.configurar"])) return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  const [{ t }, plan, obra] = await Promise.all([tableroVentas(id), planVenta(id), getObraDifusion(id)]);
  if (!t || !obra) return NextResponse.json({ error: "No se pudo leer la venta." }, { status: 404 });
  const futuras = t.funciones.filter((f) => f.starts_at && Date.parse(f.starts_at) > Date.now());
  const nombres = nombresCortos(futuras);
  const dia = futuras[0]?.starts_at ? formatPerformanceDate(futuras[0].starts_at).replace(/,?\s*\d{1,2}:\d{2}.*$/, "") : "";
  const png = await ventaPng({
    tipo: "disponibles", obra: obra.nombre, fondoUrl: obra.poster.p3x4 ?? obra.fondo.post, logoUrl: obra.logoUrl,
    colores: { fondo: obra.colores.fondo, acento: obra.colores.acento }, cuando: [dia, obra.venue].filter(Boolean).join(" · "),
    whatsapp: plan.config?.whatsapp ?? null, sitio: sitioCorto(env.siteUrl),
    funciones: futuras.slice(0, 3).map((f) => ({ nombre: nombres.get(f.id) ?? "", quedan: Math.max(0, f.capacidad - f.pagados - f.cortesias - f.apartados - f.bloqueados) })),
  });
  const archivo = `${obra.nombre}-aparta-tu-lugar`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9-]+/g, "-");
  return new NextResponse(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "Content-Disposition": `attachment; filename="${archivo}.png"` },
  });
}
