import { publico } from "@/lib/supabase/publico";
import { esCasa } from "@/lib/panel-nav";
import type { PanelAccessData } from "@/lib/panel-nav";

// DARF Academy (0187). Mientras no esté abierta al público, /academy y su parte del panel solo las ve Casa DARF.

/** ¿DARF Academy ya está abierta al público? (público; guardado 60 s, se refresca al cambiarlo en el panel). */
export const getAcademyPublica = publico("academy", async (supabase): Promise<boolean> => {
  const { data } = await supabase.from("academy_config").select("publica").maybeSingle();
  return !!(data as { publica?: boolean } | null)?.publica;
});

/** Quién ve la sección: todos si está abierta; si no, solo Casa DARF. */
export function puedeVerAcademy(publica: boolean, access: PanelAccessData | null): boolean {
  return publica || (!!access && esCasa(access));
}
