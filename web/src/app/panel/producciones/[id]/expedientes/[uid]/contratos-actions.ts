"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mensajeError } from "@/lib/errores";

// 0174: contratos de una persona en esta obra. La base revisa expedientes.ver (o Personas en Casa DARF).

const fecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const refrescar = (pid: string, uid: string) => {
  revalidatePath(`/panel/producciones/${pid}/expedientes/${uid}`);
  revalidatePath("/cuenta");
};

export async function guardarContrato(pid: string, uid: string, d: { titulo: string; path: string; desde: string; hasta: string }): Promise<{ ok: boolean; message: string }> {
  if (!fecha(d.desde) || !fecha(d.hasta)) return { ok: false, message: "Pon de cuándo a cuándo es el contrato." };
  if (d.hasta < d.desde) return { ok: false, message: "La fecha final no puede ser antes de la inicial." };
  const supabase = await createClient();
  const { error } = await supabase.from("contratos").insert({
    user_id: uid, production_id: pid, titulo: d.titulo.trim() || "Contrato", archivo_path: d.path, vigente_desde: d.desde, vigente_hasta: d.hasta,
  });
  if (error) {
    await supabase.storage.from("personales").remove([d.path]);
    return { ok: false, message: mensajeError(error) };
  }
  refrescar(pid, uid);
  return { ok: true, message: "Contrato guardado. La persona ya lo ve en Mi cuenta." };
}

export async function borrarContrato(pid: string, uid: string, id: string): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("contratos").delete().eq("id", id).eq("production_id", pid).select("archivo_path").maybeSingle();
  if (error) return { ok: false, message: mensajeError(error) };
  if (data?.archivo_path) await supabase.storage.from("personales").remove([data.archivo_path]);
  refrescar(pid, uid);
  return { ok: true, message: "Contrato borrado." };
}
