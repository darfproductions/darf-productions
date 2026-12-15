import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PanelAccessData } from "@/lib/panel-nav";
import { leerAcceso, tieneEquipo } from "~/lib/equipo";
import { useSesion } from "~/lib/sesion";

import { supabase } from "~/lib/supabase";

/** Obra en la que participo como elenco o taller (my_productions, igual que "Mis producciones" en la web). */
export type MiObra = { production_id: string; nombre: string; papeles: string[] };

// Mis permisos del panel y mis obras, cargados una vez por sesión: deciden la cuarta pestaña.
//   - Equipo (quien tiene permisos en el panel): "Hoy" y "Lo mío".
//   - Mi obra (elenco o taller, sin permisos de panel): el portal de su obra.
type Ctx = { acceso: PanelAccessData | null; equipo: boolean; obras: MiObra[]; recargar: () => void };
const C = createContext<Ctx>({ acceso: null, equipo: false, obras: [], recargar: () => {} });

export function EquipoProvider({ children }: { children: ReactNode }) {
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? null;
  const [acceso, setAcceso] = useState<PanelAccessData | null>(null);
  const [obras, setObras] = useState<MiObra[]>([]);
  const [v, setV] = useState(0);
  useEffect(() => {
    let vivo = true;
    if (!uid) { setAcceso(null); setObras([]); return; }
    leerAcceso().then((a) => vivo && setAcceso(a)).catch(() => vivo && setAcceso(null));
    supabase.rpc("my_productions").then(({ data }) => vivo && setObras((data ?? []) as MiObra[]), () => vivo && setObras([]));
    return () => { vivo = false; };
  }, [uid, v]);
  return <C.Provider value={{ acceso, equipo: tieneEquipo(acceso), obras, recargar: () => setV((x) => x + 1) }}>{children}</C.Provider>;
}

export const useEquipo = () => useContext(C);
