"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mensajeError } from "@/lib/errores";
import type { Ambito, Termino } from "@/lib/requisitos-rules";

// 0174: contratos de una persona. La base revisa permisos: Personas en Casa DARF, o expedientes.ver en todas las
// producciones del contrato (Casa DARF y la empresa solo con Personas).

export type DatosContrato = { titulo: string; path: string; ambito: Ambito; desde: string; termino: Termino; hasta: string; obras: string[] };

const fecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const refrescar = (uid: string) => {
  revalidatePath(`/panel/talento/${uid}`);
  revalidatePath("/panel/producciones", "layout");
  revalidatePath("/cuenta");
};

export async function guardarContrato(uid: string, d: DatosContrato): Promise<{ ok: boolean; message: string }> {
  if (!fecha(d.desde)) return { ok: false, message: "Pon desde cuándo es vigente." };
  if (d.termino === "fecha" && !fecha(d.hasta)) return { ok: false, message: "Pon hasta qué fecha es vigente." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("contrato_guardar", {
    p_uid: uid, p_titulo: d.titulo, p_path: d.path, p_ambito: d.ambito, p_desde: d.desde,
    p_termino: d.termino, p_hasta: d.termino === "fecha" ? d.hasta : null, p_obras: d.ambito === "producciones" ? d.obras : [],
  });
  if (error) {
    await supabase.storage.from("personales").remove([d.path]);
    return { ok: false, message: mensajeError(error) };
  }
  refrescar(uid);
  return { ok: true, message: "Contrato guardado. La persona ya lo ve en Mi cuenta." };
}

export async function borrarContrato(uid: string, id: string): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("contrato_borrar", { cid: id });
  if (error) return { ok: false, message: mensajeError(error) };
  if (typeof data === "string" && data) await supabase.storage.from("personales").remove([data]);
  refrescar(uid);
  return { ok: true, message: "Contrato borrado." };
}
