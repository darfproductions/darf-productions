"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";
import type { SeccionLibre } from "@/lib/venta-fisica-rules";

// Venta física (0169). La base revisa el permiso (ventas.operar) en cada llamada.
type Res<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; message: string };
const ruta = (pid: string) => `/panel/producciones/${pid}/boletos/venta-fisica`;

/** Secciones y filas con asientos libres de una función, para elegir qué apartar. */
export async function seccionesLibres(funcion: string): Promise<Res<SeccionLibre[]>> {
  const { data, error } = await (await createClient()).rpc("lote_fisico_secciones", { p_performance: funcion });
  if (error) return { ok: false, message: mensajeError(error) };
  return { ok: true, data: (data ?? []) as SeccionLibre[] };
}

/** Apartar: bloquea los asientos libres de la sección (o de las filas elegidas). Devuelve el id del lote. */
export async function apartarLote(pid: string, p: { funcion: string; nombre: string; seccion: string; filas: string[] | null }): Promise<Res<string>> {
  const { data, error } = await (await createClient()).rpc("lote_fisico_crear", {
    p_performance: p.funcion, p_nombre: p.nombre.trim(), p_seccion: p.seccion, p_filas: p.filas && p.filas.length ? p.filas : null,
  });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath(ruta(pid), "layout");
  return { ok: true, data: String(data) };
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
