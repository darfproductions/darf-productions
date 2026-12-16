import { separarFunciones, totalFuncion, type FuncionProgreso } from "@/lib/ventas-progreso-rules";
import type { OrdenTabla } from "@/lib/ventas-tabla-rules";
import { supabase } from "~/lib/supabase";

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

// ── Pagos: lo mío y lo de la empresa ──────────────────────────────────────────────────────────────────────────────
type Hon = { pago: number | string | null; pagado_at: string | null; recibido_at?: string | null; person_id?: string };
type Mov = { monto: number | string; pagado: boolean; fecha: string; recibido_at?: string | null };

export type Totales = { pagado: number; pendiente: number; porConfirmar: number };
const anio = () => String(new Date().getFullYear());

function totHon(filas: Hon[]): Totales {
  const t = { pagado: 0, pendiente: 0, porConfirmar: 0 };
  for (const f of filas) {
    const m = num(f.pago);
    if (!f.pagado_at) t.pendiente += m;
    else if (f.pagado_at.startsWith(anio())) { t.pagado += m; if (!f.recibido_at) t.porConfirmar += m; }
  }
  return t;
}
function totMov(filas: Mov[]): Totales {
  const t = { pagado: 0, pendiente: 0, porConfirmar: 0 };
  for (const f of filas) {
    const m = num(f.monto);
    if (!f.pagado) t.pendiente += m;
    else if (f.fecha.startsWith(anio())) { t.pagado += m; if (!f.recibido_at) t.porConfirmar += m; }
  }
  return t;
}

/** Mis honorarios y mi nómina de este año (solo mis filas: las cabezas pueden leer las de todos). */
export async function misPagos(uid: string): Promise<{ honorarios: Totales | null; nomina: Totales | null }> {
  const { data: ids } = await supabase.rpc("mis_personas");
  const mias = ((ids ?? []) as (string | { mis_personas: string })[]).map((x) => (typeof x === "string" ? x : x.mis_personas));
  const [m, c, e] = await Promise.all([
    mias.length ? supabase.from("hon_mes_personas").select("pago, pagado_at, recibido_at").in("person_id", mias) : Promise.resolve({ data: [] }),
    mias.length ? supabase.from("hon_cierre_personas").select("pago, pagado_at, recibido_at").in("person_id", mias) : Promise.resolve({ data: [] }),
    supabase.from("empleados").select("id").eq("user_id", uid),
  ]);
  const hon = [...((m.data ?? []) as Hon[]), ...((c.data ?? []) as Hon[])];
  const emp = ((e.data ?? []) as { id: string }[]).map((x) => x.id);
  const mov = emp.length ? ((await supabase.from("empleado_movimientos").select("monto, pagado, fecha, recibido_at").in("empleado_id", emp)).data ?? []) as Mov[] : [];
  return { honorarios: hon.length ? totHon(hon) : null, nomina: mov.length ? totMov(mov) : null };
}

/** Lo que paga la empresa este año (solo si la base te deja verlo: cabezas de honorarios o de nómina). */
export async function pagosEmpresa(ve: { honorarios: boolean; nomina: boolean }): Promise<{ honorarios: Totales | null; nomina: Totales | null }> {
  const [m, c, mov] = await Promise.all([
    ve.honorarios ? supabase.from("hon_mes_personas").select("pago, pagado_at, recibido_at") : Promise.resolve({ data: null }),
    ve.honorarios ? supabase.from("hon_cierre_personas").select("pago, pagado_at, recibido_at") : Promise.resolve({ data: null }),
    ve.nomina ? supabase.from("empleado_movimientos").select("monto, pagado, fecha, recibido_at") : Promise.resolve({ data: null }),
  ]);
  return {
    honorarios: ve.honorarios ? totHon([...((m.data ?? []) as Hon[]), ...((c.data ?? []) as Hon[])]) : null,
    nomina: ve.nomina ? totMov((mov.data ?? []) as Mov[]) : null,
  };
}
