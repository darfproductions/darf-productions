"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { borrarContrato, guardarContrato } from "@/app/panel/contratos-actions";
import { ACCEPT_EXPEDIENTE } from "@/lib/expediente-upload";
import { subirPersonal } from "@/lib/personales-upload";
import { AMBITO, TERMINO, textoAmbito, textoVigencia, vigencia, VIGENCIA, type Ambito, type ContratoVista, type Termino } from "@/lib/requisitos-rules";

const campo = "rounded-xl border border-white/15 bg-sala px-3 py-2.5 text-sm font-normal";
const ghost = "rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50";
const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-xs font-bold ${on ? "bg-texto text-sala" : "border border-white/25 hover:border-white/50"}`;

// Contratos de una persona (0174). Se sube la copia y se dice:
//   * a qué se asocia: una o varias producciones, Casa DARF o la empresa DARF Productions;
//   * desde cuándo es vigente (fecha), y hasta cuándo: una fecha, cuando cierren sus producciones, o sin término.
// La persona lo ve en Mi cuenta (página y app).
export function ContratosPersona({ uid, contratos, obras, obraInicial, puedeCasa }: {
  uid: string;
  contratos: (ContratoVista & { url?: string })[];
  /** Producciones que se pueden elegir (donde quien sube tiene expedientes). */
  obras: { id: string; nombre: string }[];
  obraInicial?: string;
  /** Tiene Personas en Casa DARF: puede subir contratos de Casa DARF o de la empresa. */
  puedeCasa: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(contratos.length === 0);
  const [titulo, setTitulo] = useState("Contrato");
  const [ambito, setAmbito] = useState<Ambito>(obras.length ? "producciones" : "casa");
  const [sel, setSel] = useState<string[]>(obraInicial ? [obraInicial] : []);
  const [desde, setDesde] = useState("");
  const [termino, setTermino] = useState<Termino>("fecha");
  const [hasta, setHasta] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const ambitos = (Object.keys(AMBITO) as Ambito[]).filter((a) => (a === "producciones" ? obras.length > 0 : puedeCasa));
  const terminos = (Object.keys(TERMINO) as Termino[]).filter((t) => t !== "cierre" || ambito === "producciones");
  const cambiarAmbito = (a: Ambito) => { setAmbito(a); if (a !== "producciones" && termino === "cierre") setTermino("fecha"); };
  const alternar = (id: string) => setSel((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));

  async function subir(e: React.FormEvent) {
    e.preventDefault();
    if (!archivo) return setMsg("Elige el archivo del contrato.");
    if (ambito === "producciones" && !sel.length) return setMsg("Elige al menos una producción.");
    if (!desde) return setMsg("Pon desde cuándo es vigente.");
    if (termino === "fecha" && !hasta) return setMsg("Pon hasta qué fecha es vigente.");
    if (termino === "fecha" && hasta < desde) return setMsg("La fecha final no puede ser antes de la inicial.");
    setMsg(""); setBusy(true);
    try {
      const up = await subirPersonal(uid, "contratos", archivo);
      if ("error" in up) return setMsg(up.error);
      const r = await guardarContrato(uid, { titulo, path: up.path, ambito, desde, termino, hasta, obras: sel });
      setMsg(r.message);
      if (r.ok) { setArchivo(null); setDesde(""); setHasta(""); setTitulo("Contrato"); setAbierto(false); router.refresh(); }
    } finally { setBusy(false); }
  }
  async function borrar(c: ContratoVista) {
    if (!window.confirm(`¿Borrar "${c.titulo}" (${textoAmbito(c)})? La persona deja de verlo.`)) return;
    const r = await borrarContrato(uid, c.id);
    setMsg(r.message);
    if (r.ok) router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {contratos.length > 0 && (
        <ul className="flex flex-col gap-2">
          {contratos.map((c) => {
            const v = VIGENCIA[vigencia(c)];
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sala px-3 py-2 text-sm">
                <span className="min-w-0">
                  <b>{c.titulo}</b> <span className="text-texto-2">· {textoAmbito(c)}</span>
                  <span className="block text-xs text-texto-3">{textoVigencia(c)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${v.cls}`}>{v.label}</span>
                  {c.url && <a href={c.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-violeta-claro underline">Ver</a>}
                  {c.puedo_editar && <button type="button" onClick={() => borrar(c)} className={ghost}>Borrar</button>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!abierto ? (
        <button type="button" onClick={() => setAbierto(true)} className={`self-start ${ghost}`}>Subir otro contrato</button>
      ) : (
        <form onSubmit={subir} className="flex flex-col gap-4 rounded-xl border border-white/10 p-4">
          <label className="flex flex-col gap-1 text-xs font-bold">Nombre
            <input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} placeholder="Contrato de temporada" />
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs font-bold">Se asocia a</legend>
            <div className="flex flex-wrap gap-2">
              {ambitos.map((a) => <button key={a} type="button" onClick={() => cambiarAmbito(a)} className={chip(ambito === a)}>{AMBITO[a]}</button>)}
            </div>
            {ambito === "producciones" && (
              <div className="flex flex-wrap gap-2 pt-1">
                {obras.map((o) => (
                  <label key={o.id} className={`${chip(sel.includes(o.id))} cursor-pointer`}>
                    <input type="checkbox" className="sr-only" checked={sel.includes(o.id)} onChange={() => alternar(o.id)} />{o.nombre}
                  </label>
                ))}
              </div>
            )}
            {ambito === "producciones" && <p className="text-xs text-texto-3">Marca todas las producciones que cubre (un contrato puede englobar varias).</p>}
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-bold">Vigente desde
              <input type="date" className={campo} value={desde} onChange={(e) => setDesde(e.target.value)} required />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold">Hasta
              <select className={campo} value={termino} onChange={(e) => setTermino(e.target.value as Termino)}>
                {terminos.map((t) => <option key={t} value={t}>{t === "cierre" && sel.length > 1 ? "Hasta que cierren las producciones" : TERMINO[t]}</option>)}
              </select>
            </label>
            {termino === "fecha" && (
              <label className="flex flex-col gap-1 text-xs font-bold sm:col-start-2">Fecha final
                <input type="date" className={campo} value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} required />
              </label>
            )}
          </div>
          {termino === "cierre" && <p className="text-xs text-texto-3">Deja de estar vigente cuando se cierre la temporada (o se cancele) de {sel.length > 1 ? "todas sus producciones" : "la producción"}.</p>}

          <label className="flex flex-col gap-1 text-xs font-bold">Archivo (PDF o foto)
            <input type="file" accept={ACCEPT_EXPEDIENTE} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} className="text-sm font-normal" />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={busy} className="rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala disabled:opacity-60">{busy ? "Subiendo…" : "Subir contrato"}</button>
            {contratos.length > 0 && <button type="button" onClick={() => setAbierto(false)} className={ghost}>Cancelar</button>}
          </div>
        </form>
      )}
      {msg && <p role="status" className="text-sm text-texto-2">{msg}</p>}
    </div>
  );
}
