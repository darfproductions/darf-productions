"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";

// Tareas con fotos (0171). La base revisa quién puede qué (tarea_crear, tarea_marcar…).

export type TareaState = { ok: boolean; message: string } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const uuidOk = (v: string) => /^[0-9a-f-]{36}$/.test(v);
const refrescar = (pid?: string) => {
  if (pid) revalidatePath(`/panel/producciones/${pid}/tareas`);
  revalidatePath("/cuenta/tareas");
  revalidatePath("/cuenta");
};

/** Crear una tarea y avisar a las personas elegidas. */
export async function crearTarea(_p: TareaState, f: FormData): Promise<TareaState> {
  const pid = str(f, "production_id");
  const titulo = str(f, "titulo");
  const vence = str(f, "vence");
  const personas = f.getAll("personas").map(String).filter(uuidOk);
  if (!titulo) return { ok: false, message: "Ponle título a la tarea." };
  if (!personas.length) return { ok: false, message: "Elige al menos a una persona." };
  if (vence && !/^\d{4}-\d{2}-\d{2}$/.test(vence)) return { ok: false, message: "Revisa la fecha límite." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("tarea_crear", {
    p_pid: pid, p_titulo: titulo, p_descripcion: str(f, "descripcion") || null, p_vence: vence || null, p_personas: personas,
  });
  if (error) return { ok: false, message: mensajeError(error) };
  refrescar(pid);
  return { ok: true, message: personas.length === 1 ? "Tarea creada. Ya le avisamos." : `Tarea creada. Ya les avisamos a las ${personas.length} personas.` };
}

/** Marcar lista (con nota opcional) o regresar a pendiente. */
export async function marcarTarea(id: string, lista: boolean, nota: string, pid?: string): Promise<TareaState> {
  if (!uuidOk(id)) return { ok: false, message: "Tarea no válida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("tarea_marcar", { p_id: id, p_lista: lista, p_nota: nota.trim() || null });
  if (error) return { ok: false, message: mensajeError(error) };
  refrescar(pid);
  return { ok: true, message: lista ? "Marcada como lista." : "Regresó a pendiente." };
}

/** Registrar una foto ya subida a la carpeta "tareas". */
export async function registrarFoto(id: string, path: string, pid?: string): Promise<TareaState> {
  if (!uuidOk(id)) return { ok: false, message: "Tarea no válida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("tarea_agregar_foto", { p_id: id, p_path: path });
  if (error) {
    await supabase.storage.from("tareas").remove([path]);
    return { ok: false, message: mensajeError(error) };
  }
  refrescar(pid);
  return { ok: true, message: "Foto agregada." };
}

/** Quitar una foto (quien la subió o quien maneja el equipo). */
export async function quitarFoto(fotoId: string, pid?: string): Promise<TareaState> {
  if (!uuidOk(fotoId)) return { ok: false, message: "Foto no válida." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tarea_quitar_foto", { p_foto: fotoId });
  if (error) return { ok: false, message: mensajeError(error) };
  if (data) await supabase.storage.from("tareas").remove([data as string]);
  refrescar(pid);
  return { ok: true, message: "Foto quitada." };
}

/** Borrar la tarea con sus fotos (quien maneja el equipo). */
export async function borrarTarea(id: string, pid: string): Promise<TareaState> {
  if (!uuidOk(id)) return { ok: false, message: "Tarea no válida." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tarea_borrar", { p_id: id });
  if (error) return { ok: false, message: mensajeError(error) };
  const paths = (data as string[] | null) ?? [];
  if (paths.length) await supabase.storage.from("tareas").remove(paths);
  refrescar(pid);
  return { ok: true, message: "Tarea borrada." };
}
