// Mis honorarios (0175): el estado de cada pago, lo cobrado y lo que falta, y cuánto me ha tocado por obra.
// Puras, con pruebas; las usan /cuenta/honorarios y la app.
import { nombreBolsa, type Parte } from "@/lib/honorarios-rules";

export type MetodoHon = "transferencia" | "efectivo";
export const METODO_HON: Record<MetodoHon, string> = { transferencia: "Transferencia", efectivo: "Efectivo" };

/** Un pago mío: de un mes ("mes", id = AAAA-MM-01) o de un cierre de temporada ("cierre", id = el cierre). */
export type MiPago = {
  tipo: "mes" | "cierre"; id: string; titulo: string; pago: number; bruto: number; partes: Parte[];
  metodo: MetodoHon | null; pagado_at: string | null; recibido_at: string | null; no_llego_at: string | null; no_llego_nota: string | null;
  comprobante_path: string | null; folio: string | null;
};

export type EstadoPago = "pendiente" | "por_confirmar" | "no_llego" | "recibido";

export function estadoPago(p: Pick<MiPago, "pagado_at" | "recibido_at" | "no_llego_at">): EstadoPago {
  if (!p.pagado_at) return "pendiente";
  if (p.recibido_at) return "recibido";
  if (p.no_llego_at) return "no_llego";
  return "por_confirmar";
}

/** ¿Ya cuenta como cobrado? Lo confirmado; una transferencia marcada también, salvo que dije que no llegó.
 *  En efectivo solo cuenta cuando confirmo que lo recibí. */
export function cuentaCobrado(p: Pick<MiPago, "metodo" | "pagado_at" | "recibido_at" | "no_llego_at">): boolean {
  const e = estadoPago(p);
  return e === "recibido" || (e === "por_confirmar" && p.metodo !== "efectivo");
}

/** Lo que dice la etiqueta de cada pago. */
export function textoEstado(p: Pick<MiPago, "metodo" | "pagado_at" | "recibido_at" | "no_llego_at">): string {
  switch (estadoPago(p)) {
    case "pendiente": return "Pendiente de pago";
    case "recibido": return p.metodo === "efectivo" ? "Recibido en efectivo" : "Recibido";
    case "no_llego": return "Avisaste que no te llegó";
    case "por_confirmar": return p.metodo === "efectivo" ? "Entregado en efectivo: confirma que lo recibiste" : "Transferido: confirma que te llegó";
  }
}

export type TotalesHon = { cobrado: number; porConfirmar: number; pendiente: number; delAnio: number };

/** Totales: cobrado, por confirmar (marcado pero sin cobrar), pendiente de pago y lo cobrado en el año. */
export function totalesHon(pagos: MiPago[], anio: string): TotalesHon {
  const t: TotalesHon = { cobrado: 0, porConfirmar: 0, pendiente: 0, delAnio: 0 };
  for (const p of pagos) {
    const n = Number(p.pago);
    if (!p.pagado_at) t.pendiente += n;
    else if (cuentaCobrado(p)) {
      t.cobrado += n;
      const fecha = p.tipo === "mes" ? p.id : p.recibido_at ?? p.pagado_at;
      if (fecha.startsWith(anio)) t.delAnio += n;
    } else t.porConfirmar += n;
  }
  return t;
}

export type ObraHon = { clave: string; nombre: string; total: number; cobrado: number };

/**
 * Cuánto me ha tocado por obra. obras: 'creativa:<obra>' y 'cierre:<id>' → la obra (mis_honorarios_obras).
 * En un mes, cada parte va a su obra; lo de bolsas compartidas o de Casa DARF va aparte con su nombre. Como el pago se
 * redondea hacia abajo, cada parte se escala a lo que de verdad se pagó (pago / suma).
 */
export function porObra(pagos: MiPago[], obras: Map<string, { production_id: string; nombre: string }>): ObraHon[] {
  const m = new Map<string, ObraHon>();
  const sumar = (clave: string, nombre: string, n: number, cobrado: boolean) => {
    const o = m.get(clave) ?? { clave, nombre, total: 0, cobrado: 0 };
    o.total += n;
    if (cobrado) o.cobrado += n;
    m.set(clave, o);
  };
  for (const p of pagos) {
    const cobrado = cuentaCobrado(p);
    if (p.tipo === "cierre") {
      const o = obras.get(`cierre:${p.id}`);
      sumar(o ? o.production_id : `cierre:${p.id}`, o?.nombre ?? p.titulo, Number(p.pago), cobrado);
      continue;
    }
    const bruto = Number(p.bruto);
    const factor = bruto > 0 ? Number(p.pago) / bruto : 0;
    for (const x of p.partes) {
      const o = obras.get(x.bolsa);
      sumar(o ? o.production_id : x.bolsa, o?.nombre ?? x.nombreBolsa ?? nombreBolsa(x.bolsa, []), Number(x.monto) * factor, cobrado);
    }
  }
  return [...m.values()]
    .map((o) => ({ ...o, total: Math.round(o.total * 100) / 100, cobrado: Math.round(o.cobrado * 100) / 100 }))
    .filter((o) => o.total > 0)
    .sort((a, b) => b.total - a.total);
}
