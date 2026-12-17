"use client";

import { useState } from "react";
import { Icono } from "@/components/Icono";
import { conteo, totalFuncion, type Conteo } from "@/lib/ventas-progreso-rules";
import type { FuncionBarra } from "@/lib/ventas-progreso";

const n = (x: number) => x.toLocaleString("es-MX");

/** La barra: de 0 a la capacidad; primero los pagados (verde) y enseguida los apartados (ámbar). */
function Barra({ c, grande }: { c: Conteo; grande?: boolean }) {
  return (
    <div
      role="img"
      aria-label={`${n(c.pagados)} pagados y ${n(c.apartados)} apartados de ${n(c.capacidad)}`}
      className={`flex w-full overflow-hidden rounded-full bg-white/10 ${grande ? "h-4" : "h-2.5"}`}
    >
      <span className="h-full bg-exito" style={{ width: `${c.pctPagados}%` }} />
      <span className="h-full bg-aviso" style={{ width: `${c.pctApartados}%` }} />
    </div>
  );
}

/** Dos porcentajes (Diego 2026-12-17): verde, lo pagado; ámbar, lo pagado más lo apartado. */
function Porcentajes({ c, chico }: { c: Conteo; chico?: boolean }) {
  return (
    <span aria-label={`${Math.round(c.pctPagados)}% pagado, ${c.pctTotal}% con apartados`} className={`flex items-baseline gap-1.5 font-black ${chico ? "text-xs" : "text-sm"}`}>
      <span aria-hidden="true" className="text-exito">{Math.round(c.pctPagados)}%</span>
      <span aria-hidden="true" className={`text-aviso ${chico ? "text-[10px]" : "text-xs"}`}>{c.pctTotal}%</span>
    </span>
  );
}

/** Los números de una barra. */
function Numeros({ c }: { c: Conteo }) {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-texto-2">
      <span><span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-exito" /><b className="text-texto">{n(c.pagados)}</b> pagados</span>
      <span><span aria-hidden="true" className="mr-1 inline-block h-2 w-2 rounded-full bg-aviso" /><b className="text-texto">{n(c.apartados)}</b> apartados</span>
      <span><b className="text-texto">{n(c.quedan)}</b> quedan</span>
      <span>de <b className="text-texto">{n(c.capacidad)}</b></span>
      {c.bloqueados > 0 && <span className="text-texto-3">{n(c.bloqueados)} bloqueados o en venta física</span>}
    </p>
  );
}

/** Una función: su barra y, al tocarla, una barra por zona. */
function Funcion({ f }: { f: FuncionBarra }) {
  const [abierta, setAbierta] = useState(false);
  const t = totalFuncion(f);
  return (
    <li className="flex flex-col gap-2 py-3">
      <button type="button" onClick={() => setAbierta((v) => !v)} aria-expanded={abierta} className="flex flex-col gap-2 text-left">
        <span className="flex w-full items-baseline justify-between gap-3">
          <span className="font-bold">
            {f.nombre}
            {!f.on_sale && <span className="ml-2 text-xs font-semibold text-texto-3">sin venta</span>}
          </span>
          <span className="flex shrink-0 items-center gap-2 text-sm font-black">
            <Porcentajes c={t} />
            <span className={`text-xs text-texto-3 transition-transform ${abierta ? "rotate-180" : ""}`}><Icono nombre="flecha-abajo" /></span>
          </span>
        </span>
        <Barra c={t} grande />
      </button>
      <Numeros c={t} />
      {abierta && (
        <ul className="mt-1 flex flex-col gap-3 rounded-xl bg-sala/60 p-3">
          {f.zonas.length === 0 && <li className="text-sm text-texto-3">Esta función no tiene zonas con lugares.</li>}
          {f.zonas.map((z) => {
            const c = conteo(z);
            return (
              <li key={z.id ?? "sin"} className="flex flex-col gap-1.5">
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 font-semibold">
                    {z.color && <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: z.color }} />}
                    {z.nombre}
                  </span>
                  <Porcentajes c={c} chico />
                </span>
                <Barra c={c} />
                <Numeros c={c} />
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

// Progreso de venta (0172): una barra por función con pagados y apartados; al tocarla se abre por zona.
export function BarrasVenta({ proximas, pasadas = [], max, verTodas, error }: { proximas: FuncionBarra[]; pasadas?: FuncionBarra[]; max?: number; verTodas?: string; error?: boolean }) {
  if (error) return <p className="text-sm text-aviso">No se pudo leer el avance de la venta. Si es la primera vez, falta correr el script 0172 en la base.</p>;
  const visibles = max ? proximas.slice(0, max) : proximas;
  return (
    <div className="flex flex-col">
      {visibles.length === 0 && <p className="text-sm text-texto-3">No hay funciones próximas.</p>}
      <ul className="flex flex-col divide-y divide-linea">
        {visibles.map((f) => <Funcion key={f.id} f={f} />)}
      </ul>
      {verTodas && max && proximas.length > max && (
        <a href={verTodas} className="mt-1 self-start text-xs font-bold text-violeta-claro">Ver las {proximas.length} funciones <Icono nombre="flecha-der" /></a>
      )}
      {pasadas.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-bold text-texto-2">Funciones pasadas ({pasadas.length})</summary>
          <ul className="flex flex-col divide-y divide-linea">
            {pasadas.map((f) => <Funcion key={f.id} f={f} />)}
          </ul>
        </details>
      )}
    </div>
  );
}
