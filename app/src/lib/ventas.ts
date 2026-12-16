import { compressImage } from "@/lib/image-compress";
import { nombresCortos, type OrdenVenta, type VentaConfig } from "@/lib/ventas-plan-rules";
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
