"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";
import { boxOfficeData } from "@/lib/boleteria";

// Venta física (0169). La base revisa el permiso (ventas.operar) en cada llamada.
type Res<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; message: string };
const ruta = (pid: string) => `/panel/producciones/${pid}/boletos/venta-fisica`;

/** 0170: el mapa de la función (asientos, ocupados y zonas con precio), igual que en Taquilla. */
export async function mapaFuncion(pid: string, funcion: string) {
  const d = await boxOfficeData(pid, funcion);
  if (d.error) return { ok: false as const, message: mensajeError(d.error) };
  return { ok: true as const, data: { seats: d.seats, taken: d.taken, prices: d.prices, formas: d.formas } };
}

/** 0170: apartar exactamente los asientos elegidos en el mapa (los que ya no estén libres se saltan). */
export async function apartarAsientos(pid: string, p: { funcion: string; nombre: string; seats: string[] }): Promise<Res<{ lote: string; apartados: number; omitidos: number }>> {
  const { data, error } = await (await createClient()).rpc("lote_fisico_crear_asientos", { p_performance: p.funcion, p_nombre: p.nombre.trim(), p_seats: p.seats });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath(ruta(pid), "layout");
  return { ok: true, data: data as { lote: string; apartados: number; omitidos: number } };
}

/** Marcar vendidos (con el método de pago): quedan pagados y pasan en la puerta con su QR impreso. */
export async function venderBoletos(pid: string, lote: string, ids: string[], metodo: string): Promise<Res> {
  const { data, error } = await (await createClient()).rpc("lote_fisico_vender", { p_lote: lote, p_boletos: ids, p_metodo: metodo });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath(ruta(pid), "layout");
  const n = Number(data ?? 0);
  return { ok: true, message: `${n} ${n === 1 ? "boleto quedó vendido" : "boletos quedaron vendidos"}.` };
}

/** Liberar los que no se vendieron (los elegidos, o todos los apartados con ids = null). */
export async function liberarBoletos(pid: string, lote: string, ids: string[] | null): Promise<Res> {
  const { data, error } = await (await createClient()).rpc("lote_fisico_liberar", { p_lote: lote, p_boletos: ids });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath(ruta(pid), "layout");
  const n = Number(data ?? 0);
  return { ok: true, message: `${n} ${n === 1 ? "asiento volvió" : "asientos volvieron"} a estar a la venta.` };
}
