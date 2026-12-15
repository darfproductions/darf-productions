// Requisitos al entrar a un taller u obra (0174) y vigencia de contratos. Puras, con pruebas; las usan la página y la app.

export type PasoClave = "cuenta" | "expediente" | "identificacion" | "pago";
export type PasoRequisito = { clave: PasoClave; titulo: string; completo: boolean; falta: string[] };
export type Requisitos = { equipo: boolean; completo: boolean; pasos: PasoRequisito[] };

export const TIPOS_IDENTIFICACION: Record<string, string> = {
  ine: "INE",
  pasaporte: "Pasaporte",
  licencia: "Licencia de manejo",
  otra: "Otra identificación oficial",
};

/** Dónde se completa cada paso (en la página). */
export function pasoHref(clave: PasoClave): string {
  switch (clave) {
    case "cuenta": return "/cuenta#perfil";
    case "expediente": return "/cuenta/expediente";
    case "identificacion": return "/cuenta/requisitos#identificacion";
    case "pago": return "/cuenta/honorarios";
  }
}

/** Cuántos pasos faltan. */
export function pasosPendientes(r: Requisitos | null): number {
  return r ? r.pasos.filter((p) => !p.completo).length : 0;
}

/** "WhatsApp, Tipo de sangre y 3 más" */
export function listaFalta(xs: string[], max = 3): string {
  if (xs.length <= max) return xs.length > 1 ? `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}` : xs.join("");
  return `${xs.slice(0, max).join(", ")} y ${xs.length - max} más`;
}

export type Ambito = "producciones" | "casa" | "empresa";
export type Termino = "fecha" | "cierre" | "indefinido";
export type ObraContrato = { id: string; nombre: string; cerrada: boolean; cerrada_at: string | null };
export type ContratoVista = {
  id: string; titulo: string; archivo_path: string; ambito: Ambito; vigente_desde: string; termino: Termino;
  vigente_hasta: string | null; created_at: string; obras: ObraContrato[]; puedo_editar?: boolean;
};

export const AMBITO: Record<Ambito, string> = {
  producciones: "Producciones",
  casa: "Casa DARF",
  empresa: "DARF Productions (empresa)",
};
export const TERMINO: Record<Termino, string> = {
  fecha: "Hasta una fecha",
  cierre: "Hasta que cierre la producción",
  indefinido: "Sin fecha de término",
};

export type Vigencia = "proximo" | "vigente" | "por_vencer" | "vencido";

const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(d);

/**
 * Estado de un contrato (en hora de México):
 *   - antes de su inicio: "proximo";
 *   - hasta una fecha: "vencido" después de esa fecha, "por_vencer" si le quedan 30 días o menos;
 *   - hasta que cierre: "vencido" cuando ya cerraron todas sus producciones;
 *   - sin fecha de término: "vigente".
 */
export function vigencia(c: Pick<ContratoVista, "vigente_desde" | "termino" | "vigente_hasta" | "obras">, ahora: Date = new Date()): Vigencia {
  const hoy = dia(ahora);
  if (hoy < c.vigente_desde) return "proximo";
  if (c.termino === "cierre") return c.obras.length > 0 && c.obras.every((o) => o.cerrada) ? "vencido" : "vigente";
  if (c.termino === "indefinido" || !c.vigente_hasta) return "vigente";
  if (hoy > c.vigente_hasta) return "vencido";
  const faltan = (Date.parse(`${c.vigente_hasta}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86400_000;
  return faltan <= 30 ? "por_vencer" : "vigente";
}

export const VIGENCIA: Record<Vigencia, { label: string; cls: string }> = {
  proximo: { label: "Empieza pronto", cls: "bg-[#1e3a8a] text-[#dbeafe]" },
  vigente: { label: "Vigente", cls: "bg-[#14532d] text-[#bbf7d0]" },
  por_vencer: { label: "Por vencer", cls: "bg-[#5a4313] text-[#fde68a]" },
  vencido: { label: "Vencido", cls: "bg-white/10 text-texto-2" },
};

const fechaLarga = (s: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${s.slice(0, 10)}T00:00:00Z`));

/** "Del 1 de enero de 2027 al 30 de junio de 2027" · "Desde el 1 de enero de 2027 hasta que cierre Grease" · "Desde … sin fecha de término" */
export function textoVigencia(c: Pick<ContratoVista, "vigente_desde" | "termino" | "vigente_hasta" | "obras">): string {
  const desde = fechaLarga(c.vigente_desde);
  if (c.termino === "fecha" && c.vigente_hasta) return `Del ${desde} al ${fechaLarga(c.vigente_hasta)}`;
  if (c.termino === "cierre") {
    const cerro = c.obras.length > 0 && c.obras.every((o) => o.cerrada);
    const ultimo = c.obras.map((o) => o.cerrada_at).filter((x): x is string => !!x).sort().pop();
    if (cerro && ultimo) return `Del ${desde} al ${fechaLarga(ultimo)} (cerró ${c.obras.length === 1 ? "la producción" : "la última producción"})`;
    return `Desde el ${desde} hasta que ${c.obras.length === 1 ? `cierre ${c.obras[0].nombre}` : "cierren sus producciones"}`;
  }
  return `Desde el ${desde}, sin fecha de término`;
}

/** "Grease, Madrigal y Showman" · "Casa DARF" · "DARF Productions (empresa)" */
export function textoAmbito(c: Pick<ContratoVista, "ambito" | "obras">): string {
  if (c.ambito !== "producciones") return AMBITO[c.ambito];
  return listaFalta(c.obras.map((o) => o.nombre), 4) || "Producciones";
}
