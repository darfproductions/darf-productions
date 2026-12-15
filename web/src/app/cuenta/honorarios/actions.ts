"use server";

import { revalidatePath } from "next/cache";
import { mensajeError } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";

export type LlegoState = { ok: boolean; message: string } | null;

/** "Ya me llegó" (0151): la persona confirma que recibió el pago de ese mes. */
export async function yaMeLlego(_p: LlegoState, f: FormData): Promise<LlegoState> {
  const periodo = String(f.get("periodo") ?? "");
  if (!/^\d{4}-\d{2}-01$/.test(periodo)) return { ok: false, message: "Mes no válido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hon_ya_me_llego", { p_periodo: periodo });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath("/cuenta/honorarios");
  revalidatePath("/panel/honorarios/mes");
  return { ok: true, message: "¡Gracias! Quedó confirmado." };
}

/** "Ya me llegó" del pago de un cierre de temporada (0152). */
export async function yaMeLlegoCierre(_p: LlegoState, f: FormData): Promise<LlegoState> {
  const cierre = String(f.get("cierre") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(cierre)) return { ok: false, message: "Cierre no válido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hon_cierre_me_llego", { p_cierre: cierre });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath("/cuenta/honorarios");
  return { ok: true, message: "¡Gracias! Quedó confirmado." };
}

export type DatosPagoState = { ok: boolean; message: string } | null;

/** 0161: cómo quiero cobrar (transferencia con CLABE o efectivo). Lo ven las cabezas para depositar. */
export async function guardarDatosPago(_p: DatosPagoState, f: FormData): Promise<DatosPagoState> {
  const metodo = String(f.get("metodo") ?? "") === "efectivo" ? "efectivo" : "transferencia";
  const clabe = String(f.get("clabe") ?? "").replace(/\D/g, "");
  if (clabe.length !== 18) return { ok: false, message: "Pon tu CLABE de 18 dígitos: aunque prefieras efectivo, necesitamos tu información de cuenta." };
  if (String(f.get("titular") ?? "").trim().length < 2) return { ok: false, message: "Pon el nombre del titular de la cuenta." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("hon_mis_datos_pago_guardar", {
    p_metodo: metodo, p_titular: String(f.get("titular") ?? "").slice(0, 120), p_banco: String(f.get("banco") ?? "").slice(0, 60), p_clabe: clabe || null,
  });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath("/cuenta/honorarios");
  revalidatePath("/panel/honorarios", "layout");
  return { ok: true, message: "Guardado. Pato ya lo ve para tus pagos." };
}

/** 0175: "No me llegó" de un pago marcado como pagado (de un mes o de un cierre), con una nota para las cabezas. */
export async function noMeLlego(_p: LlegoState, f: FormData): Promise<LlegoState> {
  const tipo = String(f.get("tipo") ?? "");
  const id = String(f.get("id") ?? "");
  const nota = String(f.get("nota") ?? "").trim().slice(0, 300) || null;
  const supabase = await createClient();
  let error;
  if (tipo === "mes" && /^\d{4}-\d{2}-01$/.test(id)) ({ error } = await supabase.rpc("hon_no_me_llego", { p_periodo: id, p_nota: nota }));
  else if (tipo === "cierre" && /^[0-9a-f-]{36}$/.test(id)) ({ error } = await supabase.rpc("hon_cierre_no_me_llego", { p_cierre: id, p_nota: nota }));
  else return { ok: false, message: "Pago no válido." };
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath("/cuenta/honorarios");
  revalidatePath("/panel/honorarios", "layout");
  return { ok: true, message: "Avisamos a DARF que no te llegó. Te van a contactar." };
}
