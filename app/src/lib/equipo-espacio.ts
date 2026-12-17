import type { MemberRequest } from "@/lib/request-rules";
import { parseNoteTargets, parseTeamAudience, TEAM_FILE_TYPES, teamFilePath, type Acuerdo, type TeamAudience } from "@/lib/team-rules";
import { compressImage } from "@/lib/image-compress";
import { localMxToIso } from "@/lib/dates";
import { supabase } from "~/lib/supabase";

// "Mi equipo" (0065) y la revisión de solicitudes del elenco (0070) en la app. Lo mismo que /cuenta/equipo/[id]
// y /panel/producciones/[id]/solicitudes de la web; RLS y las funciones de la base deciden quién ve y hace qué.

export type Material = TeamAudience & { id: string; titulo: string; descripcion: string | null; carpeta: string | null; archivo_path: string | null; url: string | null; created_at: string; created_by: string | null };
export type Comentario = { id: string; material_id: string; autor: string; cuerpo: string; created_at: string };
export type AvisoEquipo = { id: string; titulo: string; cuerpo: string; importante: boolean; created_at: string; leido: boolean };
export type Nota = { id: string; contexto: string | null; cuerpo: string; prioridad: "normal" | "urgente"; atendida_at: string | null; respuesta: string | null; created_at: string };
export type Junta = {
  id: string; tipo: string; titulo: string; inicia: string; termina: string | null; lugar: string | null; enlace: string | null; agenda: string | null;
  estado: "programada" | "realizada"; resumen: string | null; acuerdos: Acuerdo[] | null; transcript_path: string | null; transcript_texto: string | null; grabacion_url: string | null;
};
export type Persona = { user_id: string; nombre: string; role_ids: string[] | null; equipo?: "produccion" | "creativo" | "elenco"; grupo?: "protagonistas" | "reparto" | "ensamble" | null };

/** Equipos a los que se puede mandar algo (0198): se guardan en `roles` con audiencia 'equipos'. */
export const EQUIPOS = [
  { id: "produccion", nombre: "Equipo de producción" },
  { id: "creativo", nombre: "Equipo creativo" },
  { id: "elenco", nombre: "Todo el elenco" },
  { id: "elenco:protagonistas", nombre: "Protagonistas" },
  { id: "elenco:reparto", nombre: "Reparto" },
  { id: "elenco:ensamble", nombre: "Ensamble" },
] as const;
export type MiEquipo = { production_id: string | null; nombre: string; roles: string[] };

export async function misEquipos(): Promise<MiEquipo[]> {
  const { data } = await supabase.rpc("my_team_productions");
  return (data ?? []) as MiEquipo[];
}

export async function leerEspacio(pid: string | null, uid: string) {
  const m0 = supabase.from("team_materials").select("id, titulo, descripcion, carpeta, archivo_path, url, audiencia, roles, personas, created_at, created_by");
  const a0 = supabase.from("team_announcements").select("id, titulo, cuerpo, importante, created_at");
  const n0 = supabase.from("team_notes").select("id, contexto, cuerpo, prioridad, atendida_at, respuesta, created_at");
  const j0 = supabase.from("team_meetings").select("*");
  const [mios, gestiona, m, a, n, j, leidos, gente, roles] = await Promise.all([
    misEquipos(),
    supabase.rpc("team_can_manage", { pid }),
    (pid ? m0.eq("production_id", pid) : m0.is("production_id", null)).order("created_at", { ascending: false }),
    (pid ? a0.eq("production_id", pid) : a0.is("production_id", null)).order("created_at", { ascending: false }).limit(60),
    (pid ? n0.eq("production_id", pid) : n0.is("production_id", null)).order("created_at", { ascending: false }).limit(200),
    (pid ? j0.eq("production_id", pid) : j0.is("production_id", null)).order("inicia", { ascending: false }).limit(100),
    supabase.from("team_announcement_reads").select("announcement_id").eq("user_id", uid),
    supabase.rpc("team_roster_public", { pid }),
    supabase.from("panel_roles").select("id, nombre"),
  ]);
  // Para escribir: equipo y elenco con su equipo y grupo (0198). Si no hay la función, solo el equipo.
  const dest = pid ? await supabase.rpc("team_destinatarios", { pid }) : null;
  const destinatarios = dest && !dest.error && Array.isArray(dest.data) ? (dest.data as Persona[]) : null;
  const yo = mios.find((x) => x.production_id === pid) ?? null;
  let nombre = yo?.nombre ?? null;
  if (!nombre && pid) nombre = ((await supabase.from("productions").select("nombre").eq("id", pid).maybeSingle()).data as { nombre: string } | null)?.nombre ?? pid;
  const materiales = (m.data ?? []) as Material[];
  const com = materiales.length ? (await supabase.from("team_comments").select("id, material_id, autor, cuerpo, created_at").in("material_id", materiales.map((x) => x.id)).order("created_at")).data : [];
  const ya = new Set(((leidos.data ?? []) as { announcement_id: string }[]).map((r) => r.announcement_id));
  return {
    yo, gestiona: gestiona.data === true, nombre: nombre ?? "DARF (general)",
    materiales, comentarios: (com ?? []) as Comentario[],
    avisos: ((a.data ?? []) as Omit<AvisoEquipo, "leido">[]).map((x) => ({ ...x, leido: ya.has(x.id) })),
    notas: (n.data ?? []) as Nota[],
    juntas: (j.data ?? []) as Junta[],
    nombres: new Map([...((gente.data ?? []) as { user_id: string; nombre: string }[]), ...(destinatarios ?? [])].map((g) => [g.user_id, g.nombre])),
    // Para escribir notas, juntas y avisos: la gente del equipo y los roles que sí hay en él (sin "Integrante").
    gente: destinatarios ?? ((gente.data ?? []) as Persona[]).sort((x, y) => x.nombre.localeCompare(y.nombre, "es")),
    conElenco: !!destinatarios,
    roles: ((roles.data ?? []) as { id: string; nombre: string }[])
      .filter((r) => r.id !== "integrante" && ((gente.data ?? []) as Persona[]).some((g) => (g.role_ids ?? []).includes(r.id))),
  };
}

export async function firmarEquipo(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from("equipo").createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw new Error("No se pudo abrir el archivo.");
  return data.signedUrl;
}

const falla = (error: { message: string } | null, count?: number | null) => {
  if (error) throw new Error(error.message);
  if (count === 0) throw new Error("No tienes permiso para hacer esto.");
};
export async function atenderNota(id: string, respuesta: string | null, deshacer = false) {
  const { error, count } = await supabase.from("team_notes")
    .update({ atendida_at: deshacer ? null : new Date().toISOString(), respuesta: deshacer ? null : respuesta || null }, { count: "exact" }).eq("id", id);
  falla(error, count);
}
export async function enteradoEquipo(id: string, uid: string) {
  const { error } = await supabase.from("team_announcement_reads").insert({ announcement_id: id, user_id: uid });
  if (error && error.code !== "23505") throw new Error(error.message);
}
export async function comentar(material: string, cuerpo: string) {
  const { error } = await supabase.from("team_comments").insert({ material_id: material, cuerpo: cuerpo.slice(0, 2000) });
  falla(error);
}

// ── Solicitudes del elenco (revisión) ───────────────────────────────────────────────────────
const SOL = "id, production_id, user_id, tipo, estado, motivo, archivo_path, doc_type_id, doc_nombre, concepto, periodo, monto, metodo, fecha_pago, monto_aprobado, respuesta, revisado_at, created_at, llegada_hora, para, member_request_rehearsals(rehearsals(id, titulo, inicia))";
type SolFila = Omit<MemberRequest, "ensayos"> & { member_request_rehearsals: { rehearsals: { id: string; titulo: string; inicia: string } | null }[] };

export async function leerSolicitudesElenco(pid: string) {
  const [p, s, g] = await Promise.all([
    supabase.from("productions").select("nombre").eq("id", pid).maybeSingle(),
    supabase.from("member_requests").select(SOL).eq("production_id", pid).order("created_at", { ascending: false }).limit(500),
    supabase.rpc("request_people", { pid }),
  ]);
  return {
    obra: (p.data as { nombre: string } | null)?.nombre ?? "Obra",
    solicitudes: ((s.data ?? []) as unknown as SolFila[]).map(({ member_request_rehearsals: mrr, ...r }) => ({
      ...r, monto: r.monto === null ? null : Number(r.monto), monto_aprobado: r.monto_aprobado === null ? null : Number(r.monto_aprobado),
      ensayos: (mrr ?? []).flatMap((x) => (x.rehearsals ? [x.rehearsals] : [])).sort((a, b) => a.inicia.localeCompare(b.inicia)),
    })) as MemberRequest[],
    nombres: new Map(((g.data ?? []) as { user_id: string; nombre: string }[]).map((x) => [x.user_id, x.nombre])),
  };
}

export async function revisarSolicitud(id: string, aprobar: boolean, respuesta: string | null, monto: number | null) {
  const { error } = await supabase.rpc("request_review", { p_id: id, p_aprobar: aprobar, p_respuesta: respuesta, p_monto: monto });
  if (error) throw new Error(error.code === "P0001" ? error.message : "No se pudo guardar. Intenta de nuevo.");
}

// ── Escribir al equipo (quien gestiona: Dirección de la obra o, en el espacio general, el Director) ─────────────
// Mismas reglas que web/src/lib/team-actions.ts; la base revisa el permiso equipo.gestionar con RLS.

/** Arma el FormData que leen las reglas puras de la web (team-rules.ts), para validar igual que el panel. */
function forma(campos: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
}

async function idsDeRoles(): Promise<string[]> {
  const { data } = await supabase.from("panel_roles").select("id");
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

export type Para = { audiencia: TeamAudience["audiencia"] | "equipos"; roles: string[]; personas: string[]; equipos?: string[] };

/** Para quién → columnas audiencia/roles/personas. 'equipos' guarda sus etiquetas en roles (0198). */
async function audienciaDe(para: Para): Promise<{ audiencia: string; roles: string[]; personas: string[] }> {
  if (para.audiencia === "equipos") {
    const validos = new Set<string>(EQUIPOS.map((e) => e.id));
    const roles = (para.equipos ?? []).filter((e) => validos.has(e));
    if (!roles.length) throw new Error("Marca al menos un equipo.");
    return { audiencia: "equipos", roles, personas: [] };
  }
  const aud = parseTeamAudience(forma({ audiencia: para.audiencia, roles: para.roles, personas: para.personas }), await idsDeRoles());
  if ("error" in aud) throw new Error(aud.error);
  return aud;
}

export async function crearNota(pid: string | null, n: { contexto: string; cuerpo: string; urgente: boolean; roles: string[]; personas: string[] }) {
  if (!n.cuerpo.trim()) throw new Error("Escribe la nota.");
  const para = parseNoteTargets(forma({ para_roles: n.roles, para_personas: n.personas }), await idsDeRoles());
  if ("error" in para) throw new Error(para.error);
  const { error } = await supabase.from("team_notes").insert({
    production_id: pid, contexto: n.contexto.trim() || null, cuerpo: n.cuerpo.trim(), prioridad: n.urgente ? "urgente" : "normal", ...para,
  });
  if (error) throw new Error(error.message);
}

export async function crearJunta(pid: string | null, j: { tipo: string; titulo: string; inicia: string; lugar: string; enlace: string; agenda: string; para: Para }) {
  if (!j.titulo.trim() || !j.inicia) throw new Error("Escribe el título y la fecha.");
  const enlace = j.enlace.trim();
  if (enlace && !/^https:\/\/\S+$/i.test(enlace)) throw new Error("El enlace debe empezar con https://");
  const iso = localMxToIso(j.inicia);
  if (!iso) throw new Error("Revisa la fecha y hora.");
  const aud = await audienciaDe(j.para);
  const { error } = await supabase.from("team_meetings").insert({
    production_id: pid, tipo: j.tipo || "junta", titulo: j.titulo.trim(), inicia: iso,
    lugar: j.lugar.trim() || null, enlace: enlace || null, agenda: j.agenda.trim() || null, ...aud,
  });
  if (error) throw new Error(error.message);
}

export async function crearAviso(pid: string | null, a: { titulo: string; cuerpo: string; importante: boolean; para: Para }) {
  if (!a.titulo.trim() || !a.cuerpo.trim()) throw new Error("Escribe el título y el mensaje.");
  const aud = await audienciaDe(a.para);
  const { error } = await supabase.from("team_announcements").insert({ production_id: pid, titulo: a.titulo.trim(), cuerpo: a.cuerpo.trim(), importante: a.importante, ...aud });
  if (error) throw new Error(error.message);
}

// ── Archivos del equipo (lo mismo que TeamFileUpload + saveTeamMaterial de la web) ─────────────
export async function subirArchivoEquipo(pid: string | null, archivo: File): Promise<string> {
  let file = archivo;
  if (!TEAM_FILE_TYPES.includes(file.type)) throw new Error("Tipo no permitido: PDF, Word, Excel, PowerPoint, texto, audio, imagen o video mp4.");
  if (file.type.startsWith("image/")) file = (await compressImage(file, "documento")).file;
  if (file.size > 50 * 1024 * 1024) throw new Error("Pesa más de 50 MB. Para videos largos usa un enlace.");
  const path = teamFilePath(pid, "materiales", file.name);
  const { error } = await supabase.storage.from("equipo").upload(path, file, { contentType: file.type });
  if (error) throw new Error(`No se pudo subir: ${error.message}`);
  return path;
}

export async function crearMaterial(pid: string | null, m: { titulo: string; descripcion: string; carpeta: string; archivo: string | null; url: string; para: Para }) {
  if (!m.titulo.trim()) throw new Error("Escribe un título.");
  const url = m.url.trim();
  if (!m.archivo && !url) throw new Error("Sube un archivo o pega un enlace.");
  if (!m.archivo && !/^https:\/\/\S+$/i.test(url)) throw new Error("El enlace debe empezar con https://");
  const aud = await audienciaDe(m.para);
  const { error } = await supabase.from("team_materials").insert({
    production_id: pid, titulo: m.titulo.trim(), descripcion: m.descripcion.trim() || null, carpeta: m.carpeta.trim() || null,
    archivo_path: m.archivo, url: m.archivo ? null : url, ...aud,
  });
  if (error) {
    if (m.archivo) await supabase.storage.from("equipo").remove([m.archivo]);
    throw new Error(error.message);
  }
}
