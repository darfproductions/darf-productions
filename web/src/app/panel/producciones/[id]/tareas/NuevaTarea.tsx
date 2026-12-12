"use client";

import { useRef } from "react";
import { ActionForm } from "@/components/panel/ActionForm";
import { input } from "@/components/panel/ui";
import { crearTarea } from "@/lib/tareas-actions";
import type { PersonaAsignable } from "@/lib/tareas-rules";

const GRUPOS = [
  { id: "equipo", label: "Equipo" },
  { id: "elenco", label: "Elenco" },
] as const;

// Nueva tarea (0171): título, qué hay que hacer, fecha límite opcional y a quién (equipo, elenco o los dos).
export function NuevaTarea({ pid, personas, hoy }: { pid: string; personas: PersonaAsignable[]; hoy: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const marcarGrupo = (grupo: string, si: boolean) => {
    caja.current?.querySelectorAll<HTMLInputElement>(`input[data-grupo="${grupo}"]`).forEach((c) => { c.checked = si; });
  };
  return (
    <ActionForm action={crearTarea} hidden={{ production_id: pid }} submit="Crear tarea y avisar">
      <label className="flex flex-col gap-1 text-sm font-bold">
        Título
        <input name="titulo" required maxLength={120} placeholder="Por ejemplo: Traer el vestuario planchado" className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold">
        Qué hay que hacer (opcional)
        <textarea name="descripcion" maxLength={1000} rows={3} placeholder="Detalles, dónde dejarlo, a quién preguntar…" className={input} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-bold sm:max-w-xs">
        Fecha límite (opcional)
        <input type="date" name="vence" min={hoy} className={input} />
      </label>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-bold">Para quién</legend>
        {personas.length === 0 && <p className="text-sm text-texto-2">Esta obra todavía no tiene personas con cuenta.</p>}
        <div ref={caja} className="flex flex-col gap-4">
          {GRUPOS.map((g) => {
            const lista = personas.filter((p) => p.grupo === g.id);
            if (!lista.length) return null;
            return (
              <div key={g.id} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-bold uppercase tracking-wide text-texto-3">{g.label} ({lista.length})</span>
                  <button type="button" onClick={() => marcarGrupo(g.id, true)} className="font-bold text-lila underline">Elegir a todos</button>
                  <button type="button" onClick={() => marcarGrupo(g.id, false)} className="font-bold text-texto-3 underline">Ninguno</button>
                </div>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
                  {lista.map((p) => (
                    <label key={p.user_id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-telon-2">
                      <input type="checkbox" name="personas" value={p.user_id} data-grupo={g.id} className="h-4 w-4 accent-[#b9a3ff]" />
                      {p.nombre}
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
    </ActionForm>
  );
}
