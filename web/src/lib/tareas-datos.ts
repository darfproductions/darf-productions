import { createClient } from "@/lib/supabase/server";
import type { PersonaAsignable, Tarea } from "@/lib/tareas-rules";

// Tareas (0171): las listas vienen de la base ya con nombres; aquí se agregan las ligas temporales de las fotos.

async function conFotos(tareas: Tarea[]): Promise<Tarea[]> {
  const paths = tareas.flatMap((t) => t.fotos.map((f) => f.path));
  if (!paths.length) return tareas;
  const supabase = await createClient();
  const firmadas = (await supabase.storage.from("tareas").createSignedUrls(paths, 3600)).data ?? [];
  const urlDe = new Map(firmadas.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl as string]));
  return tareas.map((t) => ({ ...t, fotos: t.fotos.map((f) => ({ ...f, url: urlDe.get(f.path) ?? null })) }));
}

/** Tareas de una obra (quien maneja el equipo). */
export async function tareasDeObra(pid: string): Promise<Tarea[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("tareas_obra", { pid });
  return conFotos((data as Tarea[] | null) ?? []);
}

/** Las tareas que me asignaron. */
export async function misTareas(): Promise<Tarea[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("mis_tareas");
  return conFotos((data as Tarea[] | null) ?? []);
}

/** A quién se le puede asignar una tarea en la obra. */
export async function personasAsignables(pid: string): Promise<PersonaAsignable[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("tarea_personas", { pid });
  return (data as PersonaAsignable[] | null) ?? [];
}
