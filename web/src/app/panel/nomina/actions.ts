"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { empresaValida, tipoMovimientoValido } from "@/lib/empresa-rules";
import { createClient } from "@/lib/supabase/server";

// Empleados de la empresa y su nómina (0176). La base exige el permiso casa.nomina.

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const monto = (f: FormData, k: string) => { const v = Number(s(f, k).replace(/[$,\s]/g, "")); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null; };
const volver = (f: FormData, msg: string, ok = false): never => {
  const empresa = empresaValida(s(f, "empresa")) ?? "productions";
  const mes = /^\d{4}-\d{2}$/.test(s(f, "mes")) ? s(f, "mes") : "";
  redirect(`/panel/nomina?${new URLSearchParams({ empresa, ...(mes ? { mes } : {}), [ok ? "ok" : "error"]: msg })}${s(f, "eid") ? `#emp-${s(f, "eid")}` : ""}`);
};
const listo = (f: FormData, msg: string) => { revalidatePath("/panel/nomina"); volver(f, msg, true); };

function datosEmpleado(f: FormData) {
  const sueldo = monto(f, "sueldo");
  const pct = s(f, "comision_pct") === "" ? null : Number(s(f, "comision_pct"));
  return {
    puesto: s(f, "puesto"),
    area: s(f, "area") || null,
    contrato: s(f, "contrato") || "nomina",
    inicio: s(f, "inicio") || null,
    fin: s(f, "fin") || null,
    sueldo: sueldo ?? 0,
    periodicidad: s(f, "periodicidad") || "quincenal",
    comision_pct: pct != null && Number.isFinite(pct) ? pct : null,
    notas: s(f, "notas") || null,
  };
}

/** Dar de alta a alguien (por su cuenta) como empleado de una empresa. */
export async function altaEmpleado(f: FormData): Promise<void> {
  const empresa = empresaValida(s(f, "empresa"));
  if (!empresa) volver(f, "Elige la empresa.");
  const m = /^cuenta:([0-9a-f-]{36})$/i.exec(s(f, "cuenta"));
  if (!m) volver(f, "Elige a la persona de la lista (necesita tener cuenta en DARF).");
  const d = datosEmpleado(f);
  if (!d.puesto) volver(f, "Escribe el puesto.");
  const supabase = await createClient();
  const { error } = await supabase.from("empleados").insert({ empresa, user_id: m![1], ...d });
  if (error) volver(f, error.code === "23505" ? "Esa persona ya es empleada de esta empresa." : error.message);
  listo(f, "Empleado dado de alta.");
}

export async function guardarEmpleado(f: FormData): Promise<void> {
  const d = datosEmpleado(f);
  if (!d.puesto) volver(f, "Escribe el puesto.");
  const supabase = await createClient();
  const { error, count } = await supabase.from("empleados").update({ ...d, activo: s(f, "activo") !== "0" }, { count: "exact" }).eq("id", s(f, "eid"));
  if (error) volver(f, error.message);
  if (!count) volver(f, "No se pudo guardar.");
  listo(f, "Datos guardados.");
}

/** Sueldo, comisión, bono, reembolso, adelanto o descuento. */
export async function agregarMovimiento(f: FormData): Promise<void> {
  const tipo = tipoMovimientoValido(s(f, "tipo"));
  const v = monto(f, "monto");
  if (!tipo) volver(f, "Elige el tipo de movimiento.");
  if (!v) volver(f, "Escribe el monto.");
  const pagado = f.get("pagado") === "on";
  const supabase = await createClient();
  const { error } = await supabase.from("empleado_movimientos").insert({
    empleado_id: s(f, "eid"), tipo, monto: v, fecha: s(f, "fecha") || undefined, concepto: s(f, "concepto") || null,
    pagado, pagado_at: pagado ? new Date().toISOString() : null,
  });
  if (error) volver(f, error.message);
  listo(f, "Movimiento registrado.");
}

export async function marcarPagado(f: FormData): Promise<void> {
  const pagado = s(f, "pagado") === "1";
  const supabase = await createClient();
  const { error, count } = await supabase.from("empleado_movimientos")
    .update({ pagado, pagado_at: pagado ? new Date().toISOString() : null }, { count: "exact" }).eq("id", s(f, "mid"));
  if (error) volver(f, error.message);
  if (!count) volver(f, "No se pudo cambiar.");
  listo(f, pagado ? "Marcado como pagado." : "Marcado como pendiente.");
}

export async function borrarMovimiento(f: FormData): Promise<void> {
  const supabase = await createClient();
  const { error, count } = await supabase.from("empleado_movimientos").delete({ count: "exact" }).eq("id", s(f, "mid"));
  if (error) volver(f, error.message);
  if (!count) volver(f, "No se pudo borrar.");
  listo(f, "Movimiento borrado.");
}
