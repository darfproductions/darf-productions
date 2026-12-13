import { formatPerformanceDate } from "@/lib/productions";
import { createClient } from "@/lib/supabase/server";
import { separarFunciones, type FuncionProgreso } from "@/lib/ventas-progreso-rules";

export type FuncionBarra = FuncionProgreso & { nombre: string };

/** Progreso de venta de cada función de la obra, por zona (0172). Próximas y pasadas, con su nombre ya armado. */
export async function progresoVentas(pid: string): Promise<{ proximas: FuncionBarra[]; pasadas: FuncionBarra[] }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("ventas_progreso", { pid });
  const fs = ((data as FuncionProgreso[] | null) ?? []).map((f) => ({ ...f, nombre: formatPerformanceDate(f.starts_at) }));
  const { proximas, pasadas } = separarFunciones(fs);
  return { proximas: proximas as FuncionBarra[], pasadas: pasadas as FuncionBarra[] };
}
