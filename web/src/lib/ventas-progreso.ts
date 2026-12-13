import { formatPerformanceDate } from "@/lib/productions";
import { createClient } from "@/lib/supabase/server";
import { separarFunciones, type FuncionProgreso } from "@/lib/ventas-progreso-rules";

export type FuncionBarra = FuncionProgreso & { nombre: string };

/** Progreso de venta de cada función de la obra, por zona (0172). Próximas y pasadas, con su nombre ya armado. */
export async function progresoVentas(pid: string): Promise<{ proximas: FuncionBarra[]; pasadas: FuncionBarra[]; error?: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ventas_progreso", { pid });
  // Si la base no tiene la función (falta correr el script 0172) o falla, se dice en vez de "No hay funciones".
  if (error) {
    console.error("ventas_progreso", pid, error.code, error.message);
    return { proximas: [], pasadas: [], error: true };
  }
  const fs = ((data as FuncionProgreso[] | null) ?? []).map((f) => ({ ...f, nombre: formatPerformanceDate(f.starts_at) }));
  const { proximas, pasadas } = separarFunciones(fs);
  return { proximas: proximas as FuncionBarra[], pasadas: pasadas as FuncionBarra[] };
}
