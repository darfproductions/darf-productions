"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { input } from "@/components/panel/ui";
import type { SeccionLibre } from "@/lib/venta-fisica-rules";
import { apartarLote, seccionesLibres } from "./actions";

// Apartar un lote: función, sección y filas (o toda la sección). Se apartan solo los asientos libres.
export function NuevoLote({ pid, funciones }: { pid: string; funciones: { id: string; texto: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [funcion, setFuncion] = useState(funciones[0]?.id ?? "");
  const [secciones, setSecciones] = useState<SeccionLibre[] | null>(null);
  const [seccion, setSeccion] = useState("");
  const [filas, setFilas] = useState<Set<string>>(new Set());
  const [nombre, setNombre] = useState("");
  const [msg, setMsg] = useState("");

  // Al abrir y al cambiar de función se piden sus secciones con asientos libres.
  const cargar = (f: string) => seccionesLibres(f).then((r) => {
    if (r.ok) { setSecciones(r.data ?? []); setSeccion(r.data?.[0]?.seccion ?? ""); } else setMsg(r.message);
  });
  useEffect(() => { if (funciones[0]?.id) void cargar(funciones[0].id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const elegirFuncion = (f: string) => { setFuncion(f); setSecciones(null); setSeccion(""); setFilas(new Set()); void cargar(f); };

  const sec = secciones?.find((s) => s.seccion === seccion) ?? null;
  const cuantos = sec ? (filas.size ? sec.filas.filter((f) => filas.has(f.fila)).reduce((a, f) => a + f.libres, 0) : sec.libres) : 0;
  const cambiar = (f: string) => setFilas((s) => { const n = new Set(s); if (n.has(f)) n.delete(f); else n.add(f); return n; });
  const apartar = () => {
    setMsg("");
    if (!nombre.trim()) { setMsg("Ponle nombre al lote, por ejemplo «Feria del circo»."); return; }
    if (!sec || !cuantos) { setMsg("Elige una sección con asientos libres."); return; }
    start(async () => {
      const r = await apartarLote(pid, { funcion, nombre, seccion, filas: filas.size ? [...filas] : null });
      if (r.ok) router.push(`/panel/producciones/${pid}/boletos/venta-fisica/${r.data}`); else setMsg(r.message);
    });
  };

  if (!funciones.length) return <p className="text-sm text-texto-3">No hay funciones por venir.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">Función
          <select className={input} value={funcion} onChange={(e) => elegirFuncion(e.target.value)}>
            {funciones.map((f) => <option key={f.id} value={f.id}>{f.texto}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">Nombre del lote
          <input className={input} value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} placeholder="Feria del circo · sábado" />
        </label>
      </div>
      {secciones === null ? <p className="text-sm text-texto-3">Cargando asientos libres…</p> : secciones.length === 0 ? (
        <p className="text-sm text-aviso">Esta función no tiene asientos libres con precio.</p>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm font-semibold">Sección
            <select className={input} value={seccion} onChange={(e) => { setSeccion(e.target.value); setFilas(new Set()); }}>
              {secciones.map((s) => <option key={s.seccion} value={s.seccion}>{s.seccion || "Sin sección"} · {s.libres} libres</option>)}
            </select>
          </label>
          {sec && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">Filas <span className="font-normal text-texto-3">(sin marcar ninguna = toda la sección)</span></legend>
              <div className="flex flex-wrap gap-2">
                {sec.filas.map((f) => (
                  <label key={f.fila} className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold ${filas.has(f.fila) ? "border-texto bg-texto text-sala" : "border-white/20"}`}>
                    <input type="checkbox" className="sr-only" checked={filas.has(f.fila)} onChange={() => cambiar(f.fila)} />
                    {f.fila || "—"} <span className={`text-xs font-normal ${filas.has(f.fila) ? "" : "text-texto-3"}`}>· {f.libres}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={pending || !cuantos} onClick={apartar} className="rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala disabled:opacity-60">
              {pending ? "Apartando…" : `Apartar ${cuantos} ${cuantos === 1 ? "asiento" : "asientos"}`}
            </button>
            <span className="text-xs text-texto-3">Quedan bloqueados en la página y en taquilla hasta que los marques vendidos o los liberes.</span>
          </div>
        </>
      )}
      {msg && <p role="alert" className="text-sm font-semibold text-aviso">{msg}</p>}
    </div>
  );
}
