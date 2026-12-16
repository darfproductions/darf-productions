import { EMPRESA } from "@/lib/honorarios-rules";
import { cuentaCobrado, porObra, type MiPago } from "@/lib/mis-honorarios-rules";

// Pagos › Mis pagos y Pagos › DARF: cuánto me han pagado (o cuánto ha pagado DARF) y de dónde, este mes, este año y
// desde siempre. Puro, con pruebas. Cada pago se parte en "piezas" (fecha, de dónde, cuánto) y luego se corta por periodo.

export type Pieza = { fecha: string; clave: string; nombre: string; monto: number };
export type Linea = { clave: string; nombre: string; monto: number };
export type Corte = { lineas: Linea[]; total: number };
export type Periodo = "mes" | "anio" | "global";
export type Desglose = Record<Periodo, Corte>;

/** Un movimiento de nómina (sueldo, comisión, bono…) con la empresa que lo paga. */
export type MovNomina = { monto: number | string; fecha: string; pagado: boolean; empresa: string | null; recibido_at?: string | null };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** De dónde viene: las bolsas de Casa DARF se juntan en "Casa DARF"; la bolsa de la empresa y la nómina de
 *  DARF Productions son "DARF"; DARF Academy va aparte; cada obra con su nombre. */
export function fuente(clave: string, nombre: string): { clave: string; nombre: string } {
  if (clave.startsWith("casa:") || clave === "casa") return { clave: "casa", nombre: "Casa DARF" };
  if (clave === EMPRESA || clave === "nomina:productions" || clave === "nomina:") return { clave: "darf", nombre: "DARF" };
  if (clave === "nomina:academy") return { clave: "academy", nombre: "DARF Academy" };
  return { clave, nombre };
}

/** La fecha con la que cuenta un pago de honorarios: el mes al que corresponde, o cuando se pagó el cierre. */
export const fechaHon = (p: Pick<MiPago, "tipo" | "id" | "pagado_at" | "recibido_at">) =>
  p.tipo === "mes" ? p.id : (p.recibido_at ?? p.pagado_at ?? "");

/** Lo que ya me pagaron, en piezas: honorarios por obra (o Casa DARF / DARF) y nómina por empresa. */
export function misPiezas(hon: MiPago[], obras: Map<string, { production_id: string; nombre: string }>, nomina: MovNomina[]): Pieza[] {
  const out: Pieza[] = [];
  for (const p of hon) {
    if (!cuentaCobrado(p)) continue;
    const fecha = fechaHon(p);
    const partes = porObra([{ ...p, partes: p.partes ?? [] }], obras).filter((o) => o.cobrado > 0);
    if (!partes.length) { out.push({ fecha, ...fuente(EMPRESA, "DARF"), monto: Number(p.pago) }); continue; }
    for (const o of partes) out.push({ fecha, ...fuente(o.clave, o.nombre), monto: o.cobrado });
  }
  for (const m of nomina) {
    if (!m.pagado) continue;
    out.push({ fecha: m.fecha, ...fuente(`nomina:${m.empresa ?? ""}`, ""), monto: Number(m.monto) });
  }
  return out;
}

/** Lo que falta: honorarios sin pagar o sin confirmar y nómina sin pagar. */
export function misPendientes(hon: MiPago[], nomina: MovNomina[]) {
  let pendiente = 0, porConfirmar = 0;
  for (const p of hon) {
    if (!p.pagado_at) pendiente += Number(p.pago);
    else if (!cuentaCobrado(p)) porConfirmar += Number(p.pago);
  }
  for (const m of nomina) if (!m.pagado) pendiente += Number(m.monto);
  return { pendiente: r2(pendiente), porConfirmar: r2(porConfirmar) };
}

const claveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Corta las piezas en este mes, este año y desde siempre; cada corte, de mayor a menor. */
export function cortar(piezas: Pieza[], hoy: Date = new Date()): Desglose {
  const mes = claveMes(hoy), anio = String(hoy.getFullYear());
  const vacio = () => new Map<string, Linea>();
  const m = { mes: vacio(), anio: vacio(), global: vacio() };
  const sumar = (mapa: Map<string, Linea>, p: Pieza) => {
    const l = mapa.get(p.clave) ?? { clave: p.clave, nombre: p.nombre, monto: 0 };
    l.monto += p.monto;
    mapa.set(p.clave, l);
  };
  for (const p of piezas) {
    if (!(p.monto > 0)) continue;
    sumar(m.global, p);
    if (p.fecha.startsWith(anio)) sumar(m.anio, p);
    if (p.fecha.startsWith(mes)) sumar(m.mes, p);
  }
  const corte = (mapa: Map<string, Linea>): Corte => {
    const lineas = [...mapa.values()].map((l) => ({ ...l, monto: r2(l.monto) })).sort((a, b) => b.monto - a.monto);
    return { lineas, total: r2(lineas.reduce((s, l) => s + l.monto, 0)) };
  };
  return { mes: corte(m.mes), anio: corte(m.anio), global: corte(m.global) };
}

/** Lo que ha pagado DARF (para la pestaña DARF): cada fila pagada, por persona y por concepto. */
export type PagoEmpresa = { nombre: string; concepto: "honorarios" | "nomina"; empresa?: string | null; monto: number | string; fecha: string | null };

export function piezasEmpresa(filas: PagoEmpresa[]): { porConcepto: Pieza[]; porPersona: Pieza[] } {
  const porConcepto: Pieza[] = [], porPersona: Pieza[] = [];
  for (const f of filas) {
    if (!f.fecha) continue;
    const monto = Number(f.monto);
    const c = f.concepto === "honorarios"
      ? { clave: "honorarios", nombre: "Honorarios" }
      : f.empresa === "academy" ? { clave: "nomina:academy", nombre: "Nómina · DARF Academy" } : { clave: "nomina", nombre: "Nómina · DARF Productions" };
    porConcepto.push({ fecha: f.fecha, ...c, monto });
    porPersona.push({ fecha: f.fecha, clave: f.nombre, nombre: f.nombre, monto });
  }
  return { porConcepto, porPersona };
}
