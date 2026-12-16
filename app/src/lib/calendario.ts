import { TIPO_JUNTA } from "@/lib/team-rules";
import { env } from "~/lib/env";
import { supabase } from "~/lib/supabase";

// Mi calendario (0156): lo mismo que la liga "Mi calendario DARF" de la web (ensayos y llamados a los que estoy citado,
// funciones de mis obras, mis boletos, eventos y audiciones), leído directo de la base con calendario_eventos.
// Además, las juntas, llamados y montajes del equipo que me tocan (team_meetings: la base solo regresa las mías).

export type TipoCal = "ensayo" | "funcion" | "boleto" | "evento" | "audicion" | "junta" | "montaje" | "otro";
export type EventoCal = { uid: string; tipo: TipoCal; titulo: string; inicia: string; termina: string | null; lugar: string | null; detalle: string | null; ruta: string };

export function tipoDe(uid: string): TipoCal {
  if (uid.startsWith("ensayo-")) return "ensayo";
  if (uid.startsWith("funcion-")) return "funcion";
  if (uid.startsWith("orden-")) return "boleto";
  if (uid.startsWith("evento-")) return "evento";
  if (uid.startsWith("audicion") || uid.startsWith("callback")) return "audicion";
  if (uid.startsWith("junta-") || uid.startsWith("reunion-")) return "junta";
  return "otro";
}

/** La ruta de la web dentro de la app (lo que ya existe nativo). */
export function rutaApp(ruta: string): string {
  if (ruta.startsWith("/cuenta/produccion/")) return ruta.replace("/cuenta/produccion/", "/mi-obra/");
  if (ruta === "/cuenta") return "/boletos";
  if (ruta.startsWith("/panel/audiciones")) return "/equipo/audiciones";
  return ruta;
}

export async function leerCalendario(): Promise<{ eventos: EventoCal[]; liga: string | null }> {
  const { data: token } = await supabase.rpc("mi_calendario_liga", { p_nueva: false });
  const desde = new Date(Date.now() - 60 * 86400e3).toISOString();
  const [cal, juntas] = await Promise.all([
    typeof token === "string" ? supabase.rpc("calendario_eventos", { p_token: token }) : Promise.resolve({ data: null }),
    supabase.from("team_meetings").select("id, production_id, tipo, titulo, inicia, termina, lugar, agenda, estado, productions(nombre)").gte("inicia", desde).neq("estado", "cancelada").order("inicia").limit(200),
  ]);
  const d = cal.data as { eventos: Omit<EventoCal, "tipo">[] } | null;
  const eventos: EventoCal[] = (d?.eventos ?? []).map((e) => ({ ...e, tipo: tipoDe(e.uid) }));
  type Junta = { id: string; production_id: string | null; tipo: string; titulo: string; inicia: string; termina: string | null; lugar: string | null; agenda: string | null; productions: { nombre: string } | null };
  for (const j of ((juntas.data ?? []) as unknown as Junta[])) {
    if (eventos.some((e) => e.uid.includes(j.id))) continue;
    const nombre = TIPO_JUNTA[j.tipo] ?? "Junta";
    eventos.push({
      uid: `junta-${j.id}`, tipo: j.tipo === "montaje" ? "montaje" : "junta",
      titulo: `${nombre}: ${j.titulo}${j.productions?.nombre ? ` · ${j.productions.nombre}` : ""}`,
      inicia: j.inicia, termina: j.termina, lugar: j.lugar, detalle: j.agenda, ruta: j.production_id ? `/equipo/espacio/${j.production_id}` : "/equipo/espacio",
    });
  }
  eventos.sort((a, b) => a.inicia.localeCompare(b.inicia));
  return { eventos, liga: typeof token === "string" ? `${env.siteUrl}/calendario/mi/${token}` : null };
}

/** Día en Querétaro (AAAA-MM-DD) de una fecha. */
export function diaMx(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(typeof iso === "string" ? new Date(iso) : iso);
}
