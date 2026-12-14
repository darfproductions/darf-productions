import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PanelAccessData } from "@/lib/panel-nav";
import { leerAcceso, tieneEquipo } from "~/lib/equipo";
import { useSesion } from "~/lib/sesion";

// Mis permisos del panel, cargados una vez por sesión: deciden si aparece la pestaña Equipo y qué hay dentro.
type Ctx = { acceso: PanelAccessData | null; equipo: boolean; recargar: () => void };
const C = createContext<Ctx>({ acceso: null, equipo: false, recargar: () => {} });

export function EquipoProvider({ children }: { children: ReactNode }) {
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? null;
  const [acceso, setAcceso] = useState<PanelAccessData | null>(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    let vivo = true;
    if (!uid) { setAcceso(null); return; }
    leerAcceso().then((a) => vivo && setAcceso(a)).catch(() => vivo && setAcceso(null));
    return () => { vivo = false; };
  }, [uid, v]);
  return <C.Provider value={{ acceso, equipo: tieneEquipo(acceso), recargar: () => setV((x) => x + 1) }}>{children}</C.Provider>;
}

export const useEquipo = () => useContext(C);
