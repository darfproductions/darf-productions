import { supabase } from "~/lib/supabase";

// Cobros extra (0202, Parte 1 sin tarjeta): vestuario, fotos, viaje… Los crea quien tiene mensualidades.gestionar;
// la lista de personas se fija al crearlo. Sin recargo. La base revisa cada permiso; la app solo esconde.
// Mientras la migración no esté aplicada, las lecturas regresan vacío y la app se ve como antes.

export type MetodoCobro = "efectivo" | "transferencia";
export type EstadoCobro = "pendiente" | "por_confirmar" | "pagado" | "perdonado" | "vencido";

export type Cobro = {
  id: string; concepto: string; descripcion: string | null; monto: number; fecha_limite: string | null;
  audiencia: "todos" | "equipos" | "personas"; roles: string[] | null; metodos: MetodoCobro[]; created_at: string;
  cancelado_at: string | null; total: number; pagaron: number; por_confirmar: number; vencidos: number; cobrado: number; por_cobrar: number;
};
export type Solicitud = { id: string; monto: number | null; metodo: string | null; fecha_pago: string | null; archivo_path: string | null; nota: string | null; created_at: string };
export type PersonaCobro = {
  id: string; user_id: string | null; person_id: string | null; sin_cuenta: boolean; nombre: string; monto: number; pagado: number;
  estado: EstadoCobro; perdonado_at: string | null; solicitud: Solicitud | null; pagos: { id: string; folio: string | null; monto: number; metodo: string; fecha_pago: string | null }[];
};
export type Candidato = { user_id: string | null; person_id: string | null; nombre: string; grupo: "protagonistas" | "reparto" | "ensamble" | null; sin_cuenta: boolean };
export type MiCobro = {
  id: string; concepto: string; descripcion: string | null; monto: number; pagado: number; fecha_limite: string | null;
  metodos: MetodoCobro[]; estado: EstadoCobro; pagos: { id: string; folio: string | null; monto: number; fecha_pago: string | null }[];
};
export type Pendiente = {
  production_id: string; obra: string; tipo: "mensualidad" | "inscripcion" | "extra"; cobro_id: string | null; concepto: string;
  periodo: string | null; monto: number; vence: string | null; estado: "pendiente" | "por_confirmar" | "vencido"; metodos: MetodoCobro[] | null;
};

export const ESTADO_COBRO: Record<EstadoCobro, { t: string; tono: "verde" | "ambar" | "rojo" | "gris" }> = {
  pendiente: { t: "Pendiente", tono: "ambar" }, por_confirmar: { t: "Por confirmar", tono: "ambar" }, pagado: { t: "Pagado", tono: "verde" },
  perdonado: { t: "Perdonado", tono: "gris" }, vencido: { t: "Vencido", tono: "rojo" },
};

const num = (x: unknown) => Number(x ?? 0) || 0;
const lista = <T,>(data: unknown): T[] => (Array.isArray(data) ? (data as T[]) : []);

async function hacer(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.code === "P0001" ? error.message : "No se pudo guardar. Intenta de nuevo.");
  return data;
}

// ── Persona ─────────────────────────────────────────────────────────────────────
export async function misCobros(pid: string): Promise<MiCobro[]> {
  const { data, error } = await supabase.rpc("mis_cobros", { pid });
  if (error) return [];
  return lista<MiCobro>(data).map((c) => ({ ...c, monto: num(c.monto), pagado: num(c.pagado), metodos: c.metodos ?? ["efectivo", "transferencia"], pagos: c.pagos ?? [] }));
}

export async function misPendientes(): Promise<Pendiente[]> {
  const { data, error } = await supabase.rpc("mis_pagos_pendientes");
  if (error) return [];
  return lista<Pendiente>(data).map((p) => ({ ...p, monto: num(p.monto) })).filter((p) => p.monto > 0);
}

/** Lo que falta de un cobro (lo pagado no cuenta dos veces). */
export const faltaCobro = (c: { monto: number; pagado: number }) => Math.max(0, c.monto - c.pagado);

/** Se puede avisar «Ya pagué» mientras debe algo y no hay otro aviso esperando. */
export const puedeYaPague = (c: MiCobro) => (c.estado === "pendiente" || c.estado === "vencido") && faltaCobro(c) > 0;

/** Tarjeta de Inicio: total, cuántos y a dónde lleva (una obra → sus pagos; varias → la lista de obras). */
export function resumenPendientes(ps: Pendiente[]): { n: number; total: number; vence: string | null; ruta: string; vencido: boolean } | null {
  const vivos = ps.filter((p) => p.estado !== "por_confirmar");
  if (!vivos.length) return null;
  const obras = [...new Set(vivos.map((p) => p.production_id))];
  const fechas = vivos.map((p) => p.vence).filter((x): x is string => !!x).sort();
  return {
    n: vivos.length, total: vivos.reduce((s, p) => s + p.monto, 0), vence: fechas[0] ?? null,
    ruta: obras.length === 1 ? `/mi-obra/${obras[0]}?ver=pagos` : "/mi-obra", vencido: vivos.some((p) => p.estado === "vencido"),
  };
}

// ── Equipo (mensualidades.gestionar) ──────────────────────────────────────────────────
export async function cobrosObra(pid: string): Promise<Cobro[] | null> {
  const { data, error } = await supabase.rpc("cobros_obra", { pid });
  if (error) return null;
  return lista<Cobro>(data).map((c) => ({ ...c, monto: num(c.monto), total: num(c.total), pagaron: num(c.pagaron), por_confirmar: num(c.por_confirmar), vencidos: num(c.vencidos), cobrado: num(c.cobrado), por_cobrar: num(c.por_cobrar), metodos: c.metodos ?? [] }));
}

export async function personasCobro(cobro: string): Promise<PersonaCobro[]> {
  const data = await hacer("cobro_personas_lista", { p_cobro: cobro });
  return lista<PersonaCobro>(data).map((p) => ({ ...p, monto: num(p.monto), pagado: num(p.pagado), pagos: p.pagos ?? [] }));
}

export async function candidatos(pid: string): Promise<Candidato[]> {
  return lista<Candidato>(await hacer("cobro_candidatos", { pid }));
}

export type NuevoCobro = {
  concepto: string; descripcion: string | null; monto: number; fecha: string | null; audiencia: "todos" | "equipos" | "personas";
  roles: string[]; usuarios: string[]; fichas: string[]; metodos: MetodoCobro[];
};
export const crearCobro = (pid: string, n: NuevoCobro) => hacer("cobro_crear", {
  pid, p_concepto: n.concepto, p_descripcion: n.descripcion, p_monto: n.monto, p_fecha_limite: n.fecha, p_audiencia: n.audiencia,
  p_roles: n.roles, p_usuarios: n.usuarios, p_fichas: n.fichas, p_metodos: n.metodos,
}).then((x) => String(x));

export const cambiarMonto = (id: string, monto: number) => hacer("cobro_persona_monto", { p_id: id, p_monto: monto }).then(() => undefined);
export const perdonar = (id: string, si: boolean) => hacer("cobro_persona_perdonar", { p_id: id, p_perdonar: si }).then(() => undefined);
export const agregarPersona = (cobro: string, c: Pick<Candidato, "user_id" | "person_id">) => hacer("cobro_persona_agregar", { p_cobro: cobro, p_user: c.user_id, p_person: c.person_id }).then(() => undefined);
export const quitarPersona = (id: string) => hacer("cobro_persona_quitar", { p_id: id }).then(() => undefined);
export const recibi = (id: string, p: { monto: number | null; metodo: "efectivo" | "transferencia" | "otro"; fecha: string | null; nota: string | null }) =>
  hacer("cobro_recibi", { p_id: id, p_monto: p.monto, p_metodo: p.metodo, p_fecha: p.fecha, p_nota: p.nota }).then(() => undefined);
export const recordar = (cobro: string) => hacer("cobro_recordar", { p_cobro: cobro }).then((n) => num(n));
export const cancelarCobro = (cobro: string) => hacer("cobro_cancelar", { p_cobro: cobro }).then(() => undefined);

/** Grupos que se pueden elegir en «Por equipos» (los mismos tags que guarda 0198 en roles). */
export const GRUPOS_COBRO = [
  { id: "elenco", t: "Todo el elenco" }, { id: "elenco:protagonistas", t: "Protagonistas" },
  { id: "elenco:reparto", t: "Reparto" }, { id: "elenco:ensamble", t: "Ensamble" },
] as const;
