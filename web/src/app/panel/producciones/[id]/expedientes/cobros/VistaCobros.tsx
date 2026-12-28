import Link from "next/link";
import { Card } from "@/components/panel/ui";
import { avanceCobro, textoAudiencia, type Candidato, type CobroResumen } from "@/lib/cobros-rules";
import { pesos } from "@/lib/member-rules";
import { NuevoCobro } from "./Formas";

const dia = (d: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d.slice(0, 10)}T12:00:00Z`));

/** La lista de cobros extra de la obra con su avance y el formulario de nuevo cobro (0202). */
export function VistaCobros({ id, cobros, candidatos }: { id: string; cobros: CobroResumen[]; candidatos: Candidato[] }) {
  const activos = cobros.filter((c) => !c.cancelado_at);
  const cancelados = cobros.filter((c) => c.cancelado_at);
  const porCobrar = activos.reduce((s, c) => s + c.por_cobrar, 0);
  const porConfirmar = activos.reduce((s, c) => s + c.por_confirmar, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold">Cobros extra</h2>
        <p className="text-sm text-texto-2">Lo que se cobra aparte de la mensualidad: vestuario, fotos, viaje… No cuenta en adeudos de mensualidad ni lleva recargo.</p>
      </div>
      {activos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <Card className="text-center"><p className="text-2xl font-black">{pesos(porCobrar)}</p><p className="text-xs text-texto-3">Por cobrar</p></Card>
          <Card className="text-center"><p className="text-2xl font-black">{pesos(activos.reduce((s, c) => s + c.cobrado, 0))}</p><p className="text-xs text-texto-3">Cobrado</p></Card>
          <Card className="text-center"><p className={`text-2xl font-black ${porConfirmar ? "text-[#fde68a]" : ""}`}>{porConfirmar}</p><p className="text-xs text-texto-3">«Ya pagué» por confirmar</p></Card>
        </div>
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {activos.map((c) => {
          const pct = avanceCobro(c);
          return (
            <li key={c.id}>
              <Link href={`/panel/producciones/${id}/expedientes/cobros/${c.id}`} className="block rounded-[18px] border border-linea bg-telon p-4 hover:border-white/30">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-base font-bold">{c.concepto}</p>
                    <p className="text-sm text-texto-2">{pesos(c.monto)} por persona · {textoAudiencia(c)}{c.fecha_limite ? ` · vence el ${dia(c.fecha_limite)}` : ""}</p>
                  </div>
                  {c.por_confirmar > 0 && <span className="shrink-0 rounded-full bg-[#f2b544]/20 px-2.5 py-0.5 text-xs font-bold text-[#fde68a]">{c.por_confirmar} por confirmar</span>}
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${c.pagaron} de ${c.total} pagaron`}>
                  <div className="h-full rounded-full bg-exito" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1.5 flex flex-wrap justify-between gap-2 text-xs text-texto-3">
                  <span><b className="text-texto">{c.pagaron} de {c.total}</b> pagaron{c.vencidos ? <> · <span className="text-[#fecdd3]">{c.vencidos} vencidos</span></> : null}</span>
                  <span>Cobrado {pesos(c.cobrado)} · Falta {pesos(c.por_cobrar)}</span>
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
      {activos.length === 0 && <p className="rounded-xl border border-linea px-4 py-3 text-sm text-texto-3">Aún no hay cobros extra en esta obra.</p>}
      <details className="rounded-[18px] border border-linea bg-telon p-4" open={activos.length === 0}>
        <summary className="cursor-pointer text-base font-bold">+ Nuevo cobro</summary>
        <div className="mt-4"><NuevoCobro pid={id} candidatos={candidatos} /></div>
      </details>
      {cancelados.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-bold text-texto-2">Cancelados ({cancelados.length})</summary>
          <ul className="mt-2 flex flex-col divide-y divide-linea rounded-xl bg-sala">
            {cancelados.map((c) => (
              <li key={c.id}><Link href={`/panel/producciones/${id}/expedientes/cobros/${c.id}`} className="flex justify-between gap-2 px-4 py-2.5">
                <span className="line-through">{c.concepto}</span><span className="text-texto-3">Cobrado {pesos(c.cobrado)}</span>
              </Link></li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
