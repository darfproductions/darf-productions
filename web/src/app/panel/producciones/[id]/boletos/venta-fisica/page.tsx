import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/panel/ui";
import { listPerformances } from "@/lib/boleteria";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { formatPerformanceDate } from "@/lib/productions";
import { createClient } from "@/lib/supabase/server";
import { precioBoleto, type LoteResumen } from "@/lib/venta-fisica-rules";
import { NuevoLote } from "./NuevoLote";

export const metadata: Metadata = { title: "Venta física" };

// Venta física (0169): apartar asientos para vender en ferias o escuelas, imprimir los boletos y, al final, marcar
// vendidos y liberar los que sobraron. No crea solicitudes de venta.
export default async function VentaFisica({ params }: PageProps<"/panel/producciones/[id]/boletos/venta-fisica">) {
  const { id } = await params;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/venta-fisica`);
  if (!can(access, id, "ventas.operar")) redirect(salidaBoletos(access, id, "boletos/venta-fisica"));
  const ahora = new Date().getTime();
  const funciones = (await listPerformances(id))
    .filter((f): f is typeof f & { starts_at: string } => !!f.starts_at && !f.cancelada_at && Date.parse(f.starts_at) > ahora)
    .map((f) => ({ id: f.id, texto: formatPerformanceDate(f.starts_at) }));
  const { data } = await (await createClient()).rpc("lote_fisico_lista", { p_pid: id });
  const lotes = (data ?? []) as LoteResumen[];

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <h2 className="titular text-xl">Apartar boletos para venta física</h2>
        <p className="text-sm text-texto-2">Para ferias, escuelas o volanteo. Eliges en el mapa toda una zona, filas completas o asientos sueltos; se bloquean y se imprimen con su QR, 6 u 8 por hoja. Después marcas cuáles se vendieron (quedan pagados y pasan en la puerta) y liberas los que sobraron. No aparecen como solicitudes de venta.</p>
        <NuevoLote pid={id} funciones={funciones} />
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="titular text-xl">Lotes</h2>
        {lotes.length === 0 ? <p className="text-sm text-texto-3">Todavía no hay lotes.</p> : (
          <ul className="flex flex-col divide-y divide-white/10">
            {lotes.map((l) => (
              <li key={l.id}>
                <Link href={`/panel/producciones/${id}/boletos/venta-fisica/${l.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:opacity-80">
                  <span className="min-w-0">
                    <b>{l.nombre}</b>
                    <span className="block text-xs text-texto-3">Función: {formatPerformanceDate(l.inicia)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                    {l.apartados > 0 && <span className="rounded-full bg-aviso/15 px-2 py-0.5 text-aviso">{l.apartados} apartados</span>}
                    <span className="rounded-full bg-exito/15 px-2 py-0.5 text-exito">{l.vendidos} vendidos · {precioBoleto(Number(l.vendido_total))}</span>
                    {l.liberados > 0 && <span className="rounded-full bg-white/10 px-2 py-0.5 text-texto-3">{l.liberados} liberados</span>}
                    {l.cerrado && <span className="rounded-full bg-white/10 px-2 py-0.5 text-texto-3">Cerrado</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
