"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { SeatMap, type ZonePrice } from "@/components/SeatMap";
import { input } from "@/components/panel/ui";
import type { Forma } from "@/lib/mapa-libre";
import { formatMoney, type MapSeat } from "@/lib/tickets";
import { apartarAsientos, mapaFuncion } from "./actions";

type Mapa = { seats: MapSeat[]; taken: string[]; prices: ZonePrice[]; formas: Forma[] };
// Misma fila física: bloque del mapa + letra de fila.
const filaDe = (s: MapSeat) => `${(s as MapSeat & { section?: string | null }).section ?? ""}|${s.seat_row ?? ""}`;

// 0170: apartar un lote eligiendo en el mapa de la función: toda una zona (Preferente, VIP…), una fila completa
// (toca un asiento y «Seleccionar fila completa») o asientos sueltos. Solo se pueden elegir los libres.
export function NuevoLote({ pid, funciones }: { pid: string; funciones: { id: string; texto: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [funcion, setFuncion] = useState(funciones[0]?.id ?? "");
  const [mapa, setMapa] = useState<Mapa | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ultimo, setUltimo] = useState<MapSeat | null>(null);
  const [nombre, setNombre] = useState("");
  const [msg, setMsg] = useState("");

  const cargar = (f: string) => mapaFuncion(pid, f).then((r) => { if (r.ok) setMapa(r.data); else setMsg(r.message); });
  useEffect(() => { if (funciones[0]?.id) void cargar(funciones[0].id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const elegirFuncion = (f: string) => { setFuncion(f); setMapa(null); setSel(new Set()); setUltimo(null); void cargar(f); };

  const ocupados = useMemo(() => new Set(mapa?.taken ?? []), [mapa]);
  const precio = useMemo(() => new Map((mapa?.prices ?? []).map((p) => [p.categoryId, p])), [mapa]);
  // Libres = activos, con precio en esta función y sin vender ni bloquear.
  const libres = useMemo(() => (mapa?.seats ?? []).filter((s) => !ocupados.has(s.id) && precio.has(s.price_category_id ?? "")), [mapa, ocupados, precio]);
  const zonas = useMemo(() => (mapa?.prices ?? []).map((z) => ({ ...z, libres: libres.filter((s) => s.price_category_id === z.categoryId) }))
    .filter((z) => z.libres.length).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre)), [mapa, libres]);
  const elegidos = libres.filter((s) => sel.has(s.id));
  const total = elegidos.reduce((n, s) => n + (precio.get(s.price_category_id ?? "")?.price ?? 0), 0);

  const poner = (ids: string[], si: boolean) => setSel((p) => { const n = new Set(p); for (const id of ids) { if (si) n.add(id); else n.delete(id); } return n; });
  const toggle = (s: MapSeat) => { setUltimo(s); poner([s.id], !sel.has(s.id)); };
  const filaUltimo = ultimo ? libres.filter((s) => filaDe(s) === filaDe(ultimo)) : [];
  const filaCompleta = filaUltimo.length > 0 && filaUltimo.every((s) => sel.has(s.id));

  const apartar = () => {
    setMsg("");
    if (!nombre.trim()) { setMsg("Ponle nombre al lote, por ejemplo «Feria del circo»."); return; }
    if (!elegidos.length) { setMsg("Elige asientos en el mapa, una fila o toda una zona."); return; }
    start(async () => {
      const r = await apartarAsientos(pid, { funcion, nombre, seats: elegidos.map((s) => s.id) });
      if (!r.ok) { setMsg(r.message); void cargar(funcion); return; }
      router.push(`/panel/producciones/${pid}/boletos/venta-fisica/${r.data!.lote}${r.data!.omitidos ? `?omitidos=${r.data!.omitidos}` : ""}`);
    });
  };

  if (!funciones.length) return <p className="text-sm text-texto-3">No hay funciones por venir.</p>;
  return (
    <div className="flex flex-col gap-4">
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

      {mapa === null ? <p className="text-sm text-texto-3">Cargando el mapa…</p> : !libres.length ? (
        <p className="text-sm text-aviso">Esta función no tiene asientos libres con precio.</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold">Zona completa <span className="font-normal text-texto-3">(solo los libres)</span></p>
            <div className="flex flex-wrap gap-2">
              {zonas.map((z) => {
                const todas = z.libres.every((s) => sel.has(s.id));
                return (
                  <button key={z.categoryId} type="button" aria-pressed={todas} onClick={() => poner(z.libres.map((s) => s.id), !todas)}
                    className={`rounded-full border px-3 py-1.5 text-sm font-bold ${todas ? "border-texto bg-texto text-sala" : "border-white/20"}`}>
                    {z.nombre} <span className={`text-xs font-normal ${todas ? "" : "text-texto-3"}`}>· {z.libres.length} libres</span>
                  </button>
                );
              })}
            </div>
          </div>

          <SeatMap formas={mapa.formas} seats={mapa.seats} prices={mapa.prices} taken={ocupados} selected={sel} onToggle={toggle} />

          {ultimo && filaUltimo.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-sala p-3 text-sm">
              <span>Fila <b>{ultimo.seat_row ?? "—"}</b>{precio.get(ultimo.price_category_id ?? "") ? ` · ${precio.get(ultimo.price_category_id ?? "")!.nombre}` : ""} · {filaUltimo.length} libres</span>
              <button type="button" onClick={() => poner(filaUltimo.map((s) => s.id), !filaCompleta)} className="rounded-full bg-texto px-3 py-1.5 text-xs font-bold text-sala">
                {filaCompleta ? "Quitar fila completa" : "Seleccionar fila completa"}
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 rounded-xl bg-sala p-3">
            <p className="text-sm">
              <b>{elegidos.length} {elegidos.length === 1 ? "asiento" : "asientos"}</b> · {formatMoney(total)}
              {elegidos.length > 0 && <span className="text-texto-3"> · {zonas.map((z) => [z.nombre, z.libres.filter((s) => sel.has(s.id)).length] as const).filter(([, n]) => n).map(([nm, n]) => `${nm}: ${n}`).join(" · ")}</span>}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={pending || !elegidos.length} onClick={apartar} className="rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala disabled:opacity-60">
                {pending ? "Apartando…" : `Apartar ${elegidos.length} ${elegidos.length === 1 ? "asiento" : "asientos"}`}
              </button>
              {elegidos.length > 0 && <button type="button" onClick={() => { setSel(new Set()); setUltimo(null); }} className="rounded-full border border-white/25 px-4 py-2.5 text-sm font-bold">Quitar selección</button>}
            </div>
            <p className="text-xs text-texto-3">Quedan bloqueados en la página y en taquilla hasta que los marques vendidos o los liberes.</p>
          </div>
        </>
      )}
      {msg && <p role="alert" className="text-sm font-semibold text-aviso">{msg}</p>}
    </div>
  );
}
