import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Canal, Incentivo, MetaSemana, OrdenVenta, Paquete, VentaConfig } from "@/lib/ventas-plan-rules";

// Datos del plan de ventas de una obra (0173). Si la base aún no tiene 0173, `falta` lo dice en vez de tronar.

export type FuncionTablero = { id: string; starts_at: string | null; capacidad: number; pagados: number; cortesias: number; apartados: number; bloqueados: number };
export type Tablero = {
  funciones: FuncionTablero[];
  dinero: { cobrado: number; cobrado_desde: number; por_cobrar: number; cobrado_hoy: number; sin_verificar: number; descuentos: number; descuentos_por_aprobar: number };
  comision_escuelas: number;
  diario: { fecha: string; lugares: number }[];
  canales: { id: string; nombre: string; meta: number | null; lugares: number; pagados: number }[];
  sin_canal: number;
  top_semana: { seller_id: string; nombre: string; lugares: number }[];
  apartados_vencidos: number;
  cortesias_usadas: number;
  cortesias_por_aprobar: number;
  config: VentaConfig | null;
  metas_semana: MetaSemana[];
};

const log = (que: string, pid: string, e: { code?: string; message: string }) => console.error(que, pid, e.code, e.message);

export const tableroVentas = cache(async (pid: string): Promise<{ t: Tablero | null; falta: boolean }> => {
  const { data, error } = await (await createClient()).rpc("ventas_tablero", { pid });
  if (error) { log("ventas_tablero", pid, error); return { t: null, falta: true }; }
  return { t: data as Tablero, falta: false };
});

export const ordenesVenta = cache(async (pid: string): Promise<{ ordenes: OrdenVenta[]; falta: boolean }> => {
  const supabase = await createClient();
  // Los apartados vencidos (si la obra tiene el vencimiento automático prendido) se cancelan antes de leer.
  await supabase.rpc("expire_due_orders", { pid });
  const { data, error } = await supabase.rpc("ventas_ordenes", { pid });
  if (error) { log("ventas_ordenes", pid, error); return { ordenes: [], falta: true }; }
  return { ordenes: (data as OrdenVenta[] | null) ?? [], falta: false };
});

export type VendedorAvance = {
  seller_id: string; nombre: string; codigo: string; activo: boolean; tipo: "elenco" | "equipo" | "externo";
  pagados: number; apartados: number; semana: number; meta: number | null;
  premios: { id: string; pagados: number; premio: string; canjeado: boolean }[];
};
export async function vendedoresAvance(pid: string): Promise<VendedorAvance[]> {
  const { data, error } = await (await createClient()).rpc("ventas_vendedores", { pid });
  if (error) { log("ventas_vendedores", pid, error); return []; }
  return (data as VendedorAvance[] | null) ?? [];
}

/** Configuración, canales, metas, paquetes, incentivos y plantillas de la obra (lo que se edita en Configuración). */
export const planVenta = cache(async (pid: string) => {
  const supabase = await createClient();
  const [cfg, canales, metas, paquetes, incentivos, plantillas] = await Promise.all([
    supabase.from("venta_config").select("*").eq("production_id", pid).maybeSingle(),
    supabase.from("venta_canales").select("id, nombre, meta, orden, activo").eq("production_id", pid).order("orden").order("nombre"),
    supabase.from("venta_metas_semana").select("fecha, meta, alerta").eq("production_id", pid).order("fecha"),
    supabase.from("venta_paquetes").select("*").eq("production_id", pid).order("orden").order("nombre"),
    supabase.from("venta_incentivos").select("id, pagados, premio, para, orden").eq("production_id", pid).order("pagados"),
    supabase.from("venta_plantillas").select("clave, texto").eq("production_id", pid),
  ]);
  if (cfg.error) log("venta_config", pid, cfg.error);
  return {
    falta: !!cfg.error,
    config: (cfg.data as VentaConfig | null) ?? null,
    canales: (canales.data ?? []) as Canal[],
    metas: (metas.data ?? []) as MetaSemana[],
    paquetes: (paquetes.data ?? []) as Paquete[],
    incentivos: (incentivos.data ?? []) as Incentivo[],
    plantillas: Object.fromEntries(((plantillas.data ?? []) as { clave: string; texto: string }[]).map((p) => [p.clave, p.texto])) as Record<string, string>,
  };
});

export type Institucion = {
  id: string; nombre: string; tipo: string; zona: string | null; contacto: string | null; telefono: string | null; responsable: string | null;
  estado: string; proxima_accion: string | null; proxima_fecha: string | null; lugares_comprometidos: number | null; performance_id: string | null;
  paquete_id: string | null; comision_por_lugar: number | null; notas: string | null; updated_at: string;
};
export async function instituciones(pid: string): Promise<{ lista: Institucion[]; pagos: { id: string; institucion_id: string; monto: number; nota: string | null; pagado_at: string }[] }> {
  const supabase = await createClient();
  const [i, p] = await Promise.all([
    supabase.from("instituciones").select("*").eq("production_id", pid).order("nombre"),
    supabase.from("institucion_comision_pagos").select("id, institucion_id, monto, nota, pagado_at, instituciones!inner(production_id)").eq("instituciones.production_id", pid).order("pagado_at", { ascending: false }),
  ]);
  if (i.error) log("instituciones", pid, i.error);
  return { lista: (i.data ?? []) as Institucion[], pagos: ((p.data ?? []) as unknown as { id: string; institucion_id: string; monto: number; nota: string | null; pagado_at: string }[]) };
}

export type SolicitudCortesia = {
  id: string; performance_id: string | null; para: string; motivo: string; pidio: string | null; lugares: number; estado: "pendiente" | "aprobada" | "rechazada" | "entregada";
  nota: string | null; aprobada_por: string | null; aprobada_at: string | null; order_id: string | null; created_at: string;
};
export async function cortesiasSolicitudes(pid: string): Promise<SolicitudCortesia[]> {
  const { data, error } = await (await createClient()).from("cortesia_solicitudes").select("*").eq("production_id", pid).order("created_at", { ascending: false });
  if (error) log("cortesia_solicitudes", pid, error);
  return (data ?? []) as SolicitudCortesia[];
}

export type LugarEstado = {
  seat_id: string; etiqueta: string; fila: string; numero: number; seccion: string | null; lado: string | null; pos_x: number | null; pos_y: number | null;
  zona_id: string | null; estado: "libre" | "apartado" | "pagado" | "cortesia" | "bloqueado"; order_id: string | null; codigo: string | null; comprador: string | null; vendedor: string | null;
};
export async function lugaresFuncion(funcion: string): Promise<LugarEstado[]> {
  const { data, error } = await (await createClient()).rpc("lugares_funcion", { p_funcion: funcion });
  if (error) { log("lugares_funcion", funcion, error); return []; }
  return (data ?? []) as LugarEstado[];
}

export type Vip = { ticket_id: string; codigo: string; comprador: string; telefono: string; lugar: string; zona: string; entro: string | null };
export async function listaVip(funcion: string): Promise<Vip[]> {
  const { data, error } = await (await createClient()).rpc("acceso_vip", { p_funcion: funcion });
  if (error) { log("acceso_vip", funcion, error); return []; }
  return (data ?? []) as Vip[];
}

export async function contactosCobranza(pid: string, ordenes: string[]): Promise<Map<string, { at: string; medio: string; resultado: string; nota: string | null }[]>> {
  const out = new Map<string, { at: string; medio: string; resultado: string; nota: string | null }[]>();
  if (!ordenes.length) return out;
  const { data, error } = await (await createClient()).from("cobranza_contactos").select("order_id, at, medio, resultado, nota").in("order_id", ordenes.slice(0, 500)).order("at", { ascending: false });
  if (error) log("cobranza_contactos", pid, error);
  for (const c of (data ?? []) as { order_id: string; at: string; medio: string; resultado: string; nota: string | null }[]) {
    out.set(c.order_id, [...(out.get(c.order_id) ?? []), c]);
  }
  return out;
}
