import { can, casa, myProductionIds, type PanelAccessData } from "@/lib/panel-nav";
import { createClient } from "@/lib/supabase/server";
import type { ContratoVista, Requisitos } from "@/lib/requisitos-rules";

// Requisitos, identificación y contratos (0174), del lado del servidor.

/** Lo que me falta para empezar. null = no estoy en ninguna obra (o la base aún no tiene 0174). */
export async function getMisRequisitos(): Promise<Requisitos | null> {
  const { data, error } = await (await createClient()).rpc("mis_requisitos");
  if (error || !data) return null;
  return data as Requisitos;
}

export async function getMisContratos(): Promise<ContratoVista[]> {
  const { data, error } = await (await createClient()).rpc("mis_contratos");
  if (error) return [];
  return (data ?? []) as ContratoVista[];
}

/** Contratos de una persona que yo puedo ver (panel). */
export async function getContratosDe(uid: string): Promise<ContratoVista[]> {
  const { data, error } = await (await createClient()).rpc("contratos_de", { p_uid: uid });
  if (error) return [];
  return (data ?? []) as ContratoVista[];
}

/** Ligas temporales (10 min) a archivos del bucket privado "personales". */
export async function signPersonales(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  if (!list.length) return new Map();
  const { data } = await (await createClient()).storage.from("personales").createSignedUrls(list, 600);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
}

/** Producciones que puedo poner en un contrato: todas las activas con Personas en Casa DARF; si no, donde tengo expedientes. */
export async function obrasParaContratos(a: PanelAccessData): Promise<{ id: string; nombre: string }[]> {
  const todas = a.isDirector || casa(a, "casa.personas");
  const ids = todas ? null : myProductionIds(a).filter((pid) => can(a, pid, "expedientes.ver"));
  if (ids && !ids.length) return [];
  let q = (await createClient()).from("productions").select("id, nombre").not("estado", "in", "(archivada,cancelada)").order("nombre");
  if (ids) q = q.in("id", ids);
  const { data } = await q;
  return (data ?? []) as { id: string; nombre: string }[];
}
