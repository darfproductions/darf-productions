import { createClient } from "@/lib/supabase/server";
import type { Requisitos } from "@/lib/requisitos-rules";

// Requisitos, identificación y contratos (0174), del lado del servidor.

export type Contrato = {
  id: string; production_id: string; obra?: string; titulo: string; archivo_path: string;
  vigente_desde: string; vigente_hasta: string; created_at: string;
};

/** Lo que me falta para empezar. null = no estoy en ninguna obra (o la base aún no tiene 0174). */
export async function getMisRequisitos(): Promise<Requisitos | null> {
  const { data, error } = await (await createClient()).rpc("mis_requisitos");
  if (error || !data) return null;
  return data as Requisitos;
}

export async function getMisContratos(): Promise<Contrato[]> {
  const { data, error } = await (await createClient()).rpc("mis_contratos");
  if (error) return [];
  return (data ?? []) as Contrato[];
}

/** Ligas temporales (10 min) a archivos del bucket privado "personales". */
export async function signPersonales(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  if (!list.length) return new Map();
  const { data } = await (await createClient()).storage.from("personales").createSignedUrls(list, 600);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
}
