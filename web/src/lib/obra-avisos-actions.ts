"use server";

import { createClient } from "@/lib/supabase/server";

/** "Avísame cuando haya fechas" (0199): prende o apaga el aviso. Devuelve si quedó prendido. */
export async function alternarAvisoObra(pid: string): Promise<{ activo: boolean } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("obra_aviso_alternar", { pid });
  if (error) return { error: "No se pudo guardar. Intenta de nuevo." };
  return { activo: !!data };
}
