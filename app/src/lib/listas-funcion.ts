import { ORDEN_ESTADO, type EstadoEntrega, type MomentoEntrega, type TipoBeneficio } from "@/lib/beneficios-rules";
import { funcionesProximas } from "@/lib/ventas-plan-rules";
import { supabase } from "~/lib/supabase";

// Lista VIP (0173) y entregas de beneficios (0125) de una función, para la puerta en el teléfono. Las mismas
// funciones de la base que usan las páginas boletos/vip y boletos/beneficios/entregas de la web.

export type FuncionLista = { id: string; starts_at: string | null };

/** Nombre de la obra y sus funciones no canceladas; elige la próxima (o la última si ya pasaron todas). */
export async function leerFunciones(pid: string) {
  const [p, f] = await Promise.all([
    supabase.from("productions").select("nombre").eq("id", pid).maybeSingle(),
    supabase.from("performances").select("id, starts_at").eq("production_id", pid).is("cancelada_at", null).order("starts_at", { nullsFirst: false }),
  ]);
  const todas = (f.data ?? []) as FuncionLista[];
  const proximas = funcionesProximas(todas);
  const lista = proximas.length ? proximas : todas;
  return { obra: (p.data as { nombre: string } | null)?.nombre ?? "Obra", funciones: lista, inicial: lista[0]?.id ?? "" };
}

export type PersonaVip = { codigo: string; comprador: string; telefono: string; zona: string; lugares: string[]; entraron: number };

export async function leerVip(funcion: string): Promise<PersonaVip[]> {
  const { data, error } = await supabase.rpc("acceso_vip", { p_funcion: funcion });
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as { codigo: string; comprador: string; telefono: string; lugar: string; zona: string; entro: string | null }[];
  const m = new Map<string, PersonaVip>();
  for (const v of filas) {
    const p = m.get(v.codigo) ?? { codigo: v.codigo, comprador: v.comprador, telefono: v.telefono, zona: v.zona, lugares: [], entraron: 0 };
    p.lugares.push(v.lugar);
    if (v.entro) p.entraron += 1;
    m.set(v.codigo, p);
  }
  return [...m.values()].sort((a, b) => a.comprador.localeCompare(b.comprador, "es"));
}

export type Entrega = {
  ticket_id: string; order_code: string; comprador: string; telefono: string; lugar: string; zona: string;
  beneficio_id: string; beneficio: string; tipo: TipoBeneficio; entrega: MomentoEntrega; entrega_dias: number | null;
  desde: string; limite: string; estado: EstadoEntrega; entregado_at: string | null; entregado_por: string | null; nota: string | null;
};

export async function leerEntregas(funcion: string): Promise<Entrega[]> {
  const { data, error } = await supabase.rpc("beneficios_entregas", { p_performance: funcion });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Entrega[]).sort((a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || a.limite.localeCompare(b.limite));
}

export const marcarEntrega = (ticket: string, beneficio: string, entregado: boolean, nota: string | null) =>
  supabase.rpc("beneficio_entregar_boleto", { p_ticket: ticket, p_beneficio: beneficio, p_entregado: entregado, p_nota: nota });

export const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
