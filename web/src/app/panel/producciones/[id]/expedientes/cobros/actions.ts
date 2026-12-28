"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { montoValido } from "@/lib/request-rules";
import { separarClaves } from "@/lib/cobros-rules";
import { createClient } from "@/lib/supabase/server";

// Cobros extra (0202). Todo pasa por las funciones de la base, que revisan mensualidades.gestionar y dejan bitácora.

export type CobroState = { ok: boolean; message: string; id?: string } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f-]{36}$/i;
const listo = (pid: string, message: string, id?: string): CobroState => {
  revalidatePath(`/panel/producciones/${pid}/expedientes/cobros`, "layout");
  revalidatePath(`/cuenta/produccion/${pid}`);
  revalidatePath("/panel/pagos");
  return { ok: true, message, id };
};
const claro = (m: string) => (m.includes("No autorizado") ? "No tienes permiso para manejar pagos en esta obra." : m.replace(/^.*?ERROR:\s*/, ""));

async function correr(fn: string, args: Record<string, unknown>) {
  if (!(await getSession())) return { error: { message: "Tu sesión terminó. Vuelve a entrar." }, data: null };
  const supabase = await createClient();
  return supabase.rpc(fn, args);
}

export async function crearCobro(_p: CobroState, f: FormData): Promise<CobroState> {
  const pid = str(f, "pid");
  const monto = montoValido(str(f, "monto"));
  if (str(f, "concepto").length < 2) return { ok: false, message: "Escribe qué se cobra (por ejemplo, Vestuario)." };
  if (!monto) return { ok: false, message: "Escribe el monto." };
  const audiencia = str(f, "audiencia");
  const metodos = f.getAll("metodos").map(String).filter((m) => m === "efectivo" || m === "transferencia");
  if (!metodos.length) return { ok: false, message: "Marca al menos una forma de pago." };
  const { usuarios, fichas } = separarClaves(f.getAll("personas").map(String));
  if (audiencia === "personas" && !usuarios.length && !fichas.length) return { ok: false, message: "Marca a las personas que pagan." };
  const fecha = str(f, "fecha_limite");
  const { data, error } = await correr("cobro_crear", {
    pid, p_concepto: str(f, "concepto").slice(0, 80), p_descripcion: str(f, "descripcion").slice(0, 500) || null, p_monto: monto,
    p_fecha_limite: /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null, p_audiencia: audiencia,
    p_roles: f.getAll("grupos").map(String), p_usuarios: usuarios, p_fichas: fichas, p_metodos: metodos,
  });
  if (error) return { ok: false, message: claro(error.message) };
  return listo(pid, "Cobro creado. Les llegó el aviso a quienes tienen cuenta.", data as string);
}

/** Acciones sobre una persona del cobro: recibí, monto, perdonar, quitar. */
export async function personaCobro(_p: CobroState, f: FormData): Promise<CobroState> {
  const pid = str(f, "pid"), id = str(f, "id"), que = str(f, "que");
  if (!UUID.test(id)) return { ok: false, message: "Persona no válida." };
  if (que === "recibi") {
    const monto = montoValido(str(f, "monto"));
    if (!monto) return { ok: false, message: "Escribe el monto que recibiste." };
    const metodo = str(f, "metodo") === "transferencia" ? "transferencia" : "efectivo";
    const fecha = str(f, "fecha");
    const { error } = await correr("cobro_recibi", { p_id: id, p_monto: monto, p_metodo: metodo, p_fecha: /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null, p_nota: str(f, "nota") || null });
    if (error) return { ok: false, message: claro(error.message) };
    return listo(pid, "Pago registrado. Si tiene cuenta, le llegó su recibo.");
  }
  if (que === "monto") {
    const raw = str(f, "monto");
    const monto = raw === "0" ? 0 : montoValido(raw);
    if (monto === null) return { ok: false, message: "Revisa el monto." };
    const { error } = await correr("cobro_persona_monto", { p_id: id, p_monto: monto });
    if (error) return { ok: false, message: claro(error.message) };
    return listo(pid, "Monto cambiado.");
  }
  if (que === "perdonar" || que === "quitar_perdon") {
    const { error } = await correr("cobro_persona_perdonar", { p_id: id, p_perdonar: que === "perdonar" });
    if (error) return { ok: false, message: claro(error.message) };
    return listo(pid, que === "perdonar" ? "Perdonado: ya no lo debe." : "Lo vuelve a deber.");
  }
  if (que === "quitar") {
    const { error } = await correr("cobro_persona_quitar", { p_id: id });
    if (error) return { ok: false, message: claro(error.message) };
    return listo(pid, "Quitado del cobro.");
  }
  return { ok: false, message: "Acción no válida." };
}

export async function agregarPersona(_p: CobroState, f: FormData): Promise<CobroState> {
  const pid = str(f, "pid"), cobro = str(f, "cobro");
  const { usuarios, fichas } = separarClaves([str(f, "persona")]);
  if (!usuarios.length && !fichas.length) return { ok: false, message: "Elige a una persona." };
  const { error } = await correr("cobro_persona_agregar", { p_cobro: cobro, p_user: usuarios[0] ?? null, p_person: fichas[0] ?? null });
  if (error) return { ok: false, message: claro(error.message) };
  return listo(pid, "Agregada al cobro.");
}

export async function recordarCobro(_p: CobroState, f: FormData): Promise<CobroState> {
  const pid = str(f, "pid");
  const { data, error } = await correr("cobro_recordar", { p_cobro: str(f, "cobro") });
  if (error) return { ok: false, message: claro(error.message) };
  const n = Number(data ?? 0);
  return listo(pid, n === 0 ? "No hay a quién recordarle: todos pagaron o no tienen cuenta." : n === 1 ? "Recordatorio enviado a 1 persona." : `Recordatorio enviado a ${n} personas.`);
}

export async function cancelarCobro(_p: CobroState, f: FormData): Promise<CobroState> {
  const pid = str(f, "pid");
  const { error } = await correr("cobro_cancelar", { p_cobro: str(f, "cobro") });
  if (error) return { ok: false, message: claro(error.message) };
  return listo(pid, "Cobro cancelado. Ya no aparece en sus pagos.");
}
