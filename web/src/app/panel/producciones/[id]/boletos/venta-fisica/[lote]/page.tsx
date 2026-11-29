import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/panel/ui";
import { Icono } from "@/components/Icono";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { formatPerformanceDate } from "@/lib/productions";
import { createClient } from "@/lib/supabase/server";
import { precioBoleto, type LoteFisico } from "@/lib/venta-fisica-rules";
import { MarcarLote } from "./MarcarLote";

export const metadata: Metadata = { title: "Lote de venta física" };

const opcion = "rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50";

// Un lote: imprimir sus boletos y, después de la venta, marcar vendidos y liberar los que sobraron.
export default async function Lote({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/venta-fisica/[lote]">) {
  const { id, lote } = await params;
  const omitidos = Number((await searchParams).omitidos ?? 0) || 0;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/venta-fisica`);
  if (!can(access, id, "ventas.operar")) redirect(salidaBoletos(access, id, "boletos/venta-fisica"));
  const { data, error } = await (await createClient()).rpc("lote_fisico_detalle", { p_lote: lote });
  if (error) return <Card>{error.message}</Card>;
  const l = data as LoteFisico;
  const cuenta = (e: string) => l.boletos.filter((b) => b.estado === e);
  const apartados = cuenta("apartado"), vendidos = cuenta("vendido"), liberados = cuenta("liberado");
  const imprimir = (n: number, modo: string) => `/panel/producciones/${id}/boletos/venta-fisica/${lote}/hojas?n=${n}&modo=${modo}`;

  return (
    <div className="flex flex-col gap-4">
      <Link href={`/panel/producciones/${id}/boletos/venta-fisica`} className="text-sm font-bold text-violeta-claro"><Icono nombre="flecha-izq" /> Venta física</Link>
      {omitidos > 0 && <Card className="text-sm text-aviso">{omitidos} {omitidos === 1 ? "asiento ya no estaba libre (alguien lo compró mientras tanto) y no se apartó" : "asientos ya no estaban libres (alguien los compró mientras tanto) y no se apartaron"}.</Card>}
      <Card className="flex flex-col gap-2">
        <h2 className="titular text-2xl">{l.nombre}</h2>
        <p className="text-sm text-texto-2">{l.obra} · {formatPerformanceDate(l.inicia)}{l.lugar ? ` · ${l.lugar}` : ""}</p>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-aviso/15 px-2.5 py-1 text-aviso">{apartados.length} apartados</span>
          <span className="rounded-full bg-exito/15 px-2.5 py-1 text-exito">{vendidos.length} vendidos · {precioBoleto(vendidos.reduce((a, b) => a + Number(b.precio), 0))}</span>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-texto-3">{liberados.length} liberados</span>
        </div>
      </Card>
      {apartados.length > 0 && (
        <Card className="flex flex-col gap-3">
          <h3 className="titular text-lg">Imprimir boletos ({apartados.length})</h3>
          <p className="text-sm text-texto-2">Salen los apartados, a doble cara: frente con el logo, el asiento y el QR; reverso con la función, el lugar y el contacto. Se abre un PDF tamaño carta: imprímelo a doble cara volteando por el lado largo, al 100% (tamaño real, sin «ajustar a la página»), y recorta por las líneas punteadas.</p>
          <div className="flex flex-wrap gap-2">
            <a href={imprimir(8, "color")} target="_blank" rel="noopener" className={opcion}>8 por hoja · color</a>
            <a href={imprimir(8, "bn")} target="_blank" rel="noopener" className={opcion}>8 por hoja · blanco y negro</a>
            <a href={imprimir(6, "color")} target="_blank" rel="noopener" className={opcion}>6 por hoja · color</a>
            <a href={imprimir(6, "bn")} target="_blank" rel="noopener" className={opcion}>6 por hoja · blanco y negro</a>
          </div>
        </Card>
      )}
      <Card className="flex flex-col gap-3">
        <h3 className="titular text-lg">Después de la venta</h3>
        <p className="text-sm text-texto-2">Palomea los que se vendieron y dales «Marcar vendidos»: quedan pagados y pasan en la puerta. Los que sobraron, «Liberar»: vuelven a estar a la venta. Un boleto impreso que no se marcó vendido no pasa en la puerta.</p>
        <MarcarLote pid={id} lote={lote} boletos={l.boletos} />
      </Card>
    </div>
  );
}
