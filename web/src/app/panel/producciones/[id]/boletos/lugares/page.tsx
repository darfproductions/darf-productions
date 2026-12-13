import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@/components/panel/ui";
import { SelectorFuncion } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { listPerformances, listZones } from "@/lib/boleteria";
import { leerDiseno } from "@/lib/mapa-libre";
import { createClient } from "@/lib/supabase/server";
import { lugaresFuncion } from "@/lib/ventas-plan";
import { funcionesProximas } from "@/lib/ventas-plan-rules";
import { MapaEstados } from "./MapaEstados";

export const metadata: Metadata = { title: "Mapa de lugares" };

// Mapa de lugares (0173): el estado de cada asiento en una función (libre, apartado, pagado, cortesía o bloqueado).
// Las zonas de entrada general no tienen asiento: se ven en el Resumen.
export default async function Lugares({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/lugares">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/lugares`);
  if (!can(access, id, "ventas.ver") && !can(access, id, "ventas.operar")) redirect(salidaBoletos(access, id, "boletos/lugares"));
  const funciones = (await listPerformances(id)).filter((f) => !f.cancelada_at);
  const proximas = funcionesProximas(funciones);
  const lista = proximas.length ? proximas : funciones;
  const funcion = typeof sp.funcion === "string" && lista.some((f) => f.id === sp.funcion) ? sp.funcion : lista[0]?.id ?? "";
  if (!funcion) return <Card><p className="text-texto-2">Aún no hay funciones.</p></Card>;
  const [lugares, zonas, diseno] = await Promise.all([
    lugaresFuncion(funcion),
    listZones(id),
    (await createClient()).from("mapas_diseno").select("diseno").eq("production_id", id).maybeSingle(),
  ]);
  return (
    <>
      {/* Aquí "Ambas" no aplica: el mapa es de una función a la vez. */}
      <SelectorFuncion base={`/panel/producciones/${id}/boletos/lugares`} funciones={lista} actual={funcion} todas={false} />
      <Card>
        <h2 className="titular mb-3 text-xl">Mapa de lugares</h2>
        {lugares.length
          ? <MapaEstados key={funcion} pid={id} lugares={lugares} zonas={zonas.filter((z) => lugares.some((l) => l.zona_id === z.id)).map((z) => ({ id: z.id, nombre: z.nombre }))} formas={leerDiseno(diseno.data?.diseno)?.formas ?? []} />
          : <p className="text-sm text-texto-2">Esta obra no tiene asientos numerados (o falta correr el script 0173 en la base).</p>}
      </Card>
    </>
  );
}
