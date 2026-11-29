// Venta física (0169): boletos impresos para ferias y volanteo. Funciones puras (venta-fisica-rules.test.ts).

export type BoletoFisico = {
  id: string; folio: string; qr: string; estado: "apartado" | "vendido" | "liberado"; precio: number;
  zona: string | null; seccion: string | null; fila: string | null; numero: number | null; asiento: string; orden: string | null;
};
export type LoteFisico = {
  id: string; nombre: string; creado: string; cerrado: string | null; production_id: string; obra: string;
  funcion_id: string; inicia: string; lugar: string | null; boletos: BoletoFisico[];
};
export type LoteResumen = { id: string; nombre: string; creado: string; cerrado: string | null; inicia: string; apartados: number; vendidos: number; liberados: number; vendido_total: number };
export type SeccionLibre = { seccion: string; libres: number; filas: { fila: string; libres: number }[] };

export type PorHoja = 6 | 8;

/** Los boletos en hojas de 6 u 8. */
export function enHojas<T>(lista: T[], porHoja: PorHoja): T[][] {
  const hojas: T[][] = [];
  for (let i = 0; i < lista.length; i += porHoja) hojas.push(lista.slice(i, i + porHoja));
  return hojas;
}

/** Reverso de una hoja (2 columnas) para imprimir a doble cara volteando por el lado largo: en cada renglón se
 *  intercambian las columnas. Un renglón con un solo boleto deja vacío el lado izquierdo (null). */
export function espejo<T>(hoja: T[]): (T | null)[] {
  const out: (T | null)[] = [];
  for (let i = 0; i < hoja.length; i += 2) out.push(hoja[i + 1] ?? null, hoja[i]);
  return out;
}

/** "Sábado 13 de diciembre" en hora de México, con mayúscula. */
export function fechaBoleto(iso: string): string {
  const t = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Mexico_City" }).format(new Date(iso));
  return t.charAt(0).toUpperCase() + t.slice(1).replace(",", "");
}

/** "$350" (sin centavos si son cero). */
export function precioBoleto(n: number): string {
  return `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

/** Lo que va en los recuadros del boleto. «Sección» es la zona del mapa (Preferente, VIP…); si el asiento no tiene
 *  zona, el bloque. Sin número, la etiqueta completa. */
export function partesAsiento(b: Pick<BoletoFisico, "zona" | "seccion" | "fila" | "numero" | "asiento">): { seccion: string; fila: string; numero: string } {
  return { seccion: b.zona || b.seccion || "—", fila: b.fila || "—", numero: b.numero != null ? String(b.numero) : b.asiento };
}
