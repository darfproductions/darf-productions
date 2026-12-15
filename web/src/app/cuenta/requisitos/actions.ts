"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mensajeError } from "@/lib/errores";

// 0174: guardar mi identificación oficial después de subir el archivo a personales/<yo>/identificacion/….
export async function guardarIdentificacion(tipo: string, path: string): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("mi_identificacion_guardar", { p_tipo: tipo, p_path: path });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath("/cuenta", "layout");
  return { ok: true, message: "Identificación guardada." };
}
