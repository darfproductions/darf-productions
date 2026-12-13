import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card } from "@/components/panel/ui";
import { SelectorFuncion } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { listPerformances } from "@/lib/boleteria";
import { listaVip, planVenta } from "@/lib/ventas-plan";
import { funcionesProximas, horaFuncion } from "@/lib/ventas-plan-rules";

export const metadata: Metadata = { title: "Lista VIP" };

// Lista VIP (0173): quién tiene lugar pagado en las zonas VIP de una función (las zonas se eligen en Configuración),
// ordenada por nombre, con su lugar y si ya entró. Para recibirlos en la puerta; se puede imprimir.
export default async function ListaVip({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/vip">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/vip`);
  if (!can(access, id, "ventas.ver") && !can(access, id, "puerta.validar")) redirect(salidaBoletos(access, id, "boletos/vip"));
  const funciones = (await listPerformances(id)).filter((f) => !f.cancelada_at);
  const proximas = funcionesProximas(funciones);
  const lista = proximas.length ? proximas : funciones;
  const funcion = typeof sp.funcion === "string" && lista.some((f) => f.id === sp.funcion) ? sp.funcion : lista[0]?.id ?? "";
  if (!funcion) return <Card><p className="text-texto-2">Aún no hay funciones.</p></Card>;
  const [vip, plan] = await Promise.all([listaVip(funcion), planVenta(id)]);
  const f = lista.find((x) => x.id === funcion);
  const entraron = vip.filter((v) => v.entro).length;
  // Una línea por persona (con todos sus lugares).
  const personas = [...vip.reduce((m, v) => {
    const k = `${v.codigo}`;
    const p = m.get(k) ?? { comprador: v.comprador, telefono: v.telefono, codigo: v.codigo, zona: v.zona, lugares: [] as string[], entraron: 0 };
    p.lugares.push(v.lugar);
    if (v.entro) p.entraron += 1;
    return m.set(k, p);
  }, new Map<string, { comprador: string; telefono: string; codigo: string; zona: string; lugares: string[]; entraron: number }>()).values()];

  return (
    <>
      <div className="print:hidden"><SelectorFuncion base={`/panel/producciones/${id}/boletos/vip`} funciones={lista} actual={funcion} todas={false} /></div>
      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="titular text-xl">Lista VIP · {horaFuncion(f?.starts_at)}</h2>
          <p className="text-sm text-texto-2">{vip.length} lugares · {personas.length} personas · {entraron} ya entraron</p>
        </div>
        <p className="mb-3 text-xs text-texto-3 print:hidden">Zonas: {(plan.config?.zonas_vip ?? ["VIP"]).join(", ")}. Se cambian en Configuración, Plan y metas.</p>
        {personas.length ? (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-texto-3"><th className="py-1 pr-2">Nombre</th><th className="py-1 pr-2">Lugares</th><th className="py-1 pr-2">Código</th><th className="py-1">Entró</th></tr></thead>
            <tbody>
              {personas.map((p) => (
                <tr key={p.codigo} className="border-t border-white/10 align-top">
                  <td className="py-1.5 pr-2"><b>{p.comprador}</b><span className="block text-xs text-texto-3">{p.telefono}</span></td>
                  <td className="py-1.5 pr-2">{p.lugares.join(", ")}</td>
                  <td className="py-1.5 pr-2 font-mono text-xs">{p.codigo}</td>
                  <td className="py-1.5">{p.entraron ? `${p.entraron} de ${p.lugares.length}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="text-sm text-texto-2">No hay lugares VIP pagados en esta función.</p>}
      </Card>
    </>
  );
}
