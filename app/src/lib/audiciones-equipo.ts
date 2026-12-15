import { canAudition, type PanelAccessData } from "@/lib/panel-nav";
import { supabase } from "~/lib/supabase";

// Audiciones en la app (fase 6d): la recepción del día (QR de llegada, la fila, quién está en escena y quién sigue,
// alta rápida) y la revisión de solicitudes. Las mismas funciones de la base que usa el panel web
// (panel/audiciones/[aid]/registro y /solicitudes). Calificar, votar y el cast se quedan en la web.

export type AudEquipo = {
  id: string; titulo: string; production_id: string | null; permanente: boolean; estado: string; fase: string; modalidad: string | null;
  en_escena: string | null; asumir_llegada: boolean; sede: string | null; obra: string | null;
};

export type FilaAud = {
  id: string; numero: number | null; nombre: string; slot_id: string | null; slot_inicia: string | null; sala: string | null; estado: string;
  walk_in: boolean; es_menor: boolean; checked_in_at: string | null; entered_at: string | null; finished_at: string | null; grupo: string | null;
};
export type Turno = { id: string; numero: number | null; nombre: string } | null;

export type Solicitud = {
  id: string; nombre: string; estado: string; edad: number | null; roles: string; foto: string | null; telefono: string | null;
  faltan: string[]; regresada: boolean; nota: string | null; creada: string; checked_in: boolean;
};

export type DeskRes = { result: string; nombre?: string; numero?: number; es_menor?: boolean; personajes?: string[] | null; sin_aprobar?: boolean; message?: string };

const ACTIVAS = ["abierta", "cerrada"];

// Las reglas de la fila de web/src/lib/audicion-vivo-rules.ts (enLaFila, quienSigue, esperando, companeros), copiadas
// tal cual: ese archivo no compila con la configuración estricta de la app (una variable sin usar en otra función).
type FilaVivo = Pick<FilaAud, "id" | "numero" | "estado" | "checked_in_at" | "entered_at" | "finished_at" | "grupo">;
const enLaFila = <T extends FilaVivo>(rows: T[], fase: string): T[] => (fase === "callback" ? rows.filter((r) => r.estado === "callback") : rows);
function quienSigue<T extends FilaVivo>(rows: T[], enEscena: string | null, fase: string): T | null {
  const cur = rows.find((r) => r.id === enEscena);
  const actual = cur?.numero ?? null;
  const listos = enLaFila(rows, fase).filter((r) => r.checked_in_at && !r.finished_at && r.id !== enEscena
    && !(cur?.grupo && r.grupo === cur.grupo) && !["cancelado", "no_cumple"].includes(r.estado));
  const clave = (r: T) => [actual !== null && (r.numero ?? Infinity) < actual ? 1 : 0, r.numero ?? Infinity, Date.parse(r.checked_in_at ?? "") || 0];
  return listos.sort((a, b) => { const x = clave(a), y = clave(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; })[0] ?? null;
}
const esperando = (rows: FilaVivo[], enEscena: string | null, fase: string) => enLaFila(rows, fase).filter((r) => r.checked_in_at && !r.entered_at && !r.finished_at
  && r.id !== enEscena && !["cancelado", "no_cumple"].includes(r.estado)).length;
const companeros = <T extends FilaVivo>(rows: T[], fila: T): T[] => (!fila.grupo ? [fila] : rows.filter((r) => r.grupo === fila.grupo).sort((a, b) => (a.numero ?? Infinity) - (b.numero ?? Infinity)));

/** Las convocatorias activas donde me toca la recepción o gestionar. */
export async function leerMisAudiciones(a: PanelAccessData): Promise<AudEquipo[]> {
  const { data, error } = await supabase.from("auditions").select("*, productions(nombre)").in("estado", ACTIVAS).order("created_at", { ascending: false }).limit(40);
  if (error) throw new Error(error.message);
  return ((data ?? []) as (AudEquipo & { productions: { nombre: string } | null })[])
    .map((x) => ({ ...x, obra: x.productions?.nombre ?? null, asumir_llegada: !!x.asumir_llegada, permanente: !!x.permanente }))
    .filter((x) => puedeRecepcion(a, x));
}

export const puedeRecepcion = (a: PanelAccessData, x: Pick<AudEquipo, "id" | "production_id" | "permanente">) =>
  canAudition(a, x, "audiciones.registro") || canAudition(a, x, "audiciones.gestionar");
export const puedeGestionar = (a: PanelAccessData, x: Pick<AudEquipo, "id" | "production_id" | "permanente">) => canAudition(a, x, "audiciones.gestionar");

export async function leerAudicion(aid: string): Promise<AudEquipo | null> {
  const { data } = await supabase.from("auditions").select("*, productions(nombre)").eq("id", aid).maybeSingle();
  if (!data) return null;
  const x = data as AudEquipo & { productions: { nombre: string } | null };
  return { ...x, obra: x.productions?.nombre ?? null, asumir_llegada: !!x.asumir_llegada, permanente: !!x.permanente };
}

/** La fila del día, igual que cargarFila() en la web. */
export async function leerFila(a: AudEquipo) {
  const [{ data, error }, { data: gruposData }, { data: faltaronData }] = await Promise.all([
    supabase.rpc("audition_day_list", { aid: a.id }),
    supabase.rpc("audition_grupos", { aid: a.id }),
    supabase.rpc("audition_faltaron", { aid: a.id }),
  ]);
  if (error) throw new Error(error.message);
  const grupoDe = new Map(((gruposData ?? []) as { id: string; grupo_turno: string }[]).map((g) => [g.id, g.grupo_turno]));
  const faltaron = new Set((faltaronData ?? []) as string[]);
  const todos = enLaFila(((data ?? []) as FilaAud[]).map((r) => ({ ...r, grupo: grupoDe.get(r.id) ?? null })), a.fase);
  const turno = (r: FilaAud | null | undefined): Turno => {
    if (!r) return null;
    const g = companeros(todos, r);
    return { id: r.id, numero: g[0].numero ?? r.numero, nombre: g.map((x) => (g.length > 1 ? x.nombre.split(" ")[0] : x.nombre)).join(" + ") };
  };
  const enEscena = a.en_escena ?? null;
  return {
    todos, faltaron,
    actual: turno(todos.find((r) => r.id === enEscena)),
    sigue: turno(quienSigue(todos, enEscena, a.fase)),
    esperan: esperando(todos, enEscena, a.fase),
  };
}
export type DatosFila = Awaited<ReturnType<typeof leerFila>>;

const edad = (nac: string | null): number | null => {
  if (!nac) return null;
  const n = new Date(`${nac}T12:00:00`), h = new Date();
  let e = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) e--;
  return e;
};

/** Solicitudes de la convocatoria (solo quien gestiona: aquí sí hay teléfono). */
export async function leerSolicitudes(aid: string): Promise<Solicitud[]> {
  const [{ data, error }, { data: roles }, { data: falt }] = await Promise.all([
    supabase.from("audition_applications").select("id, nombre, estado, fecha_nacimiento, roles, foto_path, telefono, es_menor, tutor_telefono, completar_pedido_at, completar_nota, checked_in_at, created_at")
      .eq("audition_id", aid).order("created_at", { ascending: false }),
    supabase.from("audition_roles").select("id, nombre").eq("audition_id", aid),
    supabase.rpc("audition_faltantes", { aid }),
  ]);
  if (error) throw new Error(error.message);
  type Fila = {
    id: string; nombre: string; estado: string; fecha_nacimiento: string | null; roles: string[] | null; foto_path: string | null; telefono: string | null;
    es_menor: boolean; tutor_telefono: string | null; completar_pedido_at: string | null; completar_nota: string | null; checked_in_at: string | null; created_at: string;
  };
  const filas = (data ?? []) as Fila[];
  const rol = new Map(((roles ?? []) as { id: string; nombre: string }[]).map((r) => [r.id, r.nombre]));
  const faltan = new Map(((falt ?? []) as { id: string; faltan: string[] }[]).map((f) => [f.id, f.faltan ?? []]));
  const paths = [...new Set(filas.map((f) => f.foto_path).filter((p): p is string => !!p))];
  const fotos = new Map<string, string>();
  if (paths.length) {
    const { data: firmadas } = await supabase.storage.from("audiciones").createSignedUrls(paths, 3600);
    for (const d of firmadas ?? []) if (d.path && d.signedUrl) fotos.set(d.path, d.signedUrl);
  }
  return filas.map((f) => ({
    id: f.id, nombre: f.nombre, estado: f.estado, edad: edad(f.fecha_nacimiento), roles: (f.roles ?? []).map((r) => rol.get(r)).filter(Boolean).join(", "),
    foto: f.foto_path ? fotos.get(f.foto_path) ?? null : null, telefono: f.es_menor && f.tutor_telefono ? f.tutor_telefono : f.telefono,
    faltan: faltan.get(f.id) ?? [], regresada: !!f.completar_pedido_at && !f.checked_in_at, nota: f.completar_nota, creada: f.created_at, checked_in: !!f.checked_in_at,
  }));
}

/** En revisión = inscrito y aún sin llegar (0134). */
export const enRevision = (s: Solicitud) => s.estado === "inscrito" && !s.checked_in;

export const accionesAud = {
  checkin: (aid: string, ref: string) => supabase.rpc("audition_checkin", { aid, ref }),
  siguiente: (aid: string) => supabase.rpc("audition_siguiente", { aid }),
  falto: (aid: string, app: string, falto: boolean) => supabase.rpc("audition_falto", { aid, app, p_falto: falto }),
  alFinal: (aid: string, app: string) => supabase.rpc("audition_mover", { aid, app, p_dir: "final" }),
  deshacer: (aid: string, app: string) => supabase.rpc("audition_step", { aid, app, paso: "deshacer" }),
  altaRapida: (aid: string, p: { nombre: string; telefono: string; fecha_nacimiento: string; tutor_nombre: string; tutor_telefono: string }) =>
    supabase.rpc("audition_walk_in", { aid, p }),
  revisar: (aid: string, app: string, accion: "aprobar" | "regresar", nota: string | null) =>
    supabase.rpc("audition_revisar", { aid, app, p_accion: accion, p_nota: nota }),
  aprobarCompletas: (aid: string) => supabase.rpc("audition_aprobar_completas", { aid }),
  noCumple: (aid: string, app: string) =>
    supabase.from("audition_applications").update({ estado: "no_cumple", updated_at: new Date().toISOString() }, { count: "exact" }).eq("id", app).eq("audition_id", aid),
};
