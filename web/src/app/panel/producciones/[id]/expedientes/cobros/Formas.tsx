"use client";

import { useActionState, useState } from "react";
import { FormSinBorrar } from "@/components/FormSinBorrar";
import { Icono } from "@/components/Icono";
import { button, buttonGhost, input } from "@/components/panel/ui";
import { GRUPOS_COBRO, METODOS_COBRO, claveCandidato, type Candidato, type CobroPersona } from "@/lib/cobros-rules";
import { isoMx } from "@/lib/dates";
import { agregarPersona, cancelarCobro, crearCobro, personaCobro, recordarCobro, type CobroState } from "./actions";

const etiqueta = "flex min-w-0 flex-col gap-1.5 text-sm font-semibold";
const chip = "flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 px-3 py-1 text-xs has-[:checked]:border-white has-[:checked]:bg-white/10";
const GRUPO_NOMBRE: Record<string, string> = { protagonistas: "Protagonistas", reparto: "Reparto", ensamble: "Ensamble" };

function Estado({ s }: { s: CobroState }) {
  if (!s) return null;
  return <p role="status" className={`text-sm font-semibold ${s.ok ? "text-exito" : "text-[#ff8fa3]"}`}>{s.ok && <Icono nombre="check" />} {s.message}</p>;
}

/** Nuevo cobro: qué, cuánto, cuándo, cómo se paga y para quién (todo el elenco, por grupos o por persona). */
export function NuevoCobro({ pid, candidatos }: { pid: string; candidatos: Candidato[] }) {
  const [state, run, pending] = useActionState<CobroState, FormData>(crearCobro, null);
  const [aud, setAud] = useState<"todos" | "equipos" | "personas">("todos");
  const grupos = [...new Set(candidatos.map((c) => c.grupo ?? ""))];
  return (
    <FormSinBorrar action={run} limpiarCon={state} className="flex flex-col gap-4">
      <input type="hidden" name="pid" value={pid} />
      <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
        <label className={etiqueta}>¿Qué se cobra?
          <input name="concepto" required maxLength={80} placeholder="Ej. Vestuario" className={input} />
        </label>
        <label className={etiqueta}>Monto por persona
          <input name="monto" required inputMode="decimal" placeholder="$" className={input} />
        </label>
        <label className={etiqueta}>Fecha límite
          <input type="date" name="fecha_limite" min={isoMx()} className={input} />
        </label>
      </div>
      <label className={etiqueta}>Detalle (opcional)
        <textarea name="descripcion" maxLength={500} rows={2} placeholder="Ej. Tela y confección del vestuario del segundo acto." className={input} />
      </label>
      <fieldset className="flex flex-wrap items-center gap-2 text-sm">
        <legend className="mb-1.5 font-semibold">¿Cómo pueden pagar?</legend>
        {METODOS_COBRO.map((m) => <label key={m.id} className={chip}><input type="checkbox" name="metodos" value={m.id} defaultChecked /> {m.nombre}</label>)}
      </fieldset>
      <fieldset className="flex flex-col gap-3 text-sm">
        <legend className="mb-1 font-semibold">¿Quién paga?</legend>
        <label className="flex items-center gap-2 font-semibold"><input type="radio" name="audiencia" value="todos" checked={aud === "todos"} onChange={() => setAud("todos")} /> Todo el elenco ({candidatos.length})</label>
        <label className="flex items-center gap-2 font-semibold"><input type="radio" name="audiencia" value="equipos" checked={aud === "equipos"} onChange={() => setAud("equipos")} /> Por grupos</label>
        {aud === "equipos" && (
          <div className="ml-6 flex flex-wrap gap-2">
            {GRUPOS_COBRO.filter((g) => g.id !== "elenco").map((g) => {
              const n = candidatos.filter((c) => `elenco:${c.grupo}` === g.id).length;
              return <label key={g.id} className={chip}><input type="checkbox" name="grupos" value={g.id} /> {g.nombre} ({n})</label>;
            })}
          </div>
        )}
        <label className="flex items-center gap-2 font-semibold"><input type="radio" name="audiencia" value="personas" checked={aud === "personas"} onChange={() => setAud("personas")} /> Por persona</label>
        {aud === "personas" && (
          <div className="ml-6 flex flex-col gap-2">
            {grupos.map((g) => (
              <div key={g} className="flex flex-col gap-1.5">
                {grupos.length > 1 && <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-texto-3">{GRUPO_NOMBRE[g] ?? "Elenco"}</span>}
                <div className="flex flex-wrap gap-2">
                  {candidatos.filter((c) => (c.grupo ?? "") === g).map((c) => (
                    <label key={claveCandidato(c)} className={chip}><input type="checkbox" name="personas" value={claveCandidato(c)} /> {c.nombre}{c.sin_cuenta ? " (sin cuenta)" : ""}</label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {candidatos.length === 0 && <p className="text-texto-3">Aún no hay elenco activo en esta obra.</p>}
      </fieldset>
      <p className="text-xs text-texto-3">Al crearlo, a cada quien le llega un aviso y le aparece en su cuenta con «Ya pagué». La lista de quién paga se guarda hoy: si entra alguien después, lo agregas en el cobro.</p>
      <button disabled={pending} className={`${button} self-start`}>{pending ? "Creando…" : "Crear cobro"}</button>
      <Estado s={state} />
    </FormSinBorrar>
  );
}

/** Botones de una persona: Recibí, cambiar monto, perdonar, quitar. */
export function AccionesPersona({ pid, p, metodos }: { pid: string; p: CobroPersona; metodos: string[] }) {
  const [state, run, pending] = useActionState<CobroState, FormData>(personaCobro, null);
  const [abierto, setAbierto] = useState<"recibi" | "monto" | null>(null);
  const falta = Math.max(0, p.monto - p.pagado);
  const debe = p.estado === "pendiente" || p.estado === "vencido" || p.estado === "por_confirmar";
  const chico = "rounded-full border border-linea-2 px-3 py-1 text-xs font-bold hover:border-white/50 disabled:opacity-50";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {debe && <button type="button" onClick={() => setAbierto(abierto === "recibi" ? null : "recibi")} className={chico}>Recibí el pago</button>}
        {p.estado !== "pagado" && <button type="button" onClick={() => setAbierto(abierto === "monto" ? null : "monto")} className={chico}>Cambiar monto</button>}
        {(debe || p.estado === "perdonado") && (
          <form action={run}>
            <input type="hidden" name="pid" value={pid} /><input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="que" value={p.estado === "perdonado" ? "quitar_perdon" : "perdonar"} />
            <button disabled={pending} className={chico}>{p.estado === "perdonado" ? "Quitar perdón" : "Perdonar"}</button>
          </form>
        )}
        {p.pagado === 0 && (
          <form action={run} onSubmit={(e) => { if (!confirm(`¿Quitar a ${p.nombre} de este cobro?`)) e.preventDefault(); }}>
            <input type="hidden" name="pid" value={pid} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="que" value="quitar" />
            <button disabled={pending} className={`${chico} text-texto-3`}>Quitar</button>
          </form>
        )}
      </div>
      {abierto === "recibi" && (
        <form action={run} className="flex flex-wrap items-end gap-2 rounded-lg bg-telon-2 p-3 text-sm">
          <input type="hidden" name="pid" value={pid} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="que" value="recibi" />
          <label className={etiqueta}>Monto<input name="monto" defaultValue={falta || ""} inputMode="decimal" className={`${input} w-28 py-1.5`} /></label>
          <label className={etiqueta}>Cómo
            <select name="metodo" defaultValue={metodos.includes("efectivo") ? "efectivo" : "transferencia"} className={`${input} py-1.5`}>
              <option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option>
            </select>
          </label>
          <label className={etiqueta}>Día<input type="date" name="fecha" defaultValue={isoMx()} max={isoMx()} className={`${input} py-1.5`} /></label>
          <button disabled={pending} className={`${button} py-2`}>{pending ? "Guardando…" : "Registrar pago"}</button>
        </form>
      )}
      {abierto === "monto" && (
        <form action={run} className="flex flex-wrap items-end gap-2 rounded-lg bg-telon-2 p-3 text-sm">
          <input type="hidden" name="pid" value={pid} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="que" value="monto" />
          <label className={etiqueta}>Su monto<input name="monto" defaultValue={p.monto} inputMode="decimal" className={`${input} w-28 py-1.5`} /></label>
          <button disabled={pending} className={`${button} py-2`}>Guardar</button>
        </form>
      )}
      <Estado s={state} />
    </div>
  );
}

export function AgregarPersona({ pid, cobro, opciones }: { pid: string; cobro: string; opciones: Candidato[] }) {
  const [state, run, pending] = useActionState<CobroState, FormData>(agregarPersona, null);
  if (!opciones.length) return null;
  return (
    <form action={run} className="flex flex-wrap items-end gap-2 text-sm">
      <input type="hidden" name="pid" value={pid} /><input type="hidden" name="cobro" value={cobro} />
      <label className={etiqueta}>Agregar a alguien
        <select name="persona" required defaultValue="" className={`${input} py-2`}>
          <option value="" disabled>Elige…</option>
          {opciones.map((c) => <option key={claveCandidato(c)} value={claveCandidato(c)}>{c.nombre}{c.sin_cuenta ? " (sin cuenta)" : ""}</option>)}
        </select>
      </label>
      <button disabled={pending} className={buttonGhost}>Agregar</button>
      <Estado s={state} />
    </form>
  );
}

export function BotonesCobro({ pid, cobro, deben }: { pid: string; cobro: string; deben: number }) {
  const [rs, recordar, r1] = useActionState<CobroState, FormData>(recordarCobro, null);
  const [cs, cancelar, c1] = useActionState<CobroState, FormData>(cancelarCobro, null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {deben > 0 && (
          <form action={recordar}>
            <input type="hidden" name="pid" value={pid} /><input type="hidden" name="cobro" value={cobro} />
            <button disabled={r1} className={button}>{r1 ? "Enviando…" : `Recordar a quienes deben (${deben})`}</button>
          </form>
        )}
        <form action={cancelar} onSubmit={(e) => { if (!confirm("¿Cancelar este cobro? Desaparece de la cuenta de todos. Los pagos que ya se hicieron se quedan registrados.")) e.preventDefault(); }}>
          <input type="hidden" name="pid" value={pid} /><input type="hidden" name="cobro" value={cobro} />
          <button disabled={c1} className={buttonGhost}>Cancelar cobro</button>
        </form>
      </div>
      <Estado s={rs ?? cs} />
    </div>
  );
}
