"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MapaPlano } from "@/components/MapaPlano";
import type { Forma } from "@/lib/mapa-libre";
import { groupSeatsByRow } from "@/lib/tickets";
import { restoCodigo } from "@/lib/codigo-orden";
import type { LugarEstado } from "@/lib/ventas-plan";

type Estado = LugarEstado["estado"];
const ESTADOS: { id: Estado; nombre: string; fondo: string; texto: string }[] = [
  { id: "libre", nombre: "Libre", fondo: "#4b4558", texto: "#ffffff" },
  { id: "apartado", nombre: "Apartado", fondo: "#f5b941", texto: "#1d1405" },
  { id: "pagado", nombre: "Pagado", fondo: "#22c55e", texto: "#052e16" },
  { id: "cortesia", nombre: "Cortesía", fondo: "#a78bfa", texto: "#1b1036" },
  { id: "bloqueado", nombre: "Bloqueado", fondo: "#1a1720", texto: "#6e6878" },
];
const POR_ID = new Map(ESTADOS.map((e) => [e.id, e]));

// Mapa de lugares por estado (0173): cada asiento con el color de su estado en ESTA función. Al tocarlo se ve quién lo
// tiene. Se puede filtrar por zona y ver la lista de un estado (más fácil en el celular).
export function MapaEstados({ pid, lugares, zonas, formas }: { pid: string; lugares: LugarEstado[]; zonas: { id: string; nombre: string }[]; formas: Forma[] }) {
  const [zona, setZona] = useState("");
  const [lista, setLista] = useState<Estado | "">("");
  const [sel, setSel] = useState<string | null>(null);
  const nombreZona = useMemo(() => new Map(zonas.map((z) => [z.id, z.nombre])), [zonas]);
  const vistos = useMemo(() => lugares.filter((l) => !zona || l.zona_id === zona), [lugares, zona]);
  const cuenta = (e: Estado) => vistos.filter((l) => l.estado === e).length;
  const libre = vistos.some((l) => l.pos_x != null);
  const porId = useMemo(() => new Map(lugares.map((l) => [l.seat_id, l])), [lugares]);
  const elegido = sel ? porId.get(sel) ?? null : null;
  const titulo = (l: LugarEstado) => `${l.etiqueta}, ${nombreZona.get(l.zona_id ?? "") ?? "sin zona"}: ${POR_ID.get(l.estado)?.nombre}${l.comprador ? `, ${l.comprador}` : ""}`;
  const filas = useMemo(() => groupSeatsByRow(vistos.map((l) => ({ id: l.seat_id, seat_label: l.etiqueta, seat_row: l.fila, seat_number: l.numero, lado: l.lado, price_category_id: l.zona_id }))), [vistos]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-texto-3">Zona</span>
          <select value={zona} onChange={(e) => setZona(e.target.value)} className="rounded-lg border border-linea-2 bg-telon-2 px-3 py-2 text-sm">
            <option value="">Todas</option>
            {zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
          </select>
        </label>
      </div>
      <ul className="flex flex-wrap gap-2 text-sm">
        {ESTADOS.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => setLista(lista === e.id ? "" : e.id)} aria-pressed={lista === e.id}
              className={`flex items-center gap-2 rounded-full px-3 py-1.5 ${lista === e.id ? "bg-texto text-sala" : "bg-telon"}`}>
              <span aria-hidden="true" className="h-3 w-3 rounded-full border border-white/20" style={{ background: e.fondo }} />
              {e.nombre} <b>{cuenta(e.id)}</b>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-texto-3">Toca un lugar para ver quién lo tiene. Toca un estado para ver la lista.</p>

      {lista && (
        <div className="rounded-2xl bg-telon p-3">
          <p className="mb-2 text-sm font-bold">{POR_ID.get(lista)?.nombre}: {cuenta(lista)} lugares</p>
          <ul className="flex max-h-72 flex-col gap-1 overflow-auto text-sm">
            {vistos.filter((l) => l.estado === lista).map((l) => (
              <li key={l.seat_id} className="flex flex-wrap justify-between gap-2 border-b border-white/5 py-1">
                <span><b>{l.etiqueta}</b> <span className="text-texto-3">{nombreZona.get(l.zona_id ?? "")}</span></span>
                {l.codigo && <Link href={`/panel/producciones/${pid}/boletos?codigo=${restoCodigo(l.codigo)}`} className="text-violeta-claro">{l.comprador} · {l.codigo}</Link>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {libre ? (
        <MapaPlano formas={formas} onToggle={setSel} alto="60vh"
          asientos={vistos.filter((l) => l.pos_x != null).map((l) => {
            const e = POR_ID.get(l.estado)!;
            return { id: l.seat_id, x: l.pos_x!, y: l.pos_y ?? 0, numero: l.numero, etiqueta: l.etiqueta, fila: l.fila, grupo: l.seccion ?? undefined,
              fondo: sel === l.seat_id ? "#ffffff" : e.fondo, texto: sel === l.seat_id ? "#0b0910" : e.texto, marcado: sel === l.seat_id, titulo: titulo(l) };
          })} />
      ) : (
        <div className="overflow-auto rounded-2xl bg-telon p-3" style={{ maxHeight: "60vh" }}>
          <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-[0.3em] text-texto-3">Escenario</p>
          <div className="flex w-max min-w-full flex-col items-center gap-1">
            {filas.map((f) => (
              <div key={f.row} className="flex items-center gap-1">
                <span className="w-5 text-right text-[10px] text-texto-3">{f.row}</span>
                {f.blocks.map((b, k) => (
                  <div key={k} className="flex gap-[3px] px-1.5">
                    {b.map((s) => {
                      const l = porId.get(s.id)!;
                      const e = POR_ID.get(l.estado)!;
                      return (
                        <button key={s.id} type="button" title={titulo(l)} aria-label={titulo(l)} onClick={() => setSel(s.id)}
                          className={`h-5 w-5 rounded-[5px] text-[8px] font-bold ${sel === s.id ? "ring-2 ring-white" : ""}`} style={{ background: e.fondo, color: e.texto }}>
                          {l.numero}
                        </button>
                      );
                    })}
                  </div>
                ))}
                <span className="w-5 text-[10px] text-texto-3">{f.row}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {elegido && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/15 bg-sala/60 p-3 text-sm" aria-live="polite">
          <div>
            <p><b>{elegido.etiqueta}</b> · {nombreZona.get(elegido.zona_id ?? "") ?? "Sin zona"} · <span style={{ color: POR_ID.get(elegido.estado)?.fondo }}>{POR_ID.get(elegido.estado)?.nombre}</span></p>
            {elegido.comprador && <p className="text-texto-2">{elegido.comprador} · {elegido.codigo}{elegido.vendedor ? ` · vendió ${elegido.vendedor}` : ""}</p>}
          </div>
          {elegido.codigo && <Link href={`/panel/producciones/${pid}/boletos?codigo=${restoCodigo(elegido.codigo)}`} className="rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold">Ver la orden</Link>}
        </div>
      )}
    </div>
  );
}
