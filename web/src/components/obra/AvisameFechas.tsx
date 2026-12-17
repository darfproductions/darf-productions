"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Icono } from "@/components/Icono";
import { alternarAvisoObra } from "@/lib/obra-avisos-actions";

// "Avísame cuando haya fechas" (0199): sin cuenta lleva a entrar; con cuenta prende/apaga el aviso.
export function AvisameFechas({ pid, ruta, conSesion, activoInicial }: { pid: string; ruta: string; conSesion: boolean; activoInicial: boolean }) {
  const [activo, setActivo] = useState(activoInicial);
  const [error, setError] = useState("");
  const [pendiente, start] = useTransition();
  if (!conSesion) {
    return <Link href={`/entrar?next=${encodeURIComponent(ruta)}`} className="fb fb-luz">Avísame cuando haya fechas</Link>;
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        disabled={pendiente}
        aria-pressed={activo}
        onClick={() => start(async () => {
          setError("");
          const r = await alternarAvisoObra(pid);
          if ("error" in r) setError(r.error);
          else setActivo(r.activo);
        })}
        className={activo ? "fb fb-obra" : "fb fb-luz"}
      >
        {activo ? <><Icono nombre="check" /> Te avisaremos</> : "Avísame cuando haya fechas"}
      </button>
      {activo && <p className="text-[12.5px] opacity-70">Te llega un aviso en cuanto abran las funciones. Toca otra vez para cancelarlo.</p>}
      {error && <p role="alert" className="text-[12.5px] text-[#ff8fa3]">{error}</p>}
    </div>
  );
}
