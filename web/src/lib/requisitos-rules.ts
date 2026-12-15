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

export type Vigencia = "proximo" | "vigente" | "por_vencer" | "vencido";

const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(d);

/** Estado de un contrato según sus fechas (en hora de México). "Por vencer": le quedan 30 días o menos. */
export function vigencia(desde: string, hasta: string, ahora: Date = new Date()): Vigencia {
  const hoy = dia(ahora);
  if (hoy < desde) return "proximo";
  if (hoy > hasta) return "vencido";
  const faltan = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86400_000;
  return faltan <= 30 ? "por_vencer" : "vigente";
}

export const VIGENCIA: Record<Vigencia, { label: string; cls: string }> = {
  proximo: { label: "Empieza pronto", cls: "bg-[#1e3a8a] text-[#dbeafe]" },
  vigente: { label: "Vigente", cls: "bg-[#14532d] text-[#bbf7d0]" },
  por_vencer: { label: "Por vencer", cls: "bg-[#5a4313] text-[#fde68a]" },
  vencido: { label: "Vencido", cls: "bg-white/10 text-texto-2" },
};

/** "1 de enero de 2027 al 30 de junio de 2027" */
export function textoVigencia(desde: string, hasta: string): string {
  const f = (s: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${s}T00:00:00Z`));
  return `${f(desde)} al ${f(hasta)}`;
}
