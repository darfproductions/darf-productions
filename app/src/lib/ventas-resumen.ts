import { separarFunciones, totalFuncion, type FuncionProgreso } from "@/lib/ventas-progreso-rules";
import type { OrdenTabla } from "@/lib/ventas-tabla-rules";
import type { MiPago } from "@/lib/mis-honorarios-rules";
import { supabase } from "~/lib/supabase";
import { misPendientes, misPiezas, type MovNomina, type PagoEmpresa, type Pieza } from "~/lib/mis-pagos-rules";

// Resumen de ventas igual que la web (panel › obra › Boletos y panel › Ventas): production_sales_summary (0040),
// ventas_progreso (0172) y la tabla por zona (órdenes aprobadas y por aprobar con sus boletos activos).

export type Sumario = { ingresos: number; pendiente: number; vendidos: number; apartados: number; validados: number; ordenesPendientes: number; ordenes: number };
export type Zona = { id: string; nombre: string; color: string | null };

const num = (x: unknown) => Number(x ?? 0);

export async function sumarioObra(pid: string): Promise<Sumario | null> {
  const { data, error } = await supabase.rpc("production_sales_summary", { pid });
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  return { ingresos: num(d.ingresos), pendiente: num(d.pendiente), vendidos: num(d.vendidos), apartados: num(d.apartados), validados: num(d.validados), ordenesPendientes: num(d.ordenesPendientes), ordenes: num(d.ordenes) };
}

export async function progresoObra(pid: string): Promise<{ proximas: FuncionProgreso[]; pasadas: FuncionProgreso[] } | null> {
  const { data, error } = await supabase.rpc("ventas_progreso", { pid });
  if (error) return null;
  return separarFunciones((data as FuncionProgreso[] | null) ?? []);
}

/** Pagados, apartados y lo que queda de las funciones que vienen (para la gráfica del resumen general). */
export function sumaProximas(p: { proximas: FuncionProgreso[] } | null) {
  const s = { capacidad: 0, pagados: 0, apartados: 0, bloqueados: 0 };
  for (const f of p?.proximas ?? []) { const t = totalFuncion(f); s.capacidad += t.capacidad; s.pagados += t.pagados; s.apartados += t.apartados; s.bloqueados += t.bloqueados; }
  return s;
}

export async function tablaObra(pid: string): Promise<{ ordenes: OrdenTabla[]; zonas: Zona[] }> {
  const [perfs, zs] = await Promise.all([
    supabase.from("performances").select("id").eq("production_id", pid),
    supabase.from("price_categories").select("id, nombre, color, orden").eq("production_id", pid).order("orden").order("nombre"),
  ]);
  const ids = ((perfs.data ?? []) as { id: string }[]).map((p) => p.id);
  const zonas = ((zs.data ?? []) as Zona[]).map((z) => ({ id: z.id, nombre: z.nombre, color: z.color ?? null }));
  if (!ids.length) return { ordenes: [], zonas };
  type Fila = { id: string; order_code: string; performance_id: string; status: string; created_at: string; buyer_nombre: string; buyer_telefono: string;
    total: number | string; metodo_pago: string | null; referencia: string | null; sellers: { nombre: string } | null;
    tickets: { is_active: boolean; unit_price: number | string; price_category_id: string | null; seats: { price_category_id: string | null } | null }[] };
  const filas: Fila[] = [];
  for (let a = 0; ; a += 1000) {
    const { data, error } = await supabase.from("orders")
      .select("id, order_code, performance_id, status, created_at, buyer_nombre, buyer_telefono, total, metodo_pago, referencia, sellers(nombre), tickets(is_active, unit_price, price_category_id, seats(price_category_id))")
      .in("performance_id", ids).in("status", ["aprobado", "pendiente"]).order("created_at").order("id").range(a, a + 999);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as unknown as Fila[]));
    if (!data || data.length < 1000) break;
  }
  return {
    zonas,
    ordenes: filas.map((o) => ({
      id: o.id, order_code: o.order_code, performance_id: o.performance_id, status: o.status, created_at: o.created_at,
      buyer_nombre: o.buyer_nombre, buyer_telefono: o.buyer_telefono, total: Number(o.total), metodo_pago: o.metodo_pago, referencia: o.referencia,
      vendedor: o.sellers?.nombre ?? null,
      boletos: o.tickets.filter((t) => t.is_active).map((t) => ({ zona_id: t.seats?.price_category_id ?? t.price_category_id, precio: Number(t.unit_price) })),
    })),
  };
}

// ── Pagos: lo mío y lo de DARF ────────────────────────────────────────────────────────────────────────────────────
// Mis pagos: solo mis filas (las cabezas pueden leer las de todos), partidas por obra, Casa DARF y DARF (mis-pagos-rules).

type FilaHon = Omit<MiPago, "tipo" | "id" | "titulo"> & { periodo?: string; cierre_id?: string; titulo?: string | null };

export async function misPagos(uid: string): Promise<{ piezas: Pieza[]; pendiente: number; porConfirmar: number }> {
  const { data: ids } = await supabase.rpc("mis_personas");
  const mias = ((ids ?? []) as (string | { mis_personas: string })[]).map((x) => (typeof x === "string" ? x : x.mis_personas));
  const sinNadie = ["00000000-0000-0000-0000-000000000000"];
  const [m, c, ob, e] = await Promise.all([
    supabase.from("hon_mes_personas").select("*").in("person_id", mias.length ? mias : sinNadie),
    supabase.from("hon_cierre_personas").select("*").in("person_id", mias.length ? mias : sinNadie),
    supabase.rpc("mis_honorarios_obras"),
    supabase.from("empleados").select("id, empresa").eq("user_id", uid),
  ]);
  const extra = (x: FilaHon) => ({ metodo: x.metodo ?? null, recibido_at: x.recibido_at ?? null, no_llego_at: x.no_llego_at ?? null, no_llego_nota: x.no_llego_nota ?? null, partes: x.partes ?? [] });
  const hon: MiPago[] = [
    ...((m.data ?? []) as FilaHon[]).map((x) => ({ ...x, ...extra(x), tipo: "mes" as const, id: x.periodo!, titulo: x.periodo! })),
    ...((c.data ?? []) as FilaHon[]).map((x) => ({ ...x, ...extra(x), tipo: "cierre" as const, id: x.cierre_id!, titulo: x.titulo ?? "Cierre de temporada" })),
  ];
  const obras = new Map(((ob.data ?? []) as { clave: string; production_id: string; nombre: string }[]).map((o) => [o.clave, o]));
  const emps = (e.data ?? []) as { id: string; empresa: string }[];
  const empresa = new Map(emps.map((x) => [x.id, x.empresa]));
  const movs = emps.length
    ? (((await supabase.from("empleado_movimientos").select("empleado_id, monto, pagado, fecha, recibido_at").in("empleado_id", emps.map((x) => x.id))).data ?? []) as (MovNomina & { empleado_id: string })[])
      .map((x) => ({ ...x, empresa: empresa.get(x.empleado_id) ?? null }))
    : [];
  return { piezas: misPiezas(hon, obras, movs), ...misPendientes(hon, movs) };
}

/** Lo que ha pagado DARF: honorarios (meses y cierres) y nómina, cada fila con su persona.
 *  Solo si la base te deja verlo (cabezas de honorarios o de nómina, igual que bandeja_pagos). */
export async function pagosDarf(ve: { honorarios: boolean; nomina: boolean }): Promise<{ filas: PagoEmpresa[]; pendiente: number }> {
  type H = { nombre: string | null; pago: number | string; pagado_at: string | null };
  type N = { empleado_id: string; monto: number | string; pagado: boolean; fecha: string };
  const [m, c, mov, emp] = await Promise.all([
    ve.honorarios ? supabase.from("hon_mes_personas").select("nombre, pago, pagado_at") : Promise.resolve({ data: [] }),
    ve.honorarios ? supabase.from("hon_cierre_personas").select("nombre, pago, pagado_at") : Promise.resolve({ data: [] }),
    ve.nomina ? supabase.from("empleado_movimientos").select("empleado_id, monto, pagado, fecha") : Promise.resolve({ data: [] }),
    ve.nomina ? supabase.from("empleados").select("id, empresa, puesto, profiles(nombre)") : Promise.resolve({ data: [] }),
  ]);
  const empleados = (emp.data ?? []) as unknown as { id: string; empresa: string; puesto: string; profiles: { nombre: string | null } | null }[];
  const nombres = new Map(empleados.map((x) => [x.id, x.profiles?.nombre || x.puesto]));
  const porId = new Map(empleados.map((x) => [x.id, x]));
  let pendiente = 0;
  const filas: PagoEmpresa[] = [];
  for (const h of [...((m.data ?? []) as H[]), ...((c.data ?? []) as H[])]) {
    if (!h.pagado_at) { pendiente += num(h.pago); continue; }
    filas.push({ nombre: h.nombre ?? "Sin nombre", concepto: "honorarios", monto: h.pago, fecha: h.pagado_at });
  }
  for (const n of (mov.data ?? []) as N[]) {
    if (!n.pagado) { pendiente += num(n.monto); continue; }
    filas.push({ nombre: nombres.get(n.empleado_id) ?? "Sin nombre", concepto: "nomina", empresa: porId.get(n.empleado_id)?.empresa ?? null, monto: n.monto, fecha: n.fecha });
  }
  return { filas, pendiente };
}
