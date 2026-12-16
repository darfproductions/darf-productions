import type { SupabaseClient } from "@supabase/supabase-js";
import { publico } from "@/lib/supabase/publico";
import { esCasa } from "@/lib/panel-nav";
import type { PanelAccessData } from "@/lib/panel-nav";

// DARF Academy (0187). Mientras no esté abierta al público, /academy y su parte del panel solo las ve Casa DARF.

/** Configuración pública de DARF Academy: si ya está abierta y su obra destacada (guardado 60 s, se refresca al cambiarla). */
export const getAcademyConfig = publico("academy", async (supabase): Promise<{ publica: boolean; destacada: string | null }> => {
  const { data } = await supabase.from("academy_config").select("publica, destacada").maybeSingle();
  const d = data as { publica?: boolean; destacada?: string | null } | null;
  return { publica: !!d?.publica, destacada: d?.destacada ?? null };
});

/** ¿DARF Academy ya está abierta al público? */
export async function getAcademyPublica(): Promise<boolean> {
  return (await getAcademyConfig()).publica;
}

/** Quién ve la sección: todos si está abierta; si no, solo Casa DARF. */
export function puedeVerAcademy(publica: boolean, access: PanelAccessData | null): boolean {
  return publica || (!!access && esCasa(access));
}

/** 0188: cómo se paga la mensualidad de Academy. Solo lo leen cuentas con sesión (sin caché pública). */
export async function getAcademyComoPagar(supabase: SupabaseClient): Promise<{ transferencia: string | null; efectivo: string | null }> {
  const { data } = await supabase.from("academy_pago").select("transferencia, efectivo").maybeSingle();
  const d = data as { transferencia: string | null; efectivo: string | null } | null;
  return { transferencia: d?.transferencia ?? null, efectivo: d?.efectivo ?? null };
}
