// 0176: DARF Productions y DARF Academy. El dinero de cada empresa va aparte; la gente es la misma.

export type EmpresaId = "productions" | "academy";
export const EMPRESAS: { id: EmpresaId; label: string; corto: string }[] = [
  { id: "productions", label: "DARF Productions", corto: "Productions" },
  { id: "academy", label: "DARF Academy", corto: "Academy" },
];
export function empresaValida(v: unknown): EmpresaId | null {
  return EMPRESAS.some((e) => e.id === v) ? (v as EmpresaId) : null;
}
export function nombreEmpresa(id: string | null | undefined): string {
  return EMPRESAS.find((e) => e.id === id)?.label ?? "DARF Productions";
}

export type Contrato = "nomina" | "honorarios" | "asimilados" | "proyecto" | "practicas" | "otro";
export const CONTRATOS: { id: Contrato; label: string }[] = [
  { id: "nomina", label: "Nómina" },
  { id: "honorarios", label: "Honorarios" },
  { id: "asimilados", label: "Asimilados" },
  { id: "proyecto", label: "Por proyecto" },
  { id: "practicas", label: "Prácticas" },
  { id: "otro", label: "Otro" },
];
export const PERIODOS: { id: "semanal" | "quincenal" | "mensual"; label: string; porMes: number }[] = [
  { id: "semanal", label: "Semanal", porMes: 52 / 12 },
  { id: "quincenal", label: "Quincenal", porMes: 2 },
  { id: "mensual", label: "Mensual", porMes: 1 },
];

export type TipoMovimiento = "sueldo" | "comision" | "bono" | "adelanto" | "descuento" | "reembolso";
/** `resta`: el descuento se le quita a lo que se le paga. El adelanto es dinero que ya se le entregó. */
export const MOVIMIENTOS: { id: TipoMovimiento; label: string; resta?: boolean }[] = [
  { id: "sueldo", label: "Sueldo" },
  { id: "comision", label: "Comisión" },
  { id: "bono", label: "Bono" },
  { id: "reembolso", label: "Reembolso" },
  { id: "adelanto", label: "Adelanto" },
  { id: "descuento", label: "Descuento", resta: true },
];
export function tipoMovimientoValido(v: unknown): TipoMovimiento | null {
  return MOVIMIENTOS.some((m) => m.id === v) ? (v as TipoMovimiento) : null;
}

export type Movimiento = { tipo: TipoMovimiento; monto: number; pagado: boolean; fecha: string };

/** Totales de un grupo de movimientos:
 *  pagado: lo que ya salió (percepciones y adelantos pagados);
 *  porPagar: lo que falta pagar (percepciones sin pagar menos descuentos sin aplicar, nunca negativo);
 *  descuentos y adelantos para mostrarlos aparte. */
export function totalesNomina(movs: Movimiento[]) {
  let pagado = 0, pendiente = 0, descPendiente = 0, descuentos = 0, adelantos = 0, percepciones = 0;
  for (const m of movs) {
    const v = Number(m.monto) || 0;
    if (m.tipo === "descuento") { descuentos += v; if (!m.pagado) descPendiente += v; continue; }
    if (m.tipo === "adelanto") adelantos += v; else percepciones += v;
    if (m.pagado) pagado += v; else pendiente += v;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return { percepciones: r(percepciones), adelantos: r(adelantos), descuentos: r(descuentos), pagado: r(pagado), porPagar: r(Math.max(0, pendiente - descPendiente)) };
}

/** Costo mensual aproximado del sueldo según su periodicidad. */
export function sueldoMensual(sueldo: number, periodicidad: string): number {
  const p = PERIODOS.find((x) => x.id === periodicidad)?.porMes ?? 1;
  return Math.round(sueldo * p * 100) / 100;
}

/** "2026-12" de una fecha "2026-12-15". */
export const mesDe = (fecha: string) => fecha.slice(0, 7);
