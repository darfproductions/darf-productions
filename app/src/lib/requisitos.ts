import { compressImage } from "@/lib/image-compress";
import type { ContratoVista, Requisitos } from "@/lib/requisitos-rules";
import { supabase } from "~/lib/supabase";

// Requisitos, identificación y contratos (0174) en la app: las mismas funciones de la base que usa la web
// (mis_requisitos, mi_expediente, mi_identificacion_guardar, mis_contratos) y el bucket privado "personales".
// Si la base todavía no tiene 0174, todo regresa vacío y la app no muestra nada.

export type Identificacion = { tipo: string | null; path: string | null; at: string | null; url: string | null };

async function firmar(paths: string[]): Promise<Map<string, string>> {
  if (!paths.length) return new Map();
  const { data } = await supabase.storage.from("personales").createSignedUrls(paths, 600);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
}

export async function leerMisRequisitos(): Promise<Requisitos | null> {
  const { data, error } = await supabase.rpc("mis_requisitos");
  return error || !data ? null : (data as Requisitos);
}

export async function leerIdentificacion(): Promise<Identificacion> {
  const { data } = await supabase.rpc("mi_expediente");
  const e = data as { identificacion_tipo?: string | null; identificacion_path?: string | null; identificacion_at?: string | null } | null;
  const path = e?.identificacion_path ?? null;
  const urls = await firmar(path ? [path] : []);
  return { tipo: e?.identificacion_tipo ?? null, path, at: e?.identificacion_at ?? null, url: path ? urls.get(path) ?? null : null };
}

export async function leerMisContratos(): Promise<(ContratoVista & { url: string | null })[]> {
  const { data, error } = await supabase.rpc("mis_contratos");
  if (error) return [];
  const cs = (data ?? []) as ContratoVista[];
  const urls = await firmar(cs.map((c) => c.archivo_path));
  return cs.map((c) => ({ ...c, url: urls.get(c.archivo_path) ?? null }));
}

const TIPOS = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

/** Sube mi identificación a personales/<yo>/identificacion/… y la guarda en mi expediente. Devuelve un error o null. */
export async function subirIdentificacion(uid: string, tipo: string, archivo: File): Promise<string | null> {
  let f = archivo;
  if (f.type !== "application/pdf") {
    if (!f.type.startsWith("image/")) return "Sube un PDF o una foto.";
    f = (await compressImage(f, "documento")).file;
  }
  if (!TIPOS.includes(f.type)) return "Sube un PDF o una foto (JPG, PNG o WebP).";
  if (f.size > 10 * 1024 * 1024) return "El archivo pesa más de 10 MB.";
  const ext = f.type === "application/pdf" ? "pdf" : f.type.split("/")[1];
  const path = `${uid}/identificacion/${Date.now().toString(36)}.${ext}`;
  const up = await supabase.storage.from("personales").upload(path, f, { contentType: f.type });
  if (up.error) return "No se pudo subir el archivo. Intenta de nuevo.";
  const { error } = await supabase.rpc("mi_identificacion_guardar", { p_tipo: tipo, p_path: path });
  return error ? error.message : null;
}
