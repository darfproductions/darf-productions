"use client";

import { useState } from "react";

const opcion = "rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50";
const OPCIONES = [
  { n: 8, modo: "color", texto: "8 por hoja · color" },
  { n: 8, modo: "bn", texto: "8 por hoja · blanco y negro" },
  { n: 6, modo: "color", texto: "6 por hoja · color" },
  { n: 6, modo: "bn", texto: "6 por hoja · blanco y negro" },
] as const;

// Los cuatro formatos de impresión. El PDF se arma al momento (unos segundos por cada 10 hojas), así que al tocar
// uno se avisa que se está preparando, para que no parezca que no pasó nada.
export function OpcionesImprimir({ base, boletos }: { base: string; boletos: number }) {
  const [elegido, setElegido] = useState<string | null>(null);
  const segundos = Math.max(5, Math.round(boletos / 8) + 4);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {OPCIONES.map((o) => (
          <a key={o.texto} href={`${base}?n=${o.n}&modo=${o.modo}`} target="_blank" rel="noopener" className={opcion} onClick={() => setElegido(o.texto)}>{o.texto}</a>
        ))}
      </div>
      {elegido && (
        <p className="text-sm text-aviso" role="status">
          Preparando el PDF ({elegido})… puede tardar hasta unos {segundos} segundos. Se abre en otra pestaña cuando esté listo.
        </p>
      )}
    </div>
  );
}
