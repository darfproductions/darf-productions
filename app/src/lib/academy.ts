import { esCasa } from "@/lib/panel-nav";
import { useEquipo } from "~/lib/equipo-contexto";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";

// DARF Academy (0187–0190), igual que la web (web/src/lib/academy.ts): mientras no esté abierta al público,
// la sección y la credencial de alumno solo las ve Casa DARF.

export type AcademyConfig = { publica: boolean; destacada: string | null };

export async function leerAcademyConfig(): Promise<AcademyConfig> {
  const { data } = await supabase.from("academy_config").select("publica, destacada").maybeSingle();
  const d = data as { publica?: boolean; destacada?: string | null } | null;
  return { publica: !!d?.publica, destacada: d?.destacada ?? null };
}

/** ¿Se ve DARF Academy? `config` trae si ya es pública y su obra destacada. */
export function useAcademy(): { visible: boolean; config: AcademyConfig | null } {
  const { acceso } = useEquipo();
  const { datos } = useCarga(leerAcademyConfig, []);
  const visible = !!datos && (datos.publica || (!!acceso && esCasa(acceso)));
  return { visible, config: datos ?? null };
}

export type CredencialAcademy = { token: string; codigo: string; obra_id: string; obra: string; grupo: string | null; anio: number };

/** 0190: credencial de alumno (crea el gafete si falta). null si la persona no está en un taller. */
export async function leerCredencialAcademy(): Promise<CredencialAcademy | null> {
  const { data, error } = await supabase.rpc("credencial_academy_mia");
  if (error) return null;
  return (data as CredencialAcademy | null) ?? null;
}

/** Audición abierta de cada taller (la primera pública y abierta). */
export async function audicionesDe(obras: string[]): Promise<Map<string, { id: string; titulo: string }>> {
  if (!obras.length) return new Map();
  const { data } = await supabase.from("auditions").select("id, titulo, production_id").in("production_id", obras)
    .eq("estado", "abierta").eq("visibilidad", "publica").order("created_at", { ascending: false });
  const m = new Map<string, { id: string; titulo: string }>();
  for (const a of (data ?? []) as { id: string; titulo: string; production_id: string }[]) if (!m.has(a.production_id)) m.set(a.production_id, a);
  return m;
}
