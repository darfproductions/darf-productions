import { compressImage } from "@/lib/image-compress";
import { fechaCorta, hoyMx, type OrdenVenta, type VentaConfig } from "@/lib/ventas-plan-rules";
import { supabase } from "~/lib/supabase";

// Ventas de una obra en la app (fase 6b): las mismas funciones de la base que usa la web (0173):
// ventas_ordenes, ventas_tablero y expire_due_orders. La base revisa los permisos de cada acción.

export type FuncionTablero = { id: string; starts_at: string | null; capacidad: number; pagados: number; cortesias: number; apartados: number; bloqueados: number };
export type Tablero = {
  funciones: FuncionTablero[];
  dinero: { cobrado: number; por_cobrar: number; cobrado_hoy: number; sin_verificar: number };
  diario: { fecha: string; lugares: number }[];
  config: VentaConfig | null;
};

export type DatosVentas = {
  obra: string;
  ordenes: OrdenVenta[];
  tablero: Tablero | null;
  funciones: Map<string, string>;
  plantillas: Record<string, string>;
  comprobantes: Map<string, string>;
};

/** Igual que nombresCortos de la web, pero con la hora en 24 h ("16:00", o "18 dic 16:00" si hay varios días). */
export function nombresCortos(fs: { id: string; starts_at: string | null }[]): Map<string, string> {
  const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" }).format(new Date(iso));
  const dia = (iso: string | null) => (iso ? hoyMx(new Date(iso)) : "");
  const mismoDia = new Set(fs.map((f) => dia(f.starts_at))).size <= 1;
  return new Map(fs.map((f) => [f.id, f.starts_at ? (mismoDia ? hora(f.starts_at) : `${fechaCorta(dia(f.starts_at))} ${hora(f.starts_at)}`) : "Por anunciar"]));
}

export async function leerVentas(pid: string): Promise<DatosVentas> {
  await supabase.rpc("expire_due_orders", { pid });
  const [ord, tab, prod, funcs, plant] = await Promise.all([
    supabase.rpc("ventas_ordenes", { pid }),
    supabase.rpc("ventas_tablero", { pid }),
    supabase.from("productions").select("nombre").eq("id", pid).maybeSingle(),
    supabase.from("performances").select("id, starts_at").eq("production_id", pid).order("starts_at"),
    supabase.from("venta_plantillas").select("clave, texto").eq("production_id", pid),
  ]);
  if (ord.error) throw new Error(ord.error.message);
  const ordenes = (ord.data ?? []) as OrdenVenta[];

  // Comprobantes: solo los de órdenes por aprobar o pagos por verificar (ligas firmadas por una hora).
  const conComp = ordenes.filter((o) => o.comprobante && (o.estado === "apartado" || (o.estado === "pagado" && !o.verificado))).map((o) => o.id);
  const comprobantes = new Map<string, string>();
  if (conComp.length) {
    const { data } = await supabase.from("orders").select("id, comprobante_path").in("id", conComp);
    const rutas = ((data ?? []) as { id: string; comprobante_path: string | null }[]).filter((r) => r.comprobante_path);
    if (rutas.length) {
      const { data: firm } = await supabase.storage.from("comprobantes").createSignedUrls(rutas.map((r) => r.comprobante_path!), 3600);
      (firm ?? []).forEach((f, i) => { if (f.signedUrl) comprobantes.set(rutas[i].id, f.signedUrl); });
    }
  }

  return {
    obra: (prod.data as { nombre: string } | null)?.nombre ?? "Obra",
    ordenes,
    tablero: tab.error ? null : (tab.data as Tablero),
    funciones: nombresCortos((funcs.data ?? []) as { id: string; starts_at: string | null }[]),
    plantillas: Object.fromEntries(((plant.data ?? []) as { clave: string; texto: string }[]).map((p) => [p.clave, p.texto])),
    comprobantes,
  };
}

/** Pagos que alguien de finanzas tiene que confirmar en la cuenta (igual que la web en Dinero). */
export const porVerificar = (o: OrdenVenta) => o.estado === "pagado" && !o.verificado && o.total > 0 && !["efectivo", "cortesia"].includes(o.metodo ?? "");

/** Lugares ocupados (pagados + cortesías), la meta y lo de hoy, para la tarjeta de arriba. */
export function resumenMeta(t: Tablero | null, hoy: string) {
  if (!t) return null;
  const ocupados = t.funciones.reduce((s, f) => s + f.pagados + f.cortesias, 0);
  const capacidad = t.funciones.reduce((s, f) => s + f.capacidad, 0);
  const meta = t.config?.meta_lugares || capacidad || 0;
  const hoyN = t.diario.find((d) => d.fecha === hoy)?.lugares ?? 0;
  return { ocupados, meta, hoy: hoyN, pct: meta ? Math.min(100, Math.round((ocupados / meta) * 100)) : 0 };
}

export const accionesVentas = {
  aprobar: (order: string, metodo: string | null, referencia: string | null) =>
    supabase.rpc("approve_order", { target_order_id: order, p_metodo: metodo, p_referencia: referencia }),
  /** Comprobante que sube el staff (el comprador lo manda por WhatsApp): foto (se comprime) o PDF, igual que la web. */
  comprobante: async (pid: string, order: string, file: File): Promise<{ error: { message: string } | null }> => {
    const pdf = file.type === "application/pdf";
    if (!pdf && !file.type.startsWith("image/")) return { error: { message: "Elige una foto o un PDF." } };
    if (pdf && file.size > 3 * 1024 * 1024) return { error: { message: "El PDF pesa más de 3 MB." } };
    const f = pdf ? file : (await compressImage(file, "comprobante")).file;
    const ext = pdf ? "pdf" : f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
    const path = `${pid}/${order}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("comprobantes").upload(path, f, { contentType: f.type });
    if (error) return { error: { message: "No se pudo subir el comprobante. Intenta de nuevo." } };
    return supabase.rpc("orden_comprobante", { p_order: order, p_path: path });
  },
  rechazar: (order: string, motivo: string | null) => supabase.rpc("reject_order", { target_order_id: order, p_motivo: motivo }),
  liberar: (order: string, motivo: string | null) =>
    supabase.rpc("admin_cancel_order", { target_order_id: order, p_motivo: `Liberado: ${motivo?.trim() || "no se recibió el pago a tiempo"}` }),
  limite: (order: string, fecha: string) => supabase.rpc("orden_datos_venta", { p_order: order, p: { limite_pago: fecha } }),
  verificar: (order: string, ok: boolean, cuenta: string | null) => supabase.rpc("orden_verificar_pago", { p_order: order, p_ok: ok, p_cuenta: cuenta }),
  contacto: async (order: string, medio: string, resultado: string, nota: string | null) => {
    const { data: u } = await supabase.auth.getUser();
    return supabase.from("cobranza_contactos").insert({ order_id: order, por: u.user?.id, medio, resultado, nota });
  },
};

// ──────── Menú de una orden (los tres puntos): todo lo que la web tiene en Ventas y órdenes ────────

export type Opcion = { id: string; nombre: string };
export type ListasOrden = { canales: Opcion[]; vendedores: Opcion[]; instituciones: Opcion[]; paquetes: Opcion[] };
export type BoletoOrden = { id: string; activo: boolean; lugar: string; zona: string; precio: number; entro: boolean; motivo: string | null };

/** Canales, vendedores, instituciones y paquetes de la obra (para "de dónde fue la venta"). */
export async function listasOrden(pid: string): Promise<ListasOrden> {
  const [can, ven, ins, paq] = await Promise.all([
    supabase.from("venta_canales").select("id, nombre, activo").eq("production_id", pid).order("orden").order("nombre"),
    supabase.rpc("ventas_vendedores", { pid }),
    supabase.from("instituciones").select("id, nombre").eq("production_id", pid).order("nombre"),
    supabase.from("venta_paquetes").select("id, nombre, activo").eq("production_id", pid).order("orden").order("nombre"),
  ]);
  type Fila = { id: string; nombre: string; activo?: boolean };
  return {
    canales: ((can.data ?? []) as Fila[]).filter((c) => c.activo !== false).map(({ id, nombre }) => ({ id, nombre })),
    vendedores: ((ven.data ?? []) as { seller_id: string; nombre: string; activo: boolean }[]).filter((v) => v.activo).map((v) => ({ id: v.seller_id, nombre: v.nombre })),
    instituciones: ((ins.data ?? []) as Fila[]).map(({ id, nombre }) => ({ id, nombre })),
    paquetes: ((paq.data ?? []) as Fila[]).filter((p) => p.activo !== false).map(({ id, nombre }) => ({ id, nombre })),
  };
}

/** Los boletos de una orden, con su lugar, zona y precio. */
export async function boletosOrden(order: string): Promise<BoletoOrden[]> {
  const { data, error } = await supabase.from("tickets")
    .select("id, is_active, unit_price, checked_in_at, cancel_motivo, seats(seat_label), price_categories(nombre)")
    .eq("order_id", order);
  if (error) throw new Error(error.message);
  type T = { id: string; is_active: boolean; unit_price: number | string; checked_in_at: string | null; cancel_motivo: string | null; seats: { seat_label: string } | null; price_categories: { nombre: string } | null };
  return ((data ?? []) as unknown as T[]).map((t) => ({
    id: t.id, activo: t.is_active, lugar: t.seats?.seat_label ?? "General", zona: t.price_categories?.nombre ?? "",
    precio: Number(t.unit_price), entro: !!t.checked_in_at, motivo: t.cancel_motivo,
  })).sort((a, b) => a.lugar.localeCompare(b.lugar, "es", { numeric: true }));
}

export const accionesOrden = {
  datos: (order: string, p: Record<string, string>) => supabase.rpc("orden_datos_venta", { p_order: order, p }),
  cortesia: (order: string, motivo: string) => supabase.rpc("order_cortesia", { target_order_id: order, p_motivo: motivo }),
  /** Aprobar como cortesía: se aprueba con método cortesía y luego se deja en $0 (igual que la web). */
  aprobarCortesia: async (order: string, motivo: string) => {
    const a = await supabase.rpc("approve_order", { target_order_id: order, p_metodo: "cortesia", p_referencia: null });
    if (a.error) return a;
    return supabase.rpc("order_cortesia", { target_order_id: order, p_motivo: motivo });
  },
  extender: (order: string, horas: number) => supabase.rpc("extend_order", { target_order_id: order, p_horas: horas }),
  cancelarOrden: (order: string, motivo: string | null) => supabase.rpc("admin_cancel_order", { target_order_id: order, p_motivo: motivo }),
  cancelarBoleto: (ticket: string, motivo: string | null) => supabase.rpc("admin_cancel_ticket", { target_ticket_id: ticket, p_motivo: motivo }),
  pago: (order: string, metodo: string, referencia: string | null) => supabase.rpc("order_set_pago", { target_order_id: order, p_metodo: metodo, p_referencia: referencia }),
  correo: (order: string, correo: string) => supabase.rpc("order_asignar_correo", { target_order_id: order, p_correo: correo }),
  codigo: (order: string, codigo: string) => supabase.rpc("order_aplicar_codigo", { target_order_id: order, p_codigo: codigo }),
  paquete: (order: string, paquete: string | null) => supabase.rpc("orden_aplicar_paquete", { p_order: order, p_paquete: paquete }),
  funcion: (order: string, funcion: string) => supabase.rpc("orden_cambiar_funcion", { p_order: order, p_funcion: funcion }),
  descuento: (order: string) => supabase.rpc("orden_aprobar_descuento", { p_order: order }),
  precio: (ticket: string, precio: number) => supabase.rpc("boleto_precio", { p_ticket: ticket, p_precio: precio }),
  /** Cambiar un lugar: se escribe la etiqueta del asiento nuevo como sale en el mapa (ej. F12). */
  asiento: async (pid: string, ticket: string, etiqueta: string): Promise<{ error: { message: string } | null }> => {
    const limpio = etiqueta.trim().toUpperCase().replace(/[\s-]+/g, "");
    if (!limpio) return { error: { message: "Escribe el lugar nuevo (como sale en el mapa, ej. F12)." } };
    const { data } = await supabase.from("seats").select("id, seat_label").eq("production_id", pid).eq("is_active", true).range(0, 4999);
    const seat = ((data ?? []) as { id: string; seat_label: string }[]).find((s) => s.seat_label.toUpperCase().replace(/[\s-]+/g, "") === limpio);
    if (!seat) return { error: { message: `No existe el lugar ${etiqueta.toUpperCase()} en esta obra.` } };
    return supabase.rpc("boleto_cambiar_asiento", { p_ticket: ticket, p_seat: seat.id });
  },
};
