"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { refrescarPublico } from "@/lib/supabase/publico";
import { mensajeError } from "@/lib/errores";
import { PLANTILLAS } from "@/lib/ventas-plan-rules";
import { codigoOrden } from "@/lib/codigo-orden";

// Acciones del plan de ventas (0173). Cada una pasa por la base, que revisa el permiso en ESA obra y deja todo en la
// bitácora. Nada se borra: canales y paquetes se apagan; las órdenes se cancelan o liberan con motivo.

export type PlanState = { ok: boolean; message: string } | null;

const txt = (f: FormData, k: string, max = 300) => String(f.get(k) ?? "").trim().slice(0, max) || null;
const num = (f: FormData, k: string): number | null => {
  const v = String(f.get(k) ?? "").replace(/[$,\s]/g, "");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const ent = (f: FormData, k: string) => { const n = num(f, k); return n == null ? null : Math.round(n); };
const fecha = (f: FormData, k: string) => { const v = String(f.get(k) ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; };
const pidDe = (f: FormData) => String(f.get("pid") ?? "");
const ok = (pid: string, message: string, publico = false): PlanState => {
  revalidatePath(`/panel/producciones/${pid}`, "layout");
  if (publico) { revalidatePath(`/producciones/${pid}`); refrescarPublico(); }
  return { ok: true, message };
};
const mal = (e: { message: string; code?: string } | null | undefined): PlanState => ({ ok: false, message: mensajeError(e ?? null) });

// ──────── Configuración ────────

export async function guardarConfig(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const wa = String(f.get("whatsapp") ?? "").replace(/\D/g, "");
  if (wa && (wa.length < 10 || wa.length > 13)) return { ok: false, message: "El WhatsApp debe tener 10 dígitos." };
  const lista = (k: string) => String(f.get(k) ?? "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean).slice(0, 12);
  const row = {
    production_id: pid,
    whatsapp: wa || null,
    fecha_limite_pago: fecha(f, "fecha_limite_pago"),
    meta_lugares: ent(f, "meta_lugares"),
    meta_dinero: num(f, "meta_dinero"),
    meta_dinero_desde: fecha(f, "meta_dinero_desde"),
    cortesias_tope: ent(f, "cortesias_tope"),
    comision_escuela: num(f, "comision_escuela") ?? 40,
    meta_elenco: ent(f, "meta_elenco") ?? 15,
    meta_equipo: ent(f, "meta_equipo") ?? 7,
    cuentas: lista("cuentas"),
    zonas_vip: lista("zonas_vip").length ? lista("zonas_vip") : ["VIP"],
    updated_at: new Date().toISOString(),
  };
  const { error } = await (await createClient()).from("venta_config").upsert(row);
  if (error) return mal(error);
  return ok(pid, "Plan guardado.");
}

export async function iniciarCanales(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const { error } = await (await createClient()).rpc("venta_canales_iniciar", { pid });
  return error ? mal(error) : ok(pid, "Listo: ya están los canales de siempre. Ajusta sus metas.");
}

export async function guardarCanal(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const id = String(f.get("id") ?? "");
  const nombre = txt(f, "nombre", 60);
  if (!nombre) return { ok: false, message: "Escribe el nombre del canal." };
  const datos = { nombre, meta: ent(f, "meta"), orden: ent(f, "orden") ?? 0, activo: f.get("activo") !== "no" };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("venta_canales").update(datos).eq("id", id).eq("production_id", pid)
    : await supabase.from("venta_canales").insert({ ...datos, production_id: pid });
  if (error) return error.code === "23505" ? { ok: false, message: "Ya hay un canal con ese nombre." } : mal(error);
  return ok(pid, id ? "Canal guardado." : "Canal agregado.");
}

export async function guardarMetaSemana(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const d = fecha(f, "fecha");
  const meta = ent(f, "meta");
  if (!d || meta == null) return { ok: false, message: "Pon la fecha del corte y cuántos lugares." };
  const { error } = await (await createClient()).from("venta_metas_semana").upsert({ production_id: pid, fecha: d, meta, alerta: ent(f, "alerta") }, { onConflict: "production_id,fecha" });
  return error ? mal(error) : ok(pid, "Corte guardado.");
}

export async function quitarMetaSemana(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const { error } = await (await createClient()).from("venta_metas_semana").delete().eq("production_id", pid).eq("fecha", String(f.get("fecha")));
  return error ? mal(error) : ok(pid, "Corte quitado.");
}

export async function guardarPaquete(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const id = String(f.get("id") ?? "");
  const nombre = txt(f, "nombre", 60);
  if (!nombre) return { ok: false, message: "Escribe el nombre del paquete." };
  const datos = {
    nombre, descripcion: txt(f, "descripcion", 400), activo: f.get("activo") !== "no",
    min_lugares: Math.max(1, ent(f, "min_lugares") ?? 1), precio_fijo: num(f, "precio_fijo"), pct_descuento: num(f, "pct_descuento"),
    cada_n: (ent(f, "cada_n") ?? 0) >= 2 ? ent(f, "cada_n") : null, ultimo_pct: num(f, "ultimo_pct"), cortesias_cada: (ent(f, "cortesias_cada") ?? 0) >= 1 ? ent(f, "cortesias_cada") : null,
    comision: num(f, "comision"), regalo: f.get("regalo") === "si", orden: ent(f, "orden") ?? 0,
    zonas: f.getAll("zonas").map(String).filter(Boolean),
  };
  if ((datos.pct_descuento ?? 0) > 100 || (datos.ultimo_pct ?? 0) > 100) return { ok: false, message: "Un porcentaje no puede pasar de 100." };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("venta_paquetes").update(datos).eq("id", id).eq("production_id", pid)
    : await supabase.from("venta_paquetes").insert({ ...datos, production_id: pid });
  return error ? mal(error) : ok(pid, id ? "Paquete guardado." : "Paquete agregado.");
}

export async function guardarIncentivo(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const id = String(f.get("id") ?? "");
  const pagados = ent(f, "pagados");
  const premio = txt(f, "premio", 200);
  const para = String(f.get("para") ?? "todos");
  if (!pagados || !premio) return { ok: false, message: "Pon cuántos lugares pagados y el premio." };
  const datos = { pagados, premio, para: ["todos", "elenco", "equipo", "externo"].includes(para) ? para : "todos" };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("venta_incentivos").update(datos).eq("id", id).eq("production_id", pid)
    : await supabase.from("venta_incentivos").insert({ ...datos, production_id: pid });
  return error ? mal(error) : ok(pid, "Premio guardado.");
}

export async function quitarIncentivo(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const { error } = await (await createClient()).from("venta_incentivos").delete().eq("id", String(f.get("id"))).eq("production_id", pid);
  return error ? mal(error) : ok(pid, "Premio quitado.");
}

export async function guardarPlantilla(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const clave = String(f.get("clave") ?? "");
  if (!PLANTILLAS.some((p) => p.clave === clave)) return { ok: false, message: "Mensaje no válido." };
  const supabase = await createClient();
  if (f.get("restaurar") === "si") {
    const { error } = await supabase.from("venta_plantillas").delete().eq("production_id", pid).eq("clave", clave);
    return error ? mal(error) : ok(pid, "Regresó al mensaje de siempre.");
  }
  const texto = txt(f, "texto", 2000);
  if (!texto) return { ok: false, message: "Escribe el mensaje." };
  const { error } = await supabase.from("venta_plantillas").upsert({ production_id: pid, clave, texto, updated_at: new Date().toISOString() });
  return error ? mal(error) : ok(pid, "Mensaje guardado.");
}

export async function metaVendedor(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const sid = String(f.get("sid") ?? "");
  const meta = ent(f, "meta");
  const supabase = await createClient();
  const { error } = meta == null ? await supabase.from("venta_metas_vendedor").delete().eq("production_id", pid).eq("seller_id", sid)
    : await supabase.from("venta_metas_vendedor").upsert({ production_id: pid, seller_id: sid, meta });
  return error ? mal(error) : ok(pid, meta == null ? "Regresó a la meta de su grupo." : "Meta guardada.");
}

export async function canjearPremio(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const { error } = await (await createClient()).from("venta_premios").insert({
    production_id: pid, seller_id: String(f.get("sid")), incentivo_id: String(f.get("incentivo")), nota: txt(f, "nota"),
  });
  if (error?.code === "23505") return { ok: false, message: "Ese premio ya se entregó." };
  return error ? mal(error) : ok(pid, "Premio marcado como entregado.");
}

// ──────── Órdenes ────────

export async function datosOrden(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const p: Record<string, string> = {};
  for (const k of ["canal_id", "institucion_id", "seller_id", "nota_venta", "limite_pago", "cuenta_deposito"]) {
    if (f.has(k)) p[k] = String(f.get(k) ?? "").trim();
  }
  const { error } = await (await createClient()).rpc("orden_datos_venta", { p_order: String(f.get("order")), p });
  return error ? mal(error) : ok(pid, "Datos de la venta guardados.");
}

export async function registrarContacto(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const supabase = await createClient();
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from("cobranza_contactos").insert({
    order_id: String(f.get("order")), por: u.user?.id, medio: String(f.get("medio") ?? "whatsapp"), resultado: String(f.get("resultado") ?? "recordatorio"), nota: txt(f, "nota"),
  });
  return error ? mal(error) : ok(pid, "Contacto anotado.");
}

/** Liberar: cancelar un apartado que no se pagó (los lugares vuelven a estar disponibles). */
export async function liberarOrden(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const motivo = `Liberado: ${txt(f, "motivo", 270) ?? "no se recibió el pago a tiempo"}`;
  const { error } = await (await createClient()).rpc("admin_cancel_order", { target_order_id: String(f.get("order")), p_motivo: motivo });
  return error ? mal(error) : ok(pid, "Lugares liberados: ya se pueden apartar de nuevo.", true);
}

export async function cambiarFuncion(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const { error } = await (await createClient()).rpc("orden_cambiar_funcion", { p_order: String(f.get("order")), p_funcion: String(f.get("funcion")) });
  return error ? mal(error) : ok(pid, "La orden se pasó a la otra función.", true);
}

/** Cambiar un lugar por otro: se escribe la etiqueta del asiento nuevo (como sale en el mapa, ej. "F12"). */
export async function cambiarAsiento(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const etiqueta = String(f.get("etiqueta") ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (!etiqueta) return { ok: false, message: "Escribe el lugar nuevo (como sale en el mapa, ej. F12)." };
  const supabase = await createClient();
  const { data: seats } = await supabase.from("seats").select("id, seat_label").eq("production_id", pid).eq("is_active", true).range(0, 4999);
  const seat = ((seats ?? []) as { id: string; seat_label: string }[]).find((s) => s.seat_label.toUpperCase().replace(/[\s-]+/g, "") === etiqueta.replace(/-/g, ""));
  if (!seat) return { ok: false, message: `No existe el lugar ${etiqueta} en esta obra.` };
  const { error } = await supabase.rpc("boleto_cambiar_asiento", { p_ticket: String(f.get("ticket")), p_seat: seat.id });
  return error ? mal(error) : ok(pid, `Lugar cambiado a ${seat.seat_label}.`, true);
}

export async function aplicarPaquete(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const paquete = String(f.get("paquete") ?? "") || null;
  const { data, error } = await (await createClient()).rpc("orden_aplicar_paquete", { p_order: String(f.get("order")), p_paquete: paquete });
  if (error) return mal(error);
  return ok(pid, paquete ? `Paquete aplicado a ${(data as { aplicados?: number } | null)?.aplicados ?? 0} lugares.` : "Paquete quitado: los lugares regresaron a su precio normal.");
}

export async function precioBoleto(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const precio = num(f, "precio");
  if (precio == null) return { ok: false, message: "Escribe el precio especial." };
  const { error } = await (await createClient()).rpc("boleto_precio", { p_ticket: String(f.get("ticket")), p_precio: precio });
  return error ? mal(error) : ok(pid, "Precio especial guardado. Si es menor, queda pendiente de aprobar por finanzas.");
}

export async function registrarComprobante(pid: string, order: string, path: string | null): Promise<PlanState> {
  const { error } = await (await createClient()).rpc("orden_comprobante", { p_order: order, p_path: path });
  return error ? mal(error) : ok(pid, path ? "Comprobante guardado." : "Comprobante quitado.");
}

export async function verificarPago(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const si = f.get("ok") !== "no";
  const { error } = await (await createClient()).rpc("orden_verificar_pago", { p_order: String(f.get("order")), p_ok: si, p_cuenta: txt(f, "cuenta", 80) });
  return error ? mal(error) : ok(pid, si ? "Pago verificado en la cuenta." : "Se quitó la verificación.");
}

export async function aprobarDescuento(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const { error } = await (await createClient()).rpc("orden_aprobar_descuento", { p_order: String(f.get("order")) });
  return error ? mal(error) : ok(pid, "Descuento aprobado.");
}

// ──────── Instituciones ────────

export async function guardarInstitucion(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const id = String(f.get("id") ?? "");
  const nombre = txt(f, "nombre", 120);
  if (!nombre) return { ok: false, message: "Escribe el nombre de la institución." };
  const datos = {
    nombre, tipo: String(f.get("tipo") ?? "escuela"), zona: txt(f, "zona", 80), contacto: txt(f, "contacto", 120), telefono: txt(f, "telefono", 30),
    responsable: txt(f, "responsable", 80), estado: String(f.get("estado") ?? "por_contactar"), proxima_accion: txt(f, "proxima_accion", 200),
    proxima_fecha: fecha(f, "proxima_fecha"), lugares_comprometidos: ent(f, "lugares_comprometidos"),
    performance_id: String(f.get("performance_id") ?? "") || null, paquete_id: String(f.get("paquete_id") ?? "") || null,
    comision_por_lugar: num(f, "comision_por_lugar"), notas: txt(f, "notas", 2000), updated_at: new Date().toISOString(),
  };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("instituciones").update(datos).eq("id", id).eq("production_id", pid)
    : await supabase.from("instituciones").insert({ ...datos, production_id: pid });
  return error ? mal(error) : ok(pid, id ? "Institución guardada." : "Institución agregada.");
}

export async function pagarComisionInstitucion(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const monto = num(f, "monto");
  if (!monto) return { ok: false, message: "Escribe el monto que se pagó." };
  const { error } = await (await createClient()).from("institucion_comision_pagos").insert({ institucion_id: String(f.get("institucion")), monto, nota: txt(f, "nota") });
  return error ? mal(error) : ok(pid, "Pago de comisión anotado.");
}

// ──────── Cortesías ────────

export async function pedirCortesia(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const para = txt(f, "para", 120);
  if (!para) return { ok: false, message: "Escribe para quién es la cortesía." };
  const { error } = await (await createClient()).from("cortesia_solicitudes").insert({
    production_id: pid, para, motivo: String(f.get("motivo") ?? "otro"), pidio: txt(f, "pidio", 80), lugares: Math.min(50, Math.max(1, ent(f, "lugares") ?? 1)),
    performance_id: String(f.get("performance_id") ?? "") || null, nota: txt(f, "nota"),
  });
  return error ? mal(error) : ok(pid, "Cortesía pedida: queda en espera de aprobación.");
}

export async function decidirCortesia(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const si = f.get("decision") === "aprobar";
  const { error } = await (await createClient()).rpc("cortesia_decidir", { p_id: String(f.get("id")), p_aprobar: si, p_nota: txt(f, "nota") });
  return error ? mal(error) : ok(pid, si ? "Cortesía aprobada. Ahora hazla en Taquilla y lígala aquí." : "Cortesía rechazada.");
}

export async function entregarCortesia(_p: PlanState, f: FormData): Promise<PlanState> {
  const pid = pidDe(f);
  const codigo = codigoOrden(String(f.get("codigo") ?? ""));
  if (!codigo) return { ok: false, message: "Escribe el código de la orden de cortesía (lo que va después de DARF-)." };
  const supabase = await createClient();
  const { data: o } = await supabase.from("orders").select("id").eq("order_code", codigo).maybeSingle();
  if (!o) return { ok: false, message: `No encontré la orden ${codigo}.` };
  const { error } = await supabase.rpc("cortesia_entregar", { p_id: String(f.get("id")), p_order: o.id });
  return error ? mal(error) : ok(pid, "Cortesía entregada y ligada a su orden.");
}
