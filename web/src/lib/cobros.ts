import type { Candidato, CobroPersona, CobroResumen } from "@/lib/cobros-rules";
import { createClient } from "@/lib/supabase/server";

// Lecturas de cobros extra (0202): pasan por las funciones de la base, que revisan mensualidades.gestionar.

const num = (x: unknown) => Number(x ?? 0);

export async function getCobros(pid: string): Promise<CobroResumen[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cobros_obra", { pid });
  if (error) console.error("cobros: lista", error.code);
  return ((data ?? []) as CobroResumen[]).map((c) => ({ ...c, monto: num(c.monto), cobrado: num(c.cobrado), por_cobrar: num(c.por_cobrar),
    total: num(c.total), pagaron: num(c.pagaron), por_confirmar: num(c.por_confirmar), vencidos: num(c.vencidos) }));
}

export async function getCobroPersonas(cobro: string): Promise<CobroPersona[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cobro_personas_lista", { p_cobro: cobro });
  if (error) console.error("cobros: personas", error.code);
  return ((data ?? []) as CobroPersona[]).map((p) => ({ ...p, monto: num(p.monto), pagado: num(p.pagado),
    pagos: (p.pagos ?? []).map((x) => ({ ...x, monto: num(x.monto) })), solicitud: p.solicitud ? { ...p.solicitud, monto: num(p.solicitud.monto) } : null }));
}

export async function getCandidatos(pid: string): Promise<Candidato[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cobro_candidatos", { pid });
  if (error) console.error("cobros: candidatos", error.code);
  return (data ?? []) as Candidato[];
}
