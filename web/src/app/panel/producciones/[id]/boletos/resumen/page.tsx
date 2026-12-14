import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FaltaScript } from "@/components/ventas/comun";
import { canAny, PERMISOS_VENTAS, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { getPanelProduction } from "@/lib/panel-data";
import { origenSitio } from "@/lib/site-origin";
import { planVenta, tableroVentas } from "@/lib/ventas-plan";
import { ResumenVista } from "./Vista";

export const metadata: Metadata = { title: "Resumen de ventas" };

// Resumen de la venta (0173): cómo vamos contra la meta, el ritmo de la semana, cada función, los canales, quién va
// vendiendo más y lo que hay que atender hoy. Todo se puede ver por función (4:00, 7:00 o ambas).
export default async function ResumenVentas({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/resumen">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/resumen`);
  if (!canAny(access, id, PERMISOS_VENTAS.filter((p) => !["funciones.gestionar", "descuentos.gestionar", "vendedores.gestionar"].includes(p)))) redirect(salidaBoletos(access, id, "boletos/resumen"));
  const [{ t, falta }, plan, obra, origen] = await Promise.all([tableroVentas(id), planVenta(id), getPanelProduction(id), origenSitio()]);
  const base = `/panel/producciones/${id}/boletos`;
  if (falta || !t) return <FaltaScript />;

  return <ResumenVista t={t} plantillas={plan.plantillas} obra={obra} origen={origen} base={base} id={id} sp={sp} />;
}
