"use client";

import { useActionState, useState } from "react";
import { FormSinBorrar } from "@/components/FormSinBorrar";
import { isoMx } from "@/lib/dates";
import { Archivo } from "./RequestForm";
import { yaPague, type ReqState } from "./actions";

// 0191: los meses de la mensualidad con su botón «Ya pagué». Al elegir un mes (o la inscripción) se abre abajo
// el aviso: cómo pagó (efectivo o transferencia), cuánto y qué día. Transferencia pide el comprobante.

export type MesPago = { periodo: string; nombre: string; estado: string; cls: string; accion: "boton" | "revision" | null; falta: number };
export type InscripcionPago = { estado: string; cls: string; falta: number; accion: "boton" | "revision" | null };
/** 0202: un cobro extra mío (mis_cobros). */
export type CobroMio = {
  id: string; concepto: string; descripcion: string | null; monto: number; pagado: number; fecha_limite: string | null;
  metodos: string[]; estado: "pendiente" | "por_confirmar" | "pagado" | "perdonado" | "vencido";
  pagos: { id: string; folio: string | null; monto: number; fecha_pago: string | null }[];
};
type Eleccion = { concepto: "mensualidad"; mes: MesPago } | { concepto: "inscripcion" } | { concepto: "extra"; cobro: CobroMio } | null;

const campo = "w-full min-w-0 rounded-lg border border-white/10 bg-telon px-3 py-2.5 text-texto outline-none focus:border-violeta-claro";
const etiqueta = "flex min-w-0 flex-col gap-1.5 text-sm font-semibold";
const pesos = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

function Aviso({ pid, uid, eleccion, metodos, onClose }: { pid: string; uid: string; eleccion: NonNullable<Eleccion>; metodos: ("efectivo" | "transferencia")[]; onClose: () => void }) {
  const [state, run, pending] = useActionState<ReqState, FormData>(async (p, f) => {
    const r = await yaPague(p, f);
    if (r?.ok) setTimeout(onClose, 2500);
    return r;
  }, null);
  const [metodo, setMetodo] = useState<"efectivo" | "transferencia">(
    eleccion.concepto === "extra" ? (eleccion.cobro.metodos.includes("efectivo") ? "efectivo" : "transferencia") : metodos[0] ?? "transferencia");
  const [subiendo, setSubiendo] = useState(false);
  const hoy = isoMx();
  const titulo = eleccion.concepto === "mensualidad" ? `Mensualidad de ${eleccion.mes.nombre}` : eleccion.concepto === "extra" ? eleccion.cobro.concepto : "Inscripción";
  const falta = eleccion.concepto === "mensualidad" ? eleccion.mes.falta : eleccion.concepto === "extra" ? Math.max(0, eleccion.cobro.monto - eleccion.cobro.pagado) : null;
  return (
    <FormSinBorrar action={run} limpiarCon={state} className="flex flex-col gap-4 rounded-xl border border-violeta-claro/40 bg-sala p-4" aria-label={`Ya pagué: ${titulo}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-base font-bold">Ya pagué · {titulo}</p>
        <button type="button" onClick={onClose} className="text-sm text-texto-3 underline">Cerrar</button>
      </div>
      <input type="hidden" name="pid" value={pid} />
      <input type="hidden" name="concepto" value={eleccion.concepto} />
      {eleccion.concepto === "mensualidad" && <input type="hidden" name="mes" value={eleccion.mes.periodo.slice(0, 7)} />}
      {eleccion.concepto === "extra" && <input type="hidden" name="cobro" value={eleccion.cobro.id} />}
      <fieldset className="flex flex-wrap gap-2 text-sm">
        <legend className="mb-1.5 font-semibold">¿Cómo pagaste?</legend>
        {(["efectivo", "transferencia"] as const).filter((m) => eleccion.concepto !== "extra" || eleccion.cobro.metodos.includes(m)).map((m) => (
          <label key={m} className={`cursor-pointer rounded-full border px-4 py-2 font-semibold ${metodo === m ? "border-texto bg-texto text-sala" : "border-white/25"}`}>
            <input type="radio" name="metodo" value={m} checked={metodo === m} onChange={() => setMetodo(m)} className="sr-only" />
            {m === "efectivo" ? "Efectivo" : "Transferencia"}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={etiqueta}>Monto
          <input name="monto" required inputMode="decimal" defaultValue={falta && falta > 0 ? String(falta) : ""} className={campo} placeholder="$" />
        </label>
        <label className={etiqueta}>¿Qué día pagaste?
          <input type="date" name="fecha" required defaultValue={hoy} max={hoy} className={campo} />
        </label>
      </div>
      {metodo === "transferencia"
        ? <Archivo pid={pid} uid={uid} onBusy={setSubiendo} label="Comprobante de la transferencia (PDF o foto)" />
        : <p className="text-sm text-texto-2">En efectivo no necesitas comprobante: la producción confirma que lo recibió.</p>}
      <label className={etiqueta}>Comentario (opcional)
        <textarea name="nota" maxLength={1000} rows={2} className={campo} placeholder="Ej. Se lo entregué a Mariana en el ensayo." />
      </label>
      <button disabled={pending || subiendo} className="self-start rounded-full bg-texto px-6 py-3 text-sm font-bold text-sala disabled:opacity-50">
        {pending ? "Enviando…" : subiendo ? "Esperando el comprobante…" : "Avisar que ya pagué"}
      </button>
      {state && <p role="status" className={`text-sm font-semibold ${state.ok ? "text-exito" : "text-[#ff8fa3]"}`}>{state.message}</p>}
    </FormSinBorrar>
  );
}

function Estado({ label, cls, accion, onClick, aria }: { label: string; cls: string; accion: "boton" | "revision" | null; onClick: () => void; aria: string }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      {accion === "revision"
        ? <span className="rounded-full bg-[#f2b544]/20 px-2 py-0.5 text-[11px] font-bold text-[#fde68a]">En revisión</span>
        : <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${cls}`}>{label}</span>}
      {accion === "boton" && (
        <button type="button" onClick={onClick} aria-label={aria} className="rounded-full border border-white/30 px-3 py-1 text-[11px] font-bold hover:border-white">Ya pagué</button>
      )}
    </span>
  );
}

export function MesesPago({ pid, uid, meses, inscripcion, metodos }: { pid: string; uid: string; meses: MesPago[]; inscripcion: InscripcionPago | null; metodos: ("efectivo" | "transferencia")[] }) {
  const [eleccion, setEleccion] = useState<Eleccion>(null);
  return (
    <div className="flex flex-col gap-3">
      {inscripcion && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sala px-3 py-2 text-sm">
          <span>Inscripción{inscripcion.falta > 0 ? ` · ${pesos(inscripcion.falta)}` : ""}</span>
          <Estado label={inscripcion.estado} cls={inscripcion.cls} accion={inscripcion.accion} aria="Ya pagué la inscripción"
            onClick={() => setEleccion({ concepto: "inscripcion" })} />
        </div>
      )}
      <ul className="grid gap-2 md:grid-cols-2">
        {meses.map((m) => (
          <li key={m.periodo} className={`flex items-center justify-between gap-2 rounded-lg bg-sala px-3 py-2 text-sm ${eleccion?.concepto === "mensualidad" && eleccion.mes.periodo === m.periodo ? "ring-1 ring-violeta-claro" : ""}`}>
            <span className="min-w-0 truncate">{m.nombre.charAt(0).toUpperCase() + m.nombre.slice(1)}</span>
            <Estado label={m.estado} cls={m.cls} accion={m.accion} aria={`Ya pagué ${m.nombre}`} onClick={() => setEleccion({ concepto: "mensualidad", mes: m })} />
          </li>
        ))}
      </ul>
      {eleccion && (
        <Aviso key={eleccion.concepto === "mensualidad" ? eleccion.mes.periodo : "inscripcion"} pid={pid} uid={uid} eleccion={eleccion} metodos={metodos}
          onClose={() => setEleccion(null)} />
      )}
    </div>
  );
}

const ESTADO_COBRO: Record<CobroMio["estado"], { label: string; cls: string }> = {
  pendiente: { label: "Pendiente", cls: "bg-white/10 text-texto-2" },
  vencido: { label: "Vencido", cls: "bg-[#5a1a22] text-[#fecdd3]" },
  por_confirmar: { label: "En revisión", cls: "bg-[#f2b544]/20 text-[#fde68a]" },
  pagado: { label: "Pagado", cls: "bg-exito/20 text-exito" },
  perdonado: { label: "No aplica", cls: "bg-white/10 text-texto-3" },
};
const diaLargo = (d: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** 0202: cobros extra de la obra (vestuario, fotos…), cada uno con su «Ya pagué» y sus recibos. */
export function CobrosExtra({ pid, uid, cobros }: { pid: string; uid: string; cobros: CobroMio[] }) {
  const [eleccion, setEleccion] = useState<Eleccion>(null);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {cobros.map((c) => {
          const falta = Math.max(0, c.monto - c.pagado);
          const e = ESTADO_COBRO[c.estado];
          const abierto = eleccion?.concepto === "extra" && eleccion.cobro.id === c.id;
          return (
            <li key={c.id} className={`flex flex-col gap-1.5 rounded-lg bg-sala px-3 py-2.5 text-sm ${abierto ? "ring-1 ring-violeta-claro" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0"><b>{c.concepto}</b> · {pesos(c.estado === "pagado" || c.estado === "perdonado" ? c.monto : falta)}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${e.cls}`}>{e.label}</span>
                  {(c.estado === "pendiente" || c.estado === "vencido") && (
                    <button type="button" onClick={() => setEleccion({ concepto: "extra", cobro: c })} aria-label={`Ya pagué ${c.concepto}`}
                      className="rounded-full border border-white/30 px-3 py-1 text-[11px] font-bold hover:border-white">Ya pagué</button>
                  )}
                </span>
              </div>
              {(c.descripcion || c.fecha_limite) && (
                <p className="text-xs text-texto-3">
                  {c.descripcion}{c.descripcion && c.fecha_limite ? " · " : ""}
                  {c.fecha_limite && c.estado !== "pagado" && c.estado !== "perdonado" ? `${c.estado === "vencido" ? "Venció" : "Vence"} el ${diaLargo(c.fecha_limite)}` : ""}
                </p>
              )}
              {c.pagado > 0 && c.pagado < c.monto && <p className="text-xs text-texto-2">Llevas {pesos(c.pagado)} de {pesos(c.monto)}.</p>}
              {c.pagos.filter((p) => p.folio).map((p) => (
                <a key={p.id} href={`/cuenta/produccion/${pid}/recibo/${p.id}`} className="self-start text-xs font-bold text-violeta-claro underline">
                  Recibo {p.folio} · {pesos(Number(p.monto))}
                </a>
              ))}
            </li>
          );
        })}
      </ul>
      {eleccion && <Aviso key={eleccion.concepto === "extra" ? eleccion.cobro.id : "x"} pid={pid} uid={uid} eleccion={eleccion} metodos={["efectivo", "transferencia"]} onClose={() => setEleccion(null)} />}
    </div>
  );
}
