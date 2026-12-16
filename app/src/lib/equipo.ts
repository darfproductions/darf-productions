import { can, hasAnyAccess, myProductionIds, type PanelAccessData, type PapelEvento } from "@/lib/panel-nav";
import { ordenarPendientes, type Pendiente } from "@/lib/panel-home-rules";
import { supabase } from "~/lib/supabase";

// Equipo en la app (fase 6a): mis permisos del panel (las mismas funciones de la base que usa la web en
// lib/permissions.ts), la bandeja "Por hacer", las funciones de hoy y los ensayos donde puedo pasar lista.
// La app solo esconde lo que no te toca: la base vuelve a revisar cada cosa.

export async function leerAcceso(): Promise<PanelAccessData> {
  const [{ data, error }, aud, ev, cs, cab] = await Promise.all([
    supabase.rpc("my_panel_access"), supabase.rpc("my_audition_access"), supabase.rpc("my_evento_access"), supabase.rpc("mis_permisos_casa"), supabase.rpc("hon_cabeza"),
  ]);
  if (error) throw new Error(error.message);
  const byProduction: Record<string, string[]> = {};
  for (const r of (data ?? []) as { production_id: string; permission_id: string }[]) (byProduction[r.production_id] ??= []).push(r.permission_id);
  const byAudition: Record<string, string[]> = {};
  for (const r of (aud.data ?? []) as { audition_id: string; permission_id: string }[]) (byAudition[r.audition_id] ??= []).push(r.permission_id);
  const byEvento: Record<string, PapelEvento> = {};
  for (const r of (ev.data ?? []) as { encuentro_id: string; papel: PapelEvento }[]) byEvento[r.encuentro_id] = r.papel;
  // Director = perfil con rol "admin" (igual que la web, lib/permissions.ts).
  const { data: u } = await supabase.auth.getUser();
  const { data: pr } = u.user ? await supabase.from("profiles").select("rol").eq("id", u.user.id).maybeSingle() : { data: null };
  return { isDirector: (pr as { rol?: string } | null)?.rol === "admin", byProduction, byAudition, byEvento, casa: (cs.data ?? []) as string[], cabeza: cab.data === true };
}

export const tieneEquipo = (a: PanelAccessData | null) => !!a && hasAnyAccess(a);

export type ObraEquipo = { id: string; nombre: string; estado: string; logo_path: string | null; color_fondo: string | null };
export type FuncionHoy = { id: string; starts_at: string; venue: string | null; production_id: string; obra: string; puertas_at?: string | null };
export type EnsayoHoy = {
  id: string; titulo: string; inicia: string; termina: string | null; lugar: string | null; estado: string; production_id: string; obra: string;
  encargados: string[] | null; abierto_at: string | null; cerrado_at: string | null;
};

const hoyMx = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());

export async function leerHoy(a: PanelAccessData) {
  const obrasIds = a.isDirector ? null : myProductionIds(a);
  let q = supabase.from("productions").select("id, nombre, estado, logo_path, color_fondo").neq("estado", "archivada").order("created_at", { ascending: false });
  if (obrasIds) q = q.in("id", obrasIds.length ? obrasIds : ["-"]);
  const { data: obrasData } = await q;
  const obras = (obrasData ?? []) as ObraEquipo[];
  const ids = obras.map((o) => o.id);
  const nombre = new Map(obras.map((o) => [o.id, o.nombre]));

  // Ventana de "hoy" en hora de México (con margen para las funciones de la noche).
  const dia = hoyMx();
  const desde = new Date(`${dia}T00:00:00-06:00`).toISOString();
  const hasta = new Date(new Date(`${dia}T00:00:00-06:00`).getTime() + 8 * 86400_000).toISOString();

  const [pend, ordenes, funcs, ens] = await Promise.all([
    supabase.rpc("panel_pendientes"),
    supabase.from("orders").select("performances(production_id)").eq("status", "pendiente").limit(1000),
    ids.length ? supabase.from("performances").select("id, starts_at, venue, production_id, puertas_at").in("production_id", ids).is("cancelada_at", null).gte("starts_at", desde).lt("starts_at", hasta).order("starts_at") : Promise.resolve({ data: [] }),
    supabase.from("rehearsals").select("id, titulo, inicia, termina, lugar, estado, production_id, encargados, abierto_at, cerrado_at").gte("inicia", desde).lt("inicia", hasta).neq("estado", "cancelado").order("inicia").limit(30),
  ]);

  const porObra = new Map<string, number>();
  for (const r of (ordenes.data ?? []) as unknown as { performances: { production_id: string } | null }[]) {
    const pid = r.performances?.production_id;
    if (pid) porObra.set(pid, (porObra.get(pid) ?? 0) + 1);
  }
  const deOrdenes: Pendiente[] = [...porObra.entries()].filter(([pid]) => ids.includes(pid) && can(a, pid, "ventas.operar")).map(([pid, n]) => ({ tipo: "ordenes", production_id: pid, n }));
  const beneficios = (await Promise.all(ids.filter((pid) => can(a, pid, "ventas.ver") || can(a, pid, "puerta.validar") || can(a, pid, "funciones.gestionar")).map(async (pid) => {
    const { data } = await supabase.rpc("beneficios_pendientes", { pid }).maybeSingle();
    const r = data as { vencidos: number; hoy: number; funcion: string | null } | null;
    if (!r) return [] as Pendiente[];
    return ([{ tipo: "beneficios_vencidos", production_id: pid, n: r.vencidos, ref_id: r.funcion }, { tipo: "beneficios_hoy", production_id: pid, n: r.hoy, ref_id: r.funcion }] as Pendiente[]).filter((x) => x.n > 0);
  }))).flat();
  const pendientes = ordenarPendientes([...deOrdenes, ...beneficios, ...((pend.data ?? []) as Pendiente[])]);

  const funciones: FuncionHoy[] = ((funcs.data ?? []) as Omit<FuncionHoy, "obra">[]).map((f) => ({ ...f, obra: nombre.get(f.production_id) ?? "Obra" }));
  const ensayos: EnsayoHoy[] = ((ens.data ?? []) as Omit<EnsayoHoy, "obra">[]).map((e) => ({ ...e, obra: nombre.get(e.production_id) ?? "Ensayo" }));
  return { obras, nombre, pendientes, funciones, ensayos };
}

/** ¿La función es hoy (hora de México)? */
export function esHoyMx(iso: string): boolean {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date(iso)) === hoyMx();
}
