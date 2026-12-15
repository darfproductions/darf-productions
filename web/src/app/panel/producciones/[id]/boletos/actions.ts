"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { localMxToIso } from "@/lib/dates";
import { formatMoney } from "@/lib/tickets";
import { esMetodo, horasDePlazo, textoPlazo } from "@/lib/ventas-rules";
import { esMomentoEntrega, MOMENTOS_ENTREGA, momentoPorOmision, type TipoBeneficio } from "@/lib/beneficios-rules";
import { mensajeError } from "@/lib/errores";
import { createClient } from "@/lib/supabase/server";
import { refrescarPublico } from "@/lib/supabase/publico";

// Boletería de la obra en el panel. Usa las MISMAS funciones de la base que la
// 1.0 (approve_order, admin_create_seated_order, …); 0034 solo cambió quién
// puede usarlas: cada permiso en SU obra.

export type TicketState = { ok: boolean; message: string } | null;

const refresh = (pid: string) => {
  revalidatePath(`/panel/producciones/${pid}`, "layout");
  revalidatePath(`/producciones/${pid}`);
  revalidatePath("/producciones");
  refrescarPublico();
};

const motivoDe = (f: FormData) => String(f.get("motivo") ?? "").trim().slice(0, 300) || null;

export async function approveOrder(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const metodo = String(f.get("metodo") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_order", {
    target_order_id: String(f.get("order")),
    p_metodo: esMetodo(metodo) ? metodo : null,
    p_referencia: String(f.get("referencia") ?? "").trim() || null,
  });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: "Orden aprobada: los boletos ya aparecen en la cuenta del comprador." };
}

export async function rejectOrder(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_order", { target_order_id: String(f.get("order")), p_motivo: motivoDe(f) });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: "Orden rechazada: los lugares quedaron libres y el comprador recibió el aviso." };
}

export async function cancelTicket(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const ticket = String(f.get("ticket") ?? "");
  if (!ticket) return { ok: false, message: "Elige el boleto que quieres cancelar." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_cancel_ticket", { target_ticket_id: ticket, p_motivo: motivoDe(f) });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: "Boleto cancelado: su precio se descontó de la orden y el lugar quedó libre." };
}

export async function cancelOrder(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_cancel_order", { target_order_id: String(f.get("order")), p_motivo: motivoDe(f) });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  const monto = Number((data as { monto?: number } | null)?.monto ?? 0);
  return { ok: true, message: `Orden cancelada. ${monto > 0 ? `Si ya había pagado, devuelve ${formatMoney(monto)}.` : ""}`.trim() };
}

/** Hacer cortesía una orden aprobada (0091): queda en $0 con motivo. */
export async function cortesiaOrden(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("order_cortesia", { target_order_id: String(f.get("order")), p_motivo: motivoDe(f) ?? "" });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: "Listo: la orden quedó como cortesía en $0." };
}

/** Aprobar como cortesía una solicitud pendiente: los boletos quedan válidos y la orden en $0, con motivo. */
export async function aprobarCortesia(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const order = String(f.get("order"));
  const motivo = motivoDe(f);
  if (!motivo) return { ok: false, message: "Escribe el motivo de la cortesía (a quién y por qué)." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_order", { target_order_id: order, p_metodo: "cortesia", p_referencia: null });
  if (error) return { ok: false, message: mensajeError(error) };
  const { error: e2 } = await supabase.rpc("order_cortesia", { target_order_id: order, p_motivo: motivo });
  refresh(pid);
  if (e2) return { ok: false, message: `La orden se aprobó, pero no quedó en $0: ${mensajeError(e2)}. Usa «Hacer cortesía» en esa orden.` };
  return { ok: true, message: "Listo: aprobada como cortesía en $0. Los boletos ya son válidos y están en la cuenta del comprador." };
}

export async function extendOrder(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const horas = Math.min(72, Math.max(1, Number(f.get("horas") ?? 24) || 24));
  const supabase = await createClient();
  const { error } = await supabase.rpc("extend_order", { target_order_id: String(f.get("order")), p_horas: horas });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: `Listo: el apartado sigue ${horas} horas más y el comprador recibió el aviso.` };
}

/** Método de pago de una venta en taquilla (0088). No detiene la venta si falla. */
async function guardarPago(orderId: string | undefined, metodo: string | undefined) {
  if (!orderId || !metodo || !esMetodo(metodo)) return;
  const supabase = await createClient();
  await supabase.rpc("order_set_pago", { target_order_id: orderId, p_metodo: metodo, p_referencia: null });
}

export type SaleResult =
  | { ok: true; orderCode: string; total: number; tickets: { seat: string; qr: string }[]; aviso?: string; /** 0120: a qué cuenta se fueron los boletos. */ cuenta?: string }
  | { ok: false; message: string };

type Extras = { metodo?: string; codigo?: string; motivo?: string; /** 0120: correo de la cuenta DARF del comprador. */ correo?: string };

/** Antes de vender: una cortesía necesita motivo (0091). */
function revisaExtras(x: Extras): string | null {
  if (x.metodo === "cortesia" && !x.motivo?.trim()) return "Escribe el motivo de la cortesía (a quién y por qué).";
  if (x.correo?.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.correo.trim())) return "Revisa el correo de la cuenta del comprador.";
  return null;
}

/** Después de vender (0091): cortesía en $0 con motivo, o código de descuento, y el método de pago.
 *  La venta ya quedó hecha: si algo de esto falla se avisa, sin deshacerla. */
async function aplicaExtras(orderId: string | undefined, x: Extras): Promise<{ total?: number; aviso?: string; cuenta?: string }> {
  if (!orderId) return {};
  const supabase = await createClient();
  // 0120: los boletos a la cuenta del comprador (o guardados para cuando la cree con ese correo).
  let cuenta: string | undefined;
  let avisoCorreo: string | undefined;
  const correo = x.correo?.trim();
  if (correo) {
    const { data, error } = await supabase.rpc("order_asignar_correo", { target_order_id: orderId, p_correo: correo });
    if (error) avisoCorreo = `Se vendió, pero los boletos no quedaron en su cuenta: ${mensajeError(error)}.`;
    else cuenta = data === "cuenta"
      ? `Listo: los boletos ya están en la cuenta de ${correo.toLowerCase()}.`
      : `${correo.toLowerCase()} aún no tiene cuenta: los boletos se le pasan solos cuando la cree con ese correo y lo confirme.`;
  }
  const junta = (a?: string) => [a, avisoCorreo].filter(Boolean).join(" ") || undefined;
  if (x.metodo === "cortesia") {
    const { error } = await supabase.rpc("order_cortesia", { target_order_id: orderId, p_motivo: x.motivo ?? "" });
    if (error) return { aviso: junta(`Se vendió, pero no quedó como cortesía: ${mensajeError(error)}. Hazlo desde Ventas y órdenes.`), cuenta };
    return { total: 0, aviso: junta(), cuenta };
  }
  let total: number | undefined;
  let aviso: string | undefined;
  if (x.codigo?.trim()) {
    const { data, error } = await supabase.rpc("order_aplicar_codigo", { target_order_id: orderId, p_codigo: x.codigo.trim() });
    if (error) aviso = `Se vendió sin descuento: ${mensajeError(error)}.`;
    else total = Number((data as { total: number }).total);
  }
  await guardarPago(orderId, x.metodo);
  return { total, aviso: junta(aviso), cuenta };
}

/** Venta en taquilla (queda aprobada al momento; mismo RPC que la 1.0). */
export async function boxOfficeSale(input: { pid: string; performanceId: string; seatIds: string[]; nombre: string; telefono: string; vendedor: string } & Extras): Promise<SaleResult> {
  if (!input.nombre.trim() || !input.telefono.trim()) return { ok: false, message: "Escribe nombre y teléfono del comprador." };
  const falta = revisaExtras(input);
  if (falta) return { ok: false, message: falta };
  if (!input.seatIds.length) return { ok: false, message: "Elige al menos un asiento." };
  const supabase = await createClient();
  await supabase.rpc("expire_due_orders", { pid: input.pid });
  const { data, error } = await supabase.rpc("admin_create_seated_order", {
    target_performance_id: input.performanceId,
    target_buyer_nombre: input.nombre.trim(),
    target_buyer_telefono: input.telefono.trim(),
    target_seat_ids: input.seatIds,
    target_seller_codigo: input.vendedor.trim() || null,
  });
  if (error) return { ok: false, message: error.message };
  const r = data as { order_id?: string; order_code: string; total: number; tickets: { seat_label: string; qr_token: string }[] };
  const ex = await aplicaExtras(r.order_id, input);
  const tickets = await Promise.all(
    (r.tickets ?? []).map(async (t) => ({ seat: t.seat_label, qr: await QRCode.toDataURL(t.qr_token, { margin: 1, width: 240 }) })),
  );
  refresh(input.pid);
  return { ok: true, orderCode: r.order_code, total: ex.total ?? Number(r.total), tickets, aviso: ex.aviso, cuenta: ex.cuenta };
}

// ──────── Funciones y horarios (funciones.gestionar) ────────

export async function createPerformance(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const fecha = String(f.get("fecha") ?? "");
  const starts_at = fecha ? localMxToIso(fecha) : null;
  if (fecha && !starts_at) return { ok: false, message: "Revisa la fecha y hora." };
  const supabase = await createClient();
  const { error } = await supabase.from("performances").insert({ production_id: pid, starts_at, venue: String(f.get("venue") ?? "").trim() || null, on_sale: false });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: "Función creada (sin venta). Revisa sus precios y ponla en venta cuando esté lista." };
}

export async function updatePerformance(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const id = String(f.get("perf"));
  const fecha = String(f.get("fecha") ?? "");
  const starts_at = fecha ? localMxToIso(fecha) : null;
  if (fecha && !starts_at) return { ok: false, message: "Revisa la fecha y hora." };
  const on_sale = f.get("on_sale") === "on";
  if (on_sale && !starts_at) return { ok: false, message: "Una función sin fecha no puede estar en venta." };
  // Preventa del Club Fan (0076; 0118 con inicio): entre inicio y fin solo los socios; antes del inicio nadie.
  // "Usar las fechas de la obra" la deja siguiendo a la obra (y la obra se las pone).
  const deObra = f.get("preventa_obra") === "on";
  const fecha2 = (k: string) => { const t = String(f.get(k) ?? ""); return { t, iso: t ? localMxToIso(t) : null }; };
  const h = fecha2("preventa_hasta");
  const d = fecha2("preventa_desde");
  if ((h.t && !h.iso) || (d.t && !d.iso)) return { ok: false, message: "Revisa las fechas de la preventa." };
  let preventa_hasta = h.iso;
  let preventa_desde = d.iso;
  const supabase = await createClient();
  if (deObra) {
    const { data: o } = await supabase.from("productions").select("preventa_desde, preventa_hasta").eq("id", pid).maybeSingle();
    preventa_desde = (o?.preventa_desde as string | null) ?? null;
    preventa_hasta = (o?.preventa_hasta as string | null) ?? null;
    if (preventa_hasta && starts_at && preventa_hasta >= starts_at) { preventa_desde = null; preventa_hasta = null; }
  }
  if (preventa_hasta && starts_at && preventa_hasta >= starts_at) return { ok: false, message: "La preventa debe terminar antes de la función." };
  if (preventa_desde && preventa_hasta && preventa_desde >= preventa_hasta) return { ok: false, message: "El inicio de la preventa debe ser antes del fin." };
  const prices = [...f.entries()]
    .filter(([k, v]) => k.startsWith("precio_") && String(v).trim() !== "")
    .map(([k, v]) => {
      const cat = k.slice(7);
      const cupo = String(f.get(`cupo_${cat}`) ?? "").trim();
      return { performance_id: id, price_category_id: cat, price: Number(v), ...(f.has(`cupo_${cat}`) && { cupo: cupo === "" ? null : Number(cupo) }) };
    });
  // 0118: un precio distinto al de la zona queda como "propio" (Poner en todas las funciones no lo cambia).
  const [{ data: antes }, { data: base }] = await Promise.all([
    supabase.from("performance_price_categories").select("price_category_id, price, propio").eq("performance_id", id),
    supabase.from("price_categories").select("id, precio_base").eq("production_id", pid),
  ]);
  const previo = new Map(((antes ?? []) as { price_category_id: string; price: number; propio: boolean }[]).map((r) => [r.price_category_id, r]));
  const bases = new Map(((base ?? []) as { id: string; precio_base: number | null }[]).map((r) => [r.id, r.precio_base == null ? null : Number(r.precio_base)]));
  if (prices.some((p) => Number.isNaN(p.price))) return { ok: false, message: "Revisa los precios." };
  if (prices.some((p) => p.price < 0)) return { ok: false, message: "Los precios no pueden ser negativos." };
  if (prices.some((p) => "cupo" in p && p.cupo != null && (!Number.isInteger(p.cupo) || p.cupo < 0))) return { ok: false, message: "El cupo debe ser un número entero." };
  if (prices.length) {
    const conPropio = prices.map((x) => {
      const b = bases.get(x.price_category_id);
      const ant = previo.get(x.price_category_id);
      const propio = b != null ? x.price !== b : !!ant && (ant.propio || Number(ant.price) !== x.price);
      return { ...x, propio };
    });
    const { error } = await supabase.from("performance_price_categories").upsert(conPropio, { onConflict: "performance_id,price_category_id" });
    if (error) return { ok: false, message: error.message };
  }
  const { error, count } = await supabase
    .from("performances")
    .update({ starts_at, venue: String(f.get("venue") ?? "").trim() || null, on_sale, preventa_hasta, preventa_desde, preventa_propia: !deObra }, { count: "exact" })
    .eq("id", id)
    .eq("production_id", pid);
  if (error) return { ok: false, message: error.message };
  if (!count) return { ok: false, message: "No tienes permiso para editar esta función." };
  // 0123: con fechas propias, su preventa privada propia (con las de la obra la pone la base).
  if (!deObra) {
    const pv = fecha2("preventa_privada");
    if (pv.t && !pv.iso) return { ok: false, message: "Revisa la fecha de la preventa privada." };
    const { error: ePriv } = await supabase.rpc("funcion_preventa_privada", { pfid: id, p_desde: pv.iso });
    if (ePriv) { refresh(pid); return { ok: false, message: `Se guardó la función, pero no la preventa privada: ${mensajeError(ePriv)}` }; }
  }
  refresh(pid);
  const ahora = Date.now();
  return { ok: true, message: !on_sale ? "Guardado." : preventa_desde && new Date(preventa_desde).getTime() > ahora ? "Guardado: la venta abre en la fecha de inicio."
    : preventa_hasta && new Date(preventa_hasta).getTime() > ahora ? "Guardado: la función está en preventa para el Club Fan." : "Guardado: la función está en venta." };
}

/** 0120: cómo se vende la obra: funciones publicadas, modo de venta y precios visibles. */
export async function saveVentaAjustes(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const m = String(f.get("modo_venta"));
  const modo = m === "whatsapp" || m === "hibrido" ? m : "web";
  const publicadas = f.get("funciones_publicadas") === "on";
  const supabase = await createClient();
  const { error } = await supabase.rpc("obra_venta_ajustes", { pid, p_funciones_publicadas: publicadas, p_modo_venta: modo, p_mostrar_precios: f.get("mostrar_precios") === "on", p_mostrar_total: f.get("mostrar_total") === "on" });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: publicadas ? "Guardado. Las funciones se ven en la página." : "Guardado. Las funciones están ocultas: el público no ve fechas ni cuenta regresiva." };
}

/** 0128 + 0179: plazo para pagar los apartados de la obra y si se cancelan solos o solo avisan. */
export async function saveApartados(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const vence = f.get("vence") === "on";
  const horas = horasDePlazo(Number(f.get("plazo")), f.get("unidad") === "dias" ? "dias" : "horas");
  if (horas == null) return { ok: false, message: "El plazo va de 1 hora a 30 días (número entero)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("obra_apartados", { pid, p_vence: vence, p_horas: horas });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  const n = Number(data ?? 0);
  return { ok: true, message: vence
    ? `Guardado: los apartados se cancelan solos si no se pagan en ${textoPlazo(horas)}.${n ? ` ${n === 1 ? "1 apartado pendiente tomó" : `${n} apartados pendientes tomaron`} ese plazo.` : ""}`
    : `Guardado: hay ${textoPlazo(horas)} para pagar y los apartados no se cancelan solos; al vencer le llega un aviso al equipo de ventas.${n ? ` ${n === 1 ? "1 apartado pendiente dejó" : `${n} apartados pendientes dejaron`} de vencer.` : ""}` };
}

/** 0118: fechas de preventa de la obra; se ponen a las funciones que siguen a la obra. */
export async function savePreventaObra(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const leer = (k: string) => { const t = String(f.get(k) ?? ""); return { t, iso: t ? localMxToIso(t) : null }; };
  const d = leer("desde");
  const h = leer("hasta");
  if ((d.t && !d.iso) || (h.t && !h.iso)) return { ok: false, message: "Revisa las fechas." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("obra_preventa", { pid, p_desde: d.iso, p_hasta: h.iso });
  if (error) return { ok: false, message: mensajeError(error) };
  // 0123: preventa privada (con código) antes del inicio; máximo de boletos por persona.
  const pv = leer("privada");
  if (pv.t && !pv.iso) return { ok: false, message: "Revisa la fecha de la preventa privada." };
  const maxTxt = String(f.get("privada_max") ?? "").trim();
  const max = maxTxt ? Number(maxTxt) : null;
  if (max != null && (!Number.isInteger(max) || max < 1 || max > 50)) return { ok: false, message: "El máximo por persona va de 1 a 50 (o vacío)." };
  const { error: ePriv } = await supabase.rpc("obra_preventa_privada", { pid, p_desde: pv.iso, p_max: max });
  if (ePriv) { refresh(pid); return { ok: false, message: `Se guardó la del Club Fan, pero no la privada: ${mensajeError(ePriv)}` }; }
  refresh(pid);
  const r = data as { funciones: number; antes_del_fin: number };
  const extra = r.antes_del_fin ? ` ${r.antes_del_fin === 1 ? "1 función empieza" : `${r.antes_del_fin} funciones empiezan`} antes del fin de la preventa y no cambió.` : "";
  return { ok: true, message: `Guardado en ${r.funciones === 1 ? "1 función" : `${r.funciones} funciones`}.${extra}` };
}

export async function deletePerformance(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_performance", { target_performance_id: String(f.get("perf")) });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: "Función eliminada." };
}

/** Cancelar una función con motivo (0091): no se vende más, los apartados se cancelan y a quien
 *  pagó con cuenta se le avisa del reembolso. Quienes compraron en taquilla se listan para llamarles. */
export async function cancelPerformance(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("funcion_cancelar", { p_performance: String(f.get("perf")), p_motivo: motivoDe(f) ?? "" });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  const r = data as { apartados_cancelados: number; pagadas: number };
  return { ok: true, message: `Función cancelada. ${r.apartados_cancelados} apartados cancelados; ${r.pagadas} ${r.pagadas === 1 ? "orden pagada" : "órdenes pagadas"} por reembolsar (abajo, la lista para contactarles).` };
}

/** Obra en venta (switch general que usa la 1.0). ventas.operar; la base exige que esté publicada. */
export async function setProductionOnSale(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const on_sale = String(f.get("on_sale")) === "true";
  const supabase = await createClient();
  const { error, count } = await supabase.from("productions").update({ on_sale }, { count: "exact" }).eq("id", pid);
  if (error) return { ok: false, message: error.message };
  if (!count) return { ok: false, message: "No tienes permiso para cambiar la venta de esta obra." };
  refresh(pid);
  return { ok: true, message: on_sale ? "La obra está en venta." : "La obra ya no está en venta." };
}

// ──────── Descuentos (descuentos.gestionar) ────────

export async function saveDiscount(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const num = (k: string) => {
    const v = String(f.get(k) ?? "").trim();
    return v ? Number(v) : null;
  };
  const hasta = String(f.get("hasta") ?? "");
  const desde = String(f.get("desde") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_discount_code", {
    target_id: String(f.get("id") ?? "") || null,
    target_production_id: pid,
    target_codigo: String(f.get("codigo") ?? ""),
    target_percent: num("percent"),
    target_valid_from: desde ? localMxToIso(desde) : null,
    target_valid_until: hasta ? localMxToIso(hasta) : null,
    target_max_uses_total: num("max_total"),
    target_max_tickets_per_order: num("max_orden"),
    target_is_active: f.get("activo") === "on",
    target_category_ids: f.getAll("zona").map(String),
    target_performance_ids: f.getAll("funcion").map(String),
  });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: "Código guardado." };
}

/** 0118: promo automática (sin código) para funciones y zonas elegidas. */
export async function savePromo(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const desde = String(f.get("desde") ?? "");
  const hasta = String(f.get("hasta") ?? "");
  const percent = Number(String(f.get("percent") ?? "").trim());
  if (!Number.isFinite(percent)) return { ok: false, message: "Revisa el porcentaje." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_promo", {
    target_id: String(f.get("id") ?? "") || null,
    pid,
    p_nombre: String(f.get("nombre") ?? ""),
    p_percent: percent,
    p_desde: desde ? localMxToIso(desde) : null,
    p_hasta: hasta ? localMxToIso(hasta) : null,
    p_activa: f.get("activo") === "on",
    p_funciones: f.getAll("funcion").map(String),
    p_zonas: f.getAll("zona").map(String),
  });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: "Promo guardada. Ya se aplica sola en la compra y en taquilla." };
}

export async function deletePromo(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_promo", { target_id: String(f.get("id")) });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: "Promo borrada. Los boletos ya vendidos conservan su precio." };
}

export async function deleteDiscount(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_delete_discount_code", { target_id: String(f.get("id")) });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: "Código eliminado (si ya se usó, solo se desactiva)." };
}

// ──────── Entrada general (0055) ────────

export async function saveGeneralZone(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const zid = String(f.get("zid") ?? "");
  const nombre = String(f.get("nombre") ?? "").trim();
  const cupo = Number(f.get("cupo"));
  if (!nombre) return { ok: false, message: "Escribe el nombre de la zona." };
  if (!Number.isInteger(cupo) || cupo < 1) return { ok: false, message: "El cupo debe ser un número entero mayor a 0." };
  const row = { nombre, cupo, descripcion: String(f.get("descripcion") ?? "").trim() || null, is_active: f.has("activa") ? f.getAll("activa").includes("on") : true };
  const supabase = await createClient();
  const { error, count } = zid
    ? await supabase.from("price_categories").update(row, { count: "exact" }).eq("id", zid).eq("production_id", pid)
    : await supabase.from("price_categories").insert({ ...row, production_id: pid }, { count: "exact" });
  if (error) return { ok: false, message: error.code === "23505" ? "Ya hay una zona con ese nombre." : mensajeError(error) };
  if (!count) return { ok: false, message: "No se guardó: revisa tus permisos o que la zona sea de este tipo." };
  refresh(pid);
  return { ok: true, message: zid ? "Zona guardada." : "Zona creada. Ponle precio en cada función." };
}

export type GeneralSaleResult = SaleResult;

/** Venta de entrada general en taquilla (aprobada al momento). */
export async function boxOfficeGeneralSale(input: { pid: string; performanceId: string; zoneId: string; cantidad: number; nombre: string; telefono: string; vendedor: string } & Extras): Promise<GeneralSaleResult> {
  if (!input.nombre.trim() || !input.telefono.trim()) return { ok: false, message: "Escribe nombre y teléfono del comprador." };
  const falta = revisaExtras(input);
  if (falta) return { ok: false, message: falta };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_create_general_order", {
    target_performance_id: input.performanceId,
    target_buyer_nombre: input.nombre.trim(),
    target_buyer_telefono: input.telefono.trim(),
    target_zone_id: input.zoneId,
    target_cantidad: input.cantidad,
    target_seller_codigo: input.vendedor.trim() || null,
  });
  if (error) return { ok: false, message: error.message };
  const r = data as { order_id?: string; order_code: string; total: number; tickets: { seat_label: string; qr_token: string }[] };
  const ex = await aplicaExtras(r.order_id, input);
  const tickets = await Promise.all(
    (r.tickets ?? []).map(async (t) => ({ seat: t.seat_label, qr: await QRCode.toDataURL(t.qr_token, { margin: 1, width: 240 }) })),
  );
  refresh(input.pid);
  return { ok: true, orderCode: r.order_code, total: ex.total ?? Number(r.total), tickets, aviso: ex.aviso, cuenta: ex.cuenta };
}

// ──────── Mapa de asientos (0062) ────────
// La base revisa el permiso funciones.gestionar y que no se toquen asientos vendidos.

/** Zona con asiento (sin cupo), con su color para el mapa. */
export async function saveSeatZone(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const zid = String(f.get("zid") ?? "");
  const nombre = String(f.get("nombre") ?? "").trim();
  const color = String(f.get("color") ?? "").trim();
  if (!nombre) return { ok: false, message: "Escribe el nombre de la zona." };
  if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) return { ok: false, message: "Color no válido." };
  const row = { nombre, color: color || null, descripcion: String(f.get("descripcion") ?? "").trim() || null };
  const supabase = await createClient();
  const { error, count } = zid
    ? await supabase.from("price_categories").update(row, { count: "exact" }).eq("id", zid).eq("production_id", pid).is("cupo", null)
    : await supabase.from("price_categories").insert({ ...row, production_id: pid }, { count: "exact" });
  if (error) return { ok: false, message: error.code === "23505" ? "Ya hay una zona con ese nombre." : mensajeError(error) };
  if (!count) return { ok: false, message: "No se guardó: revisa tus permisos o que la zona sea de este tipo." };
  refresh(pid);
  return { ok: true, message: zid ? "Zona guardada." : "Zona creada. Úsala en el mapa y ponle precio en cada función." };
}

export type SeatMapResult = { ok: boolean; message: string };

const asientos = (n: unknown) => `${n} ${Number(n) === 1 ? "asiento" : "asientos"}`;

export async function generateSeatMap(pid: string, lista: { fila: string; numero: number; lado: string; etiqueta: string; zona: string }[]): Promise<SeatMapResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seat_map_generate", { pid, lista });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  return { ok: true, message: `Mapa guardado: ${asientos((data as { asientos: number }).asientos)}.` };
}

export async function updateSeats(pid: string, ids: string[], accion: "quitar" | "poner" | "zona", zona?: string): Promise<SeatMapResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seat_map_update", { pid, ids, accion, zona: zona || null });
  if (error) return { ok: false, message: error.message };
  refresh(pid);
  const n = asientos((data as { asientos: number }).asientos);
  return { ok: true, message: accion === "quitar" ? `Quitaste ${n}.` : accion === "poner" ? `Volviste a poner ${n}.` : `Cambiaste de zona ${n}.` };
}

export async function copySeatMap(_p: TicketState, f: FormData): Promise<TicketState> {
  const destino = String(f.get("pid"));
  const origen = String(f.get("origen") ?? "");
  if (!origen) return { ok: false, message: "Elige la obra de donde copiar." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("seat_map_copy", { origen, destino });
  if (error) return { ok: false, message: error.message };
  refresh(destino);
  return { ok: true, message: `Mapa copiado: ${asientos((data as { asientos: number }).asientos)}. Revisa las zonas y sus precios.` };
}

// ──────── Teatros guardados (0112) ────────

/** Guarda el mapa de esta obra como teatro (con nombre) para usarlo en otras obras. */
export async function saveTeatro(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const nombre = String(f.get("nombre") ?? "").trim();
  if (nombre.length < 2) return { ok: false, message: "Escribe el nombre del teatro." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("teatro_guardar", { pid, p_nombre: nombre });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: `Guardado como “${nombre}”. Ya lo puedes usar en otras obras.` };
}

/** Usa un teatro guardado como mapa de esta obra. */
export async function usarTeatro(_p: TicketState, f: FormData): Promise<TicketState> {
  const destino = String(f.get("pid"));
  const tid = String(f.get("teatro") ?? "");
  if (!tid) return { ok: false, message: "Elige un teatro." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("teatro_usar", { tid, destino });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(destino);
  return { ok: true, message: `Mapa listo: ${asientos((data as { asientos: number }).asientos)}. Revisa las zonas y sus precios.` };
}

export async function deleteTeatro(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { error } = await supabase.rpc("teatro_borrar", { tid: String(f.get("teatro") ?? "") });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: "Teatro borrado." };
}

// ──────── Mapa libre (0113) ────────

type AsientoDiseno = { fila: string; numero: number; etiqueta: string; x: number; y: number; zona: string | null; seccion: string };

/** Guarda el mapa diseñado en la página: el diseño y sus asientos. Sin zona elegida, van a la zona "General". */
export async function disenarMapa(pid: string, diseno: unknown, lista: AsientoDiseno[]): Promise<SeatMapResult> {
  const supabase = await createClient();
  let general: string | null = null;
  if (lista.some((a) => !a.zona)) {
    const { data: z } = await supabase.from("price_categories").select("id").eq("production_id", pid).eq("nombre", "General").is("cupo", null).maybeSingle();
    general = (z?.id as string | undefined) ?? null;
    if (!general) {
      const { data: nueva, error } = await supabase.from("price_categories").insert({ production_id: pid, nombre: "General", color: "#a48bff" }).select("id").single();
      if (error) return { ok: false, message: mensajeError(error) };
      general = nueva.id as string;
    }
  }
  const { data, error } = await supabase.rpc("seat_map_disenar", {
    pid, p_diseno: diseno,
    lista: lista.map((a) => ({ fila: a.fila, numero: a.numero, etiqueta: a.etiqueta, x: a.x, y: a.y, seccion: a.seccion, lado: "central", zona: a.zona ?? general })),
  });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: `Mapa guardado: ${asientos((data as { asientos: number }).asientos)}. Ahora acomoda las zonas y ponles precio en cada función.` };
}

// ════════ 0117: zonas — orden, precio para todas las funciones y borrar ════════

export async function moverZona(pid: string, zid: string, arriba: boolean): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("zona_mover", { zid, arriba });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: "" };
}

/** Precio de la zona en todas las funciones que aún no pasan. Con `tambienPropias`, también las que tenían un precio
 *  propio (2026-10-26: en Showman, Orquesta y Preferente tenían precio propio y "no se guardaba" el nuevo). */
export async function precioZona(pid: string, zid: string, precio: number, tambienPropias = false): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  if (tambienPropias) {
    const { data: fs } = await supabase.from("performances").select("id").eq("production_id", pid).is("cancelada_at", null).gt("starts_at", new Date().toISOString());
    const ids = ((fs ?? []) as { id: string }[]).map((x) => x.id);
    if (ids.length) {
      const { error: e } = await supabase.from("performance_price_categories").update({ propio: false }).eq("price_category_id", zid).in("performance_id", ids);
      if (e) return { ok: false, message: mensajeError(e) };
    }
  }
  const { data, error } = await supabase.rpc("zona_precio", { zid, p_precio: precio });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  const n = Number(data ?? 0);
  // 0118: las funciones con precio propio no cambian; se dice cuántas.
  const { count: propias } = await supabase.from("performance_price_categories").select("performance_id, performances!inner(starts_at)", { count: "exact", head: true })
    .eq("price_category_id", zid).eq("propio", true).gt("performances.starts_at", new Date().toISOString());
  const nota = propias ? ` ${propias === 1 ? "1 función tiene" : `${propias} funciones tienen`} precio propio y no cambió.` : "";
  return { ok: true, message: (n ? `Precio ${formatMoney(precio)} puesto en ${n} ${n === 1 ? "función" : "funciones"}. Las funciones nuevas también lo toman.` : `Precio ${formatMoney(precio)} guardado. Las funciones nuevas lo toman.`) + nota };
}

export async function borrarZona(pid: string, zid: string, destino: string | null): Promise<{ ok: boolean; message: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("zona_borrar", { zid, destino });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  const n = Number(data ?? 0);
  return { ok: true, message: n ? `Zona borrada; sus ${n} asientos pasaron a la otra zona.` : "Zona borrada." };
}

// ──────── Beneficios por zona (0122) ────────
// La base revisa funciones.gestionar en esta obra y que las zonas sean de la obra.

export async function guardarBeneficio(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const id = String(f.get("id") ?? "");
  const tipo = String(f.get("tipo") ?? "otro");
  const nombre = String(f.get("nombre") ?? "").trim();
  if (nombre.length < 2) return { ok: false, message: "Escribe el nombre del beneficio." };
  if (!["experiencia", "acceso", "souvenir", "atencion", "otro"].includes(tipo)) return { ok: false, message: "Tipo no válido." };
  const num = (k: string) => { const v = String(f.get(k) ?? "").trim(); return v ? Number(v) : null; };
  const minutos = tipo === "acceso" ? num("minutos_antes") : null;
  const cupo = num("cupo");
  if (minutos != null && (!Number.isInteger(minutos) || minutos < 1 || minutos > 240)) return { ok: false, message: "Los minutos deben ser de 1 a 240." };
  if (cupo != null && (!Number.isInteger(cupo) || cupo < 1)) return { ok: false, message: "El cupo debe ser un número entero mayor a 0 (o vacío)." };
  const funciones = f.get("cuando") === "algunas" ? f.getAll("funciones").map(String) : [];
  if (f.get("cuando") === "algunas" && !funciones.length) return { ok: false, message: "Marca al menos una función (o elige \"Todas\")." };
  // 0125: cuándo se entrega (y los días, si el momento los pide).
  const m = String(f.get("entrega") ?? "");
  const entrega = esMomentoEntrega(m) ? m : momentoPorOmision(tipo as TipoBeneficio);
  const reglaDias = MOMENTOS_ENTREGA[entrega].dias;
  const dias = reglaDias ? num("entrega_dias") ?? 1 : null;
  if (reglaDias && dias != null && (!Number.isInteger(dias) || dias < 1 || dias > reglaDias.max)) return { ok: false, message: `Los días deben ser de 1 a ${reglaDias.max}.` };
  const row = {
    tipo, nombre, detalle: String(f.get("detalle") ?? "").trim() || null, minutos_antes: minutos, cupo,
    funciones: funciones.length ? funciones : null, entrega, entrega_dias: dias, por_compra: f.get("por_compra") === "1", activo: f.has("activo") ? f.get("activo") === "on" : true, updated_at: new Date().toISOString(),
  };
  const supabase = await createClient();
  let bid = id;
  if (id) {
    const { error, count } = await supabase.from("zona_beneficios").update(row, { count: "exact" }).eq("id", id).eq("production_id", pid);
    if (error) return { ok: false, message: mensajeError(error) };
    if (!count) return { ok: false, message: "No se guardó: revisa tus permisos." };
  } else {
    const { data: ult } = await supabase.from("zona_beneficios").select("orden").eq("production_id", pid).order("orden", { ascending: false }).limit(1).maybeSingle();
    const { data, error } = await supabase.from("zona_beneficios").insert({ ...row, production_id: pid, orden: (ult?.orden ?? 0) + 1 }).select("id").single();
    if (error) return { ok: false, message: mensajeError(error) };
    bid = data.id as string;
  }
  if (f.get("con_zonas") === "1") {
    const zonas = f.getAll("zonas").map(String);
    const { error: e1 } = await supabase.from("zona_beneficio_zonas").delete().eq("beneficio_id", bid);
    if (e1) return { ok: false, message: mensajeError(e1) };
    if (zonas.length) {
      const { error: e2 } = await supabase.from("zona_beneficio_zonas").insert(zonas.map((z) => ({ beneficio_id: bid, price_category_id: z })));
      if (e2) return { ok: false, message: mensajeError(e2) };
    }
  }
  refresh(pid);
  return { ok: true, message: id ? "Beneficio guardado." : "Beneficio creado. Revisa en qué zonas aplica." };
}

export async function borrarBeneficio(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { error, count } = await supabase.from("zona_beneficios").delete({ count: "exact" }).eq("id", String(f.get("id"))).eq("production_id", pid);
  if (error) return { ok: false, message: mensajeError(error) };
  if (!count) return { ok: false, message: "No se borró: revisa tus permisos." };
  refresh(pid);
  return { ok: true, message: "Beneficio borrado." };
}

export async function moverBeneficio(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const supabase = await createClient();
  const { data } = await supabase.from("zona_beneficios").select("id, orden").eq("production_id", pid).order("orden").order("created_at");
  const xs = (data ?? []) as { id: string; orden: number }[];
  const i = xs.findIndex((x) => x.id === String(f.get("id")));
  const j = f.get("dir") === "arriba" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= xs.length) return null;
  [xs[i], xs[j]] = [xs[j], xs[i]];
  for (const [k, x] of xs.entries()) {
    const { error } = await supabase.from("zona_beneficios").update({ orden: k + 1 }).eq("id", x.id);
    if (error) return { ok: false, message: mensajeError(error) };
  }
  refresh(pid);
  return { ok: true, message: "Orden guardado." };
}

// ──────── Preventa privada (0123) ────────

export async function crearCodigoPreventa(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const nombre = String(f.get("nombre") ?? "").trim();
  const maxTxt = String(f.get("max_personas") ?? "").trim();
  const max = maxTxt ? Number(maxTxt) : null;
  if (max != null && (!Number.isInteger(max) || max < 1)) return { ok: false, message: "El máximo de personas debe ser un número entero (o vacío)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("preventa_codigo_crear", { pid, p_nombre: nombre, p_max: max });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: `Código ${(data as { codigo: string }).codigo} creado. Copia la liga y compártela.` };
}

export async function estadoCodigoPreventa(_p: TicketState, f: FormData): Promise<TicketState> {
  const pid = String(f.get("pid"));
  const activo = f.get("activo") === "1";
  const supabase = await createClient();
  const { error } = await supabase.rpc("preventa_codigo_estado", { p_id: String(f.get("id")), p_activo: activo });
  if (error) return { ok: false, message: mensajeError(error) };
  refresh(pid);
  return { ok: true, message: activo ? "Código activado." : "Código desactivado: ya no da acceso (tampoco a quien ya lo usó)." };
}

/** Tabla de ventas (2026-11-02): corregir el método de pago de una orden. Conserva su referencia. No cambia
 *  cortesías (esas tienen su propio botón). La base revisa el permiso (ventas.operar) y lo deja en la bitácora. */
export async function cambiarMetodoPago(pid: string, orderId: string, metodo: string, referencia: string | null): Promise<{ ok: boolean; message?: string }> {
  if (!esMetodo(metodo) || metodo === "cortesia") return { ok: false, message: "Método de pago no válido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("order_set_pago", { target_order_id: orderId, p_metodo: metodo, p_referencia: referencia });
  if (error) return { ok: false, message: mensajeError(error) };
  revalidatePath(`/panel/producciones/${pid}/boletos`, "layout");
  return { ok: true };
}
