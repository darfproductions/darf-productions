"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ACCEPT_EXPEDIENTE } from "@/lib/expediente-upload";
import { subirPersonal } from "@/lib/personales-upload";
import { textoVigencia, vigencia, VIGENCIA } from "@/lib/requisitos-rules";
import { borrarContrato, guardarContrato } from "./contratos-actions";

type Fila = { id: string; titulo: string; archivo_path: string; vigente_desde: string; vigente_hasta: string; url?: string };
const campo = "rounded-xl border border-white/15 bg-sala px-3 py-2.5 text-sm";

// Contratos de la persona en esta obra (0174): se sube la copia con su vigencia; la persona la ve en Mi cuenta.
export function Contratos({ pid, uid, contratos }: { pid: string; uid: string; contratos: Fila[] }) {
  const router = useRouter();
  const [titulo, setTitulo] = useState("Contrato");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function subir(e: React.FormEvent) {
    e.preventDefault();
    if (!archivo) return setMsg("Elige el archivo del contrato.");
    if (!desde || !hasta) return setMsg("Pon de cuándo a cuándo es el contrato.");
    if (hasta < desde) return setMsg("La fecha final no puede ser antes de la inicial.");
    setMsg(""); setBusy(true);
    try {
      const up = await subirPersonal(uid, "contratos", archivo);
      if ("error" in up) return setMsg(up.error);
      const r = await guardarContrato(pid, uid, { titulo, path: up.path, desde, hasta });
      setMsg(r.message);
      if (r.ok) { setArchivo(null); setDesde(""); setHasta(""); setTitulo("Contrato"); router.refresh(); }
    } finally { setBusy(false); }
  }
  async function borrar(c: Fila) {
    if (!window.confirm(`¿Borrar "${c.titulo}" (${textoVigencia(c.vigente_desde, c.vigente_hasta)})? La persona deja de verlo.`)) return;
    const r = await borrarContrato(pid, uid, c.id);
    setMsg(r.message);
    if (r.ok) router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {contratos.length > 0 && (
        <ul className="flex flex-col gap-2">
          {contratos.map((c) => {
            const v = VIGENCIA[vigencia(c.vigente_desde, c.vigente_hasta)];
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sala px-3 py-2 text-sm">
                <span>
                  <b>{c.titulo}</b>
                  <span className="block text-xs text-texto-3">{textoVigencia(c.vigente_desde, c.vigente_hasta)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${v.cls}`}>{v.label}</span>
                  {c.url && <a href={c.url} target="_blank" rel="noreferrer" className="text-xs font-bold text-violeta-claro underline">Ver</a>}
                  <button type="button" onClick={() => borrar(c)} className="rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50">Borrar</button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={subir} className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">Nombre
          <input className={campo} value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={120} placeholder="Contrato de temporada" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold">Vigente desde
          <input type="date" className={campo} value={desde} onChange={(e) => setDesde(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold">Hasta
          <input type="date" className={campo} value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold sm:col-span-2">Archivo (PDF o foto)
          <input type="file" accept={ACCEPT_EXPEDIENTE} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} className="text-sm font-normal" />
        </label>
        <button disabled={busy} className="self-start rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala disabled:opacity-60">{busy ? "Subiendo…" : "Subir contrato"}</button>
        {msg && <p role="status" className="text-sm text-texto-2 sm:col-span-2">{msg}</p>}
      </form>
    </div>
  );
}
