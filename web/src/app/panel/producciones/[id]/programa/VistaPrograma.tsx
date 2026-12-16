"use client";

import Link from "next/link";
import { useState } from "react";
import { Icono } from "@/components/Icono";

// Vista previa del programa de mano como se ve en un celular, al lado del editor (pantallas grandes).
// "Actualizar" la recarga después de guardar.
export function VistaPrograma({ pid }: { pid: string }) {
  const [n, setN] = useState(0);
  return (
    <aside aria-label="Vista previa del programa" className="hidden xl:sticky xl:top-20 xl:flex xl:flex-col xl:gap-2 xl:self-start">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-texto-3">Vista previa</p>
        <span className="flex gap-3 text-xs font-bold">
          <button type="button" onClick={() => setN((x) => x + 1)} className="text-violeta-claro hover:underline"><Icono nombre="deshacer" /> Actualizar</button>
          <Link href={`/vista-previa/${pid}/programa`} target="_blank" className="text-violeta-claro hover:underline">Abrir <Icono nombre="externo" /></Link>
        </span>
      </div>
      <div className="overflow-hidden rounded-[28px] border-[6px] border-telon-2 bg-sala shadow-2xl">
        <iframe key={n} src={`/vista-previa/${pid}/programa?v=${n}`} title="Vista previa del programa" className="h-[680px] w-[360px] bg-sala" />
      </div>
      <p className="px-1 text-[11px] text-texto-3">Así lo ve el público con el QR, con lo que ya guardaste.</p>
    </aside>
  );
}
