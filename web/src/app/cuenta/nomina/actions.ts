"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// 0192: el empleado confirma que le llegó su pago o avisa que no. La base valida que sea suyo y que ya esté pagado.
export async function confirmarNomina(f: FormData): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("nomina_recibido", { p_mov: String(f.get("mid") ?? "") });
  if (error) console.error("nomina: no se pudo confirmar", error.code);
  revalidatePath("/cuenta/nomina");
}

export async function noMeLlegoNomina(f: FormData): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("nomina_no_llego", {
    p_mov: String(f.get("mid") ?? ""), p_nota: String(f.get("nota") ?? "").trim().slice(0, 300) || null,
  });
  if (error) console.error("nomina: no se pudo avisar", error.code);
  revalidatePath("/cuenta/nomina");
}
