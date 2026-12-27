// Cobros extra (0202): vestuario, fotos, viaje… aparte de la mensualidad. Reglas puras (sin base) para el panel y la cuenta.

export type CobroEstado = "pendiente" | "por_confirmar" | "pagado" | "perdonado" | "vencido";

export type CobroResumen = {
  id: string; concepto: string; descripcion: string | null; monto: number; fecha_limite: string | null;
  audiencia: "todos" | "equipos" | "personas"; roles: string[]; metodos: string[]; created_at: string; cancelado_at: string | null;
  creado_por: string | null; total: number; pagaron: number; por_confirmar: number; vencidos: number; cobrado: number; por_cobrar: number;
};

export type CobroPersona = {
  id: string; user_id: string | null; person_id: string | null; sin_cuenta: boolean; nombre: string; monto: number; pagado: number;
  estado: CobroEstado; perdonado_at: string | null;
  solicitud: { id: string; monto: number; metodo: string; fecha_pago: string | null; archivo_path: string | null; nota: string | null; created_at: string } | null;
  pagos: { id: string; folio: string | null; monto: number; metodo: string; fecha_pago: string | null }[];
};

export type Candidato = { user_id: string | null; person_id: string | null; nombre: string; grupo: string | null; sin_cuenta: boolean };

export const ESTADO_COBRO: Record<CobroEstado, { label: string; cls: string }> = {
  pendiente: { label: "Pendiente", cls: "bg-white/10 text-texto-2" },
  vencido: { label: "Vencido", cls: "bg-[#5a1a22] text-[#fecdd3]" },
  por_confirmar: { label: "Por confirmar", cls: "bg-[#f2b544]/20 text-[#fde68a]" },
  pagado: { label: "Pagado", cls: "bg-exito/20 text-exito" },
  perdonado: { label: "Perdonado", cls: "bg-white/10 text-texto-3" },
};

/** Grupos del elenco para «Por grupos» (los mismos de 0198). */
export const GRUPOS_COBRO = [
  { id: "elenco", nombre: "Todo el elenco" },
  { id: "elenco:protagonistas", nombre: "Protagonistas" },
  { id: "elenco:reparto", nombre: "Reparto" },
  { id: "elenco:ensamble", nombre: "Ensamble" },
] as const;

export const METODOS_COBRO = [
  { id: "efectivo", nombre: "Efectivo" },
  { id: "transferencia", nombre: "Transferencia" },
] as const;

/** Clave de una persona en los formularios: "u:<uuid>" (con cuenta) o "p:<uuid>" (por su ficha). */
export const claveCandidato = (c: { user_id: string | null; person_id: string | null }) => (c.user_id ? `u:${c.user_id}` : `p:${c.person_id}`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "u:…"/"p:…" → user_id o person_id; lo demás se ignora. */
export function separarClaves(claves: string[]): { usuarios: string[]; fichas: string[] } {
  const usuarios: string[] = [], fichas: string[] = [];
  for (const k of claves) {
    const [t, id] = [k.slice(0, 2), k.slice(2)];
    if (!UUID.test(id)) continue;
    if (t === "u:") usuarios.push(id); else if (t === "p:") fichas.push(id);
  }
  return { usuarios: [...new Set(usuarios)], fichas: [...new Set(fichas)] };
}

/** Para quién, legible: "Todo el elenco", "Protagonistas y Reparto" o "12 personas". */
export function textoAudiencia(c: Pick<CobroResumen, "audiencia" | "roles" | "total">): string {
  if (c.audiencia === "todos") return "Todo el elenco";
  if (c.audiencia === "equipos") {
    const n = c.roles.map((r) => GRUPOS_COBRO.find((g) => g.id === r)?.nombre ?? r);
    return n.length <= 1 ? n.join("") : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
  }
  return c.total === 1 ? "1 persona" : `${c.total} personas`;
}

/** Porcentaje de avance (personas que ya pagaron de las que deben pagar). */
export const avanceCobro = (c: Pick<CobroResumen, "total" | "pagaron">) => (c.total > 0 ? Math.round((c.pagaron / c.total) * 100) : 0);

/** Mensaje de WhatsApp para recordar un cobro a una persona. */
export function mensajeCobro(nombre: string, c: { concepto: string; fecha_limite: string | null }, falta: number, obra: string, liga: string): string {
  const fecha = c.fecha_limite ? new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${c.fecha_limite}T12:00:00Z`)) : null;
  const monto = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: Number.isInteger(falta) ? 0 : 2 }).format(falta);
  return `Hola ${nombre.split(" ")[0]}, te recordamos el cobro de ${c.concepto} de ${obra}: ${monto}${fecha ? `, vence el ${fecha}` : ""}. Cuando pagues, avísanos con «Ya pagué» en ${liga}`;
}
